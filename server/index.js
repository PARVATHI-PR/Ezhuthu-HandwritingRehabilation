import './config.js';
import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { pool, checkDatabase, requireDb } from './db.js';
import { auth, sign } from './auth.js';
import { measure } from './metrics.js';
import { assessStrokeComponents } from '../core/stroke-assessment.js';
import { STROKE_TEMPLATES, getStageForTarget } from '../core/stroke-mapping.js';
import { DEFAULT_PROGRESSION_THRESHOLD } from '../core/progression.js';
import { chooseExercise } from './adaptive.js';
import { analyze } from './gemini.js';

const app = express();
const aiCalls = new Map();

const asyncRoute = (handler) => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);

for (const method of ['get', 'post', 'put']) {
  const register = app[method].bind(app);
  app[method] = (...args) => register(...args.slice(0, -1), asyncRoute(args.at(-1)));
}

app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173' }));
app.use(express.json({ limit: '12mb' }));

function limitGemini(userId) {
  const now = Date.now();
  const items = (aiCalls.get(userId) || []).filter((t) => now - t < 3600000);
  if (items.length >= 20) return false;
  items.push(now);
  aiCalls.set(userId, items);
  return true;
}

function buildPracticeRecord(session, componentAssessment, stage, attemptNumber) {
  const template = STROKE_TEMPLATES[session.target];
  const accuracy = Number.isFinite(componentAssessment?.overallSimilarityPercent)
    ? componentAssessment.overallSimilarityPercent
    : null;
  const passed = accuracy !== null && accuracy >= DEFAULT_PROGRESSION_THRESHOLD;
  return {
    accuracy,
    passed,
    practicedItem: {
      target: session.target,
      display: template?.character || session.target,
      label: template?.id ? template.id.replaceAll('-', ' ') : session.target,
      category: session.category,
      stage,
      language: session.language,
      accuracy,
      threshold: DEFAULT_PROGRESSION_THRESHOLD,
      passed,
      attemptNumber,
      strokeCount: Array.isArray(session.strokes) ? session.strokes.length : 0,
      weakComponents: componentAssessment?.weakComponents || [],
      recordedAt: new Date().toISOString(),
    },
  };
}

app.get('/api/health', async (_q, r) => {
  const database = await checkDatabase();
  r.status(database.connected ? 200 : 503).json({
    ok: database.connected,
    database: database.connected,
    gemini: Boolean(process.env.GEMINI_API_KEY),
    ...(database.code ? { databaseError: database.code } : {}),
  });
});

app.post('/api/auth/register', requireDb, async (req, res) => {
  const p = z
    .object({
      fullName: z.string().min(2).max(120),
      email: z.string().email(),
      password: z.string().min(10).max(200),
      age: z.preprocess(
        (v) => (v === '' || v === undefined ? undefined : v),
        z.coerce.number().int().min(1).max(120).optional()
      ),
      preferredLanguage: z.enum(['English', 'Tamil', 'Both']).default('English'),
      dominantHand: z.enum(['Right', 'Left']).default('Right'),
      writingAbility: z.string().max(1000).optional(),
      writingDifficulty: z.string().max(1000).optional(),
      consent: z.literal(true),
    })
    .safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: p.error.issues[0].message });
  try {
    const x = p.data;
    const hash = await bcrypt.hash(x.password, 12);
    const q = await pool.query(
      'INSERT INTO users(email,password_hash,full_name,age,preferred_language,dominant_hand,writing_ability,writing_difficulty,consent_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,now()) RETURNING id,email,full_name,age,preferred_language,dominant_hand,role',
      [
        x.email.toLowerCase(),
        hash,
        x.fullName,
        x.age || null,
        x.preferredLanguage,
        x.dominantHand,
        x.writingAbility || null,
        x.writingDifficulty || null,
      ]
    );
    res.status(201).json({ token: sign(q.rows[0]), user: q.rows[0] });
  } catch (e) {
    res
      .status(e.code === '23505' ? 409 : 500)
      .json({
        error:
          e.code === '23505'
            ? 'An account with that email already exists.'
            : 'Could not create account.',
      });
  }
});

app.post('/api/auth/login', requireDb, async (req, res) => {
  const q = await pool.query(
    'SELECT id,email,password_hash,full_name,age,preferred_language,dominant_hand,role FROM users WHERE email=$1',
    [String(req.body.email || '').toLowerCase()]
  );
  if (!q.rowCount || !(await bcrypt.compare(String(req.body.password || ''), q.rows[0].password_hash))) {
    return res.status(401).json({ error: 'Email or password is incorrect.' });
  }
  const user = q.rows[0];
  delete user.password_hash;
  res.json({ token: sign(user), user });
});

app.get('/api/me', auth, requireDb, async (req, res) => {
  const q = await pool.query(
    'SELECT id,email,full_name,age,preferred_language,dominant_hand,stroke_date,rehab_start_date,writing_ability,writing_difficulty,role FROM users WHERE id=$1',
    [req.auth.sub]
  );
  if (!q.rowCount) return res.status(404).json({ error: 'Account not found.' });
  res.json(q.rows[0]);
});

app.put('/api/profile', auth, requireDb, async (req, res) => {
  const p = z
    .object({
      full_name: z.string().min(2).max(120),
      age: z.preprocess(
        (v) => (v === '' || v === undefined || v === null ? null : v),
        z.coerce.number().int().min(1).max(120).nullable()
      ),
      preferred_language: z.enum(['English', 'Tamil', 'Both']),
      dominant_hand: z.enum(['Right', 'Left']),
      writing_ability: z.string().max(1000).nullable(),
      writing_difficulty: z.string().max(1000).nullable(),
    })
    .safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: 'Please check the profile fields.' });
  const x = p.data;
  const q = await pool.query(
    'UPDATE users SET full_name=$2,age=$3,preferred_language=$4,dominant_hand=$5,writing_ability=$6,writing_difficulty=$7 WHERE id=$1 RETURNING id,email,full_name,age,preferred_language,dominant_hand,writing_ability,writing_difficulty,role',
    [
      req.auth.sub,
      x.full_name,
      x.age,
      x.preferred_language,
      x.dominant_hand,
      x.writing_ability,
      x.writing_difficulty,
    ]
  );
  res.json(q.rows[0]);
});

app.get('/api/dashboard', auth, requireDb, async (req, res) => {
  const id = req.auth.sub;
  const requestedTarget = typeof req.query.target === 'string' ? req.query.target : null;
  const [user, samples, sessions] = await Promise.all([
    pool.query(
      'SELECT id,email,full_name,age,preferred_language,dominant_hand,writing_ability,writing_difficulty,role FROM users WHERE id=$1',
      [id]
    ),
    pool.query(
      'SELECT id,language,prompt,metrics,created_at,ai_analysis FROM samples WHERE user_id=$1 ORDER BY created_at DESC LIMIT 30',
      [id]
    ),
    pool.query(
      'SELECT * FROM exercise_sessions WHERE user_id=$1 ORDER BY completed_at DESC LIMIT 50',
      [id]
    ),
  ]);
  const hist = sessions.rows;
  const latest = samples.rows[0];
  const latestSession = hist[0];
  const sessionCurrent =
    latestSession && (!latest || new Date(latestSession.completed_at) >= new Date(latest.created_at));
  const metricHistory = sessionCurrent ? hist.slice(1) : hist;
  const currentFeatures = sessionCurrent ? latestSession.metrics : latest?.metrics || {};
  const exercise = chooseExercise(
    currentFeatures,
    metricHistory,
    latestSession?.language || latest?.language || 'English',
    {
      sequenceHistory: hist,
      currentTarget: sessionCurrent ? latestSession.target : null,
      requestedTarget,
    }
  );
  const practiceRecords = hist.map((s) => ({
    id: s.id,
    target: s.target,
    stage: s.stage || getStageForTarget(s.target),
    language: s.language,
    category: s.category,
    accuracy: s.accuracy ?? s.metrics?.componentAssessment?.overallSimilarityPercent ?? null,
    passed: Boolean(s.passed),
    attemptNumber: s.attempt_number || 1,
    practicedItem: s.practiced_item || {},
    completedAt: s.completed_at,
  }));
  res.json({ user: user.rows[0], samples: samples.rows, sessions: hist, exercise, practiceRecords });
});

app.get('/api/practice/records', auth, requireDb, async (req, res) => {
  const q = await pool.query(
    'SELECT id,language,category,stage,target,source_target,source_language,difficulty,accuracy,passed,attempt_number,practiced_item,recommendation_reason,completed_at FROM exercise_sessions WHERE user_id=$1 ORDER BY completed_at DESC LIMIT 100',
    [req.auth.sub]
  );
  res.json(q.rows);
});

app.post('/api/samples', auth, requireDb, async (req, res) => {
  const p = z
    .object({
      language: z.enum(['English', 'Tamil']),
      prompt: z.string().max(500).optional(),
      strokes: z
        .array(
          z.array(
            z.object({
              x: z.number(),
              y: z.number(),
              t: z.number(),
              pressure: z.number().optional(),
            })
          )
        )
        .max(2500),
      imageData: z.string().max(11000000).optional(),
      assessment: z.boolean().optional(),
    })
    .safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: 'The handwriting sample could not be read.' });
  const x = p.data;
  const metrics = measure(x.strokes);
  const old = await pool.query(
    'SELECT metrics FROM samples WHERE user_id=$1 AND language=$2 ORDER BY created_at DESC LIMIT 1',
    [req.auth.sub, x.language]
  );
  let ai = null;
  if (x.assessment) {
    if (!limitGemini(req.auth.sub)) {
      return res
        .status(429)
        .json({ error: 'You have reached the hourly AI request limit. Please try again later.' });
    }
    try {
      ai = await analyze({
        metrics,
        language: x.language,
        prompt: x.prompt,
        previous: old.rows[0]?.metrics,
        imageData: x.imageData,
      });
    } catch (e) {
      return res.status(e.status || 502).json({ error: e.message, metrics });
    }
  }
  const q = await pool.query(
    'INSERT INTO samples(user_id,language,prompt,image_data,strokes,metrics,ai_analysis) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,language,prompt,metrics,ai_analysis,created_at',
    [
      req.auth.sub,
      x.language,
      x.prompt || null,
      x.imageData || null,
      JSON.stringify(x.strokes),
      JSON.stringify(metrics),
      ai ? JSON.stringify(ai) : null,
    ]
  );
  res.status(201).json(q.rows[0]);
});

app.post('/api/assistant', auth, requireDb, async (req, res) => {
  const question = String(req.body.question || '').slice(0, 1500);
  if (!question.trim()) return res.status(400).json({ error: 'Write a question first.' });
  if (!limitGemini(req.auth.sub)) {
    return res
      .status(429)
      .json({ error: 'You have reached the hourly AI request limit. Please try again later.' });
  }
  try {
    const result = await analyze({
      metrics: { question },
      language: req.body.language || 'English',
      prompt: `Answer platform or practice question: ${question}`,
    });
    res.json({
      answer:
        result.explanation ||
        result.observations?.join(' ') ||
        'I can help explain your practice and measured results.',
    });
  } catch (e) {
    res.status(e.status || 502).json({ error: e.message });
  }
});

app.post('/api/sessions', auth, requireDb, async (req, res) => {
  const p = z
    .object({
      language: z.enum(['English', 'Tamil']),
      category: z.string().min(2).max(80),
      stage: z.enum(['alphabet_probe', 'simple_strokes', 'complex_strokes', 'alphabets']).optional(),
      difficulty: z.coerce.number().int().min(1).max(5),
      target: z.string().max(500),
      repetitions: z.coerce.number().int().min(1).max(30),
      strokes: z
        .array(
          z.array(
            z.object({
              x: z.number(),
              y: z.number(),
              t: z.number(),
              pressure: z.number().optional(),
            })
          )
        )
        .max(2500),
      reason: z.string().max(500),
      submissionId: z.string().uuid().optional(),
      sourceTarget: z.string().max(500).nullable().optional(),
      sourceLanguage: z.enum(['English', 'Tamil']).nullable().optional(),
    })
    .safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: 'Please complete the exercise before saving.' });
  const x = p.data;
  const previous = await pool.query(
    'SELECT target,metrics,difficulty FROM exercise_sessions WHERE user_id=$1 ORDER BY completed_at DESC LIMIT 20',
    [req.auth.sub]
  );
  const componentAssessment = assessStrokeComponents(x.strokes, x.target, previous.rows);
  const metrics = { ...measure(x.strokes), componentAssessment };
  const stage = x.stage || getStageForTarget(x.target);
  const attemptNumber = previous.rows.filter((row) => row.target === x.target).length + 1;
  const { accuracy, passed, practicedItem } = buildPracticeRecord(
    x,
    componentAssessment,
    stage,
    attemptNumber
  );

  const q = await pool.query(
    `INSERT INTO exercise_sessions(
       user_id,language,category,stage,difficulty,target,repetitions,score,accuracy,passed,attempt_number,practiced_item,metrics,recommendation_reason,strokes,client_submission_id,source_target,source_language
     )
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
     ON CONFLICT (user_id,client_submission_id) DO UPDATE SET client_submission_id=EXCLUDED.client_submission_id
     RETURNING *`,
    [
      req.auth.sub,
      x.language,
      x.category,
      stage,
      x.difficulty,
      x.target,
      x.repetitions,
      accuracy,
      accuracy,
      passed,
      attemptNumber,
      JSON.stringify(practicedItem),
      JSON.stringify(metrics),
      x.reason,
      JSON.stringify(x.strokes),
      x.submissionId || null,
      x.sourceTarget || null,
      x.sourceLanguage || null,
    ]
  );
  res.status(201).json(q.rows[0]);
});

app.get('/api/history', auth, requireDb, async (req, res) =>
  res.json(
    (
      await pool.query(
        'SELECT id,language,prompt,image_data,metrics,ai_analysis,created_at FROM samples WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100',
        [req.auth.sub]
      )
    ).rows
  )
);

app.get('/api/samples/:id', auth, requireDb, async (req, res) => {
  const q = await pool.query(
    'SELECT id,language,prompt,image_data,metrics,created_at FROM samples WHERE id=$1 AND user_id=$2',
    [req.params.id, req.auth.sub]
  );
  if (!q.rowCount) return res.status(404).json({ error: 'Sample not found.' });
  res.json(q.rows[0]);
});

app.get('/api/therapist/clients', auth, requireDb, async (req, res) => {
  if (req.auth.role !== 'therapist') {
    return res.status(403).json({ error: 'Therapist access is required.' });
  }
  const q = await pool.query(
    'SELECT u.id,u.full_name,u.preferred_language,u.rehab_start_date,count(DISTINCT s.id)::int AS samples,count(DISTINCT e.id)::int AS sessions,max(s.created_at) AS latest_sample FROM therapist_assignments a JOIN users u ON u.id=a.user_id LEFT JOIN samples s ON s.user_id=u.id LEFT JOIN exercise_sessions e ON e.user_id=u.id WHERE a.therapist_id=$1 GROUP BY u.id ORDER BY u.full_name',
    [req.auth.sub]
  );
  res.json(q.rows);
});

app.get('/api/therapist/clients/:id', auth, requireDb, async (req, res) => {
  if (req.auth.role !== 'therapist') {
    return res.status(403).json({ error: 'Therapist access is required.' });
  }
  const allowed = await pool.query(
    'SELECT 1 FROM therapist_assignments WHERE therapist_id=$1 AND user_id=$2',
    [req.auth.sub, req.params.id]
  );
  if (!allowed.rowCount) {
    return res.status(403).json({ error: 'This client is not assigned to your account.' });
  }
  const [samples, sessions] = await Promise.all([
    pool.query(
      'SELECT id,language,prompt,image_data,metrics,ai_analysis,created_at FROM samples WHERE user_id=$1 ORDER BY created_at DESC',
      [req.params.id]
    ),
    pool.query('SELECT * FROM exercise_sessions WHERE user_id=$1 ORDER BY completed_at DESC', [
      req.params.id,
    ]),
  ]);
  res.json({ samples: samples.rows, sessions: sessions.rows });
});

app.use((e, _q, res, _n) => {
  console.error(e);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

app.listen(process.env.PORT || 4000, () => console.log(`API listening on ${process.env.PORT || 4000}`));
