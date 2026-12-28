import 'dotenv/config';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { pool, requireDb } from './db.js';
import { auth, hasAuthSecret, requireAuthConfig, sign } from './auth.js';
import { measure } from './metrics.js';
import { chooseExercise } from './adaptive.js';
import { analyze } from './gemini.js';

const app = express();
const aiCalls = new Map();

const USER_FIELDS =
  'id,email,full_name,age,preferred_language,dominant_hand,stroke_date,rehab_start_date,writing_ability,writing_difficulty,role';

function parseCorsOrigin(raw) {
  if (!raw || !raw.trim()) return true;
  const list = raw
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  if (!list.length) return true;
  return list.length === 1 ? list[0] : list;
}

const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

function formatDbError(err, fallback = 'Something went wrong. Please try again.') {
  const codes = new Set([
    err?.code,
    ...(Array.isArray(err?.errors) ? err.errors.map((e) => e?.code) : []),
  ]);
  if (codes.has('23505')) {
    return { status: 409, error: 'An account with that email already exists.' };
  }
  if (codes.has('42P01') || codes.has('42883')) {
    return {
      status: 503,
      error: 'Database tables are not initialized. Please run server/schema.sql.',
    };
  }
  if (
    codes.has('ECONNREFUSED') ||
    codes.has('ENOTFOUND') ||
    codes.has('ETIMEDOUT') ||
    codes.has('28P01') ||
    codes.has('28000') ||
    codes.has('3D000') ||
    codes.has('57P03')
  ) {
    return {
      status: 503,
      error: 'Cannot connect to the database. Check DATABASE_URL and ensure PostgreSQL is running.',
    };
  }
  return { status: 500, error: fallback };
}

const registerSchema = z.object({
  fullName: z
    .string({ required_error: 'Please enter your full name.' })
    .trim()
    .min(2, 'Full name must be at least 2 characters.')
    .max(120, 'Full name must be 120 characters or fewer.'),
  email: z
    .string({ required_error: 'Please enter your email address.' })
    .trim()
    .email('Please enter a valid email address.')
    .max(254, 'Email address is too long.')
    .transform((v) => v.toLowerCase()),
  password: z
    .string({ required_error: 'Please enter a password.' })
    .min(10, 'Password must be at least 10 characters.')
    .max(200, 'Password must be 200 characters or fewer.'),
  age: z.preprocess(
    (v) => (v === '' || v === undefined || v === null ? undefined : v),
    z.coerce
      .number({ invalid_type_error: 'Age must be a whole number.' })
      .int('Age must be a whole number.')
      .min(1, 'Age must be between 1 and 120.')
      .max(120, 'Age must be between 1 and 120.')
      .optional()
  ),
  preferredLanguage: z.enum(['English', 'Tamil', 'Both']).default('English'),
  dominantHand: z.enum(['Right', 'Left']).default('Right'),
  writingAbility: z.preprocess(
    (v) => (v === undefined || v === null ? undefined : String(v).trim() || undefined),
    z.string().max(1000).optional()
  ),
  writingDifficulty: z.preprocess(
    (v) => (v === undefined || v === null ? undefined : String(v).trim() || undefined),
    z.string().max(1000).optional()
  ),
  consent: z.literal(true, {
    errorMap: () => ({
      message: 'Please agree to store your writing samples and practice data to create an account.',
    }),
  }),
});

const loginSchema = z.object({
  email: z
    .string({ required_error: 'Please enter your email address.' })
    .trim()
    .email('Please enter a valid email address.')
    .transform((v) => v.toLowerCase()),
  password: z
    .string({ required_error: 'Please enter your password.' })
    .min(1, 'Please enter your password.'),
});

const profileSchema = z.object({
  full_name: z
    .string({ required_error: 'Please enter your full name.' })
    .trim()
    .min(2, 'Full name must be at least 2 characters.')
    .max(120, 'Full name must be 120 characters or fewer.'),
  age: z.preprocess(
    (v) => (v === '' || v === undefined || v === null ? null : v),
    z.coerce
      .number({ invalid_type_error: 'Age must be a whole number.' })
      .int('Age must be a whole number.')
      .min(1, 'Age must be between 1 and 120.')
      .max(120, 'Age must be between 1 and 120.')
      .nullable()
  ),
  preferred_language: z.enum(['English', 'Tamil', 'Both']),
  dominant_hand: z.enum(['Right', 'Left']),
  writing_ability: z.preprocess(
    (v) => (v === undefined || v === null ? null : String(v).trim() || null),
    z.string().max(1000).nullable()
  ),
  writing_difficulty: z.preprocess(
    (v) => (v === undefined || v === null ? null : String(v).trim() || null),
    z.string().max(1000).nullable()
  ),
});

app.use(cors({ origin: parseCorsOrigin(process.env.CLIENT_ORIGIN) }));
app.use(express.json({ limit: '12mb' }));

function limitGemini(userId) {
  const now = Date.now();
  const items = (aiCalls.get(userId) || []).filter((t) => now - t < 3600000);
  if (items.length >= 20) return false;
  items.push(now);
  aiCalls.set(userId, items);
  return true;
}

app.get('/api/health', (_req, res) =>
  res.json({
    ok: true,
    database: Boolean(pool),
    auth: hasAuthSecret(),
    gemini: Boolean(process.env.GEMINI_API_KEY),
  })
);

app.post(
  '/api/auth/register',
  requireDb,
  requireAuthConfig,
  asyncHandler(async (req, res) => {
    const parsed = registerSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }
    const x = parsed.data;
    try {
      const existing = await pool.query('SELECT 1 FROM users WHERE LOWER(email) = $1', [x.email]);
      if (existing.rowCount) {
        return res.status(409).json({ error: 'An account with that email already exists.' });
      }
      const hash = await bcrypt.hash(x.password, 12);
      const q = await pool.query(
        `INSERT INTO users(email,password_hash,full_name,age,preferred_language,dominant_hand,writing_ability,writing_difficulty,consent_at)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,now())
         RETURNING ${USER_FIELDS}`,
        [
          x.email,
          hash,
          x.fullName,
          x.age ?? null,
          x.preferredLanguage,
          x.dominantHand,
          x.writingAbility ?? null,
          x.writingDifficulty ?? null,
        ]
      );
      const user = q.rows[0];
      res.status(201).json({ token: sign(user), user });
    } catch (e) {
      console.error('Register error:', e);
      const { status, error } = formatDbError(e, 'Could not create account.');
      res.status(status).json({ error });
    }
  })
);

app.post(
  '/api/auth/login',
  requireDb,
  requireAuthConfig,
  asyncHandler(async (req, res) => {
    const parsed = loginSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }
    const { email, password } = parsed.data;
    try {
      const q = await pool.query(
        `SELECT ${USER_FIELDS},password_hash FROM users WHERE LOWER(email) = $1 LIMIT 1`,
        [email]
      );
      if (!q.rowCount || !q.rows[0].password_hash) {
        return res.status(401).json({ error: 'Email or password is incorrect.' });
      }
      let valid = false;
      try {
        valid = await bcrypt.compare(password, q.rows[0].password_hash);
      } catch {
        valid = false;
      }
      if (!valid) {
        return res.status(401).json({ error: 'Email or password is incorrect.' });
      }
      const user = { ...q.rows[0] };
      delete user.password_hash;
      res.json({ token: sign(user), user });
    } catch (e) {
      console.error('Login error:', e);
      const { status, error } = formatDbError(e, 'Could not sign in. Please try again.');
      res.status(status).json({ error });
    }
  })
);

app.get(
  '/api/me',
  auth,
  requireDb,
  asyncHandler(async (req, res) => {
    const q = await pool.query(`SELECT ${USER_FIELDS} FROM users WHERE id = $1`, [req.auth.sub]);
    if (!q.rowCount) return res.status(404).json({ error: 'Account not found.' });
    res.json(q.rows[0]);
  })
);

app.put(
  '/api/profile',
  auth,
  requireDb,
  asyncHandler(async (req, res) => {
    const parsed = profileSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message || 'Please check the profile fields.' });
    }
    const x = parsed.data;
    const q = await pool.query(
      `UPDATE users
       SET full_name=$2,age=$3,preferred_language=$4,dominant_hand=$5,writing_ability=$6,writing_difficulty=$7
       WHERE id=$1
       RETURNING ${USER_FIELDS}`,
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
    if (!q.rowCount) return res.status(404).json({ error: 'Account not found.' });
    res.json(q.rows[0]);
  })
);

app.get(
  '/api/dashboard',
  auth,
  requireDb,
  asyncHandler(async (req, res) => {
    const id = req.auth.sub;
    const [user, samples, sessions] = await Promise.all([
      pool.query(`SELECT ${USER_FIELDS} FROM users WHERE id = $1`, [id]),
      pool.query(
        'SELECT id,language,prompt,metrics,created_at,ai_analysis FROM samples WHERE user_id=$1 ORDER BY created_at DESC LIMIT 30',
        [id]
      ),
      pool.query(
        'SELECT * FROM exercise_sessions WHERE user_id=$1 ORDER BY completed_at DESC LIMIT 50',
        [id]
      ),
    ]);
    if (!user.rowCount) {
      return res.status(401).json({ error: 'Account not found. Please sign in again.' });
    }
    const hist = sessions.rows;
    const latest = samples.rows[0];
    const exercise = chooseExercise(latest?.metrics || {}, hist, latest?.language || 'English');
    res.json({ user: user.rows[0], samples: samples.rows, sessions: hist, exercise });
  })
);

app.post(
  '/api/samples',
  auth,
  requireDb,
  asyncHandler(async (req, res) => {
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
  })
);

app.post(
  '/api/assistant',
  auth,
  requireDb,
  asyncHandler(async (req, res) => {
    const question = String(req.body?.question || '').slice(0, 1500);
    if (!question.trim()) return res.status(400).json({ error: 'Write a question first.' });
    if (!limitGemini(req.auth.sub)) {
      return res
        .status(429)
        .json({ error: 'You have reached the hourly AI request limit. Please try again later.' });
    }
    try {
      const result = await analyze({
        metrics: { question },
        language: req.body?.language || 'English',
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
  })
);

app.post(
  '/api/sessions',
  auth,
  requireDb,
  asyncHandler(async (req, res) => {
    const p = z
      .object({
        language: z.enum(['English', 'Tamil']),
        category: z.string().min(2).max(80),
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
      })
      .safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: 'Please complete the exercise before saving.' });
    const x = p.data;
    const metrics = measure(x.strokes);
    const score = Math.round(metrics.smoothness * 0.7 + metrics.consistency * 0.3);
    const q = await pool.query(
      'INSERT INTO exercise_sessions(user_id,language,category,difficulty,target,repetitions,score,metrics,recommendation_reason) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *',
      [
        req.auth.sub,
        x.language,
        x.category,
        x.difficulty,
        x.target,
        x.repetitions,
        score,
        JSON.stringify(metrics),
        x.reason,
      ]
    );
    res.status(201).json(q.rows[0]);
  })
);

app.get(
  '/api/history',
  auth,
  requireDb,
  asyncHandler(async (req, res) => {
    const q = await pool.query(
      'SELECT id,language,prompt,image_data,metrics,ai_analysis,created_at FROM samples WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100',
      [req.auth.sub]
    );
    res.json(q.rows);
  })
);

app.get(
  '/api/samples/:id',
  auth,
  requireDb,
  asyncHandler(async (req, res) => {
    const q = await pool.query(
      'SELECT id,language,prompt,image_data,metrics,created_at FROM samples WHERE id=$1 AND user_id=$2',
      [req.params.id, req.auth.sub]
    );
    if (!q.rowCount) return res.status(404).json({ error: 'Sample not found.' });
    res.json(q.rows[0]);
  })
);

app.get(
  '/api/therapist/clients',
  auth,
  requireDb,
  asyncHandler(async (req, res) => {
    if (req.auth.role !== 'therapist') {
      return res.status(403).json({ error: 'Therapist access is required.' });
    }
    const q = await pool.query(
      'SELECT u.id,u.full_name,u.preferred_language,u.rehab_start_date,count(DISTINCT s.id)::int AS samples,count(DISTINCT e.id)::int AS sessions,max(s.created_at) AS latest_sample FROM therapist_assignments a JOIN users u ON u.id=a.user_id LEFT JOIN samples s ON s.user_id=u.id LEFT JOIN exercise_sessions e ON e.user_id=u.id WHERE a.therapist_id=$1 GROUP BY u.id ORDER BY u.full_name',
      [req.auth.sub]
    );
    res.json(q.rows);
  })
);

app.get(
  '/api/therapist/clients/:id',
  auth,
  requireDb,
  asyncHandler(async (req, res) => {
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
  })
);

app.use((e, _req, res, _next) => {
  console.error(e);
  if (e?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid request format.' });
  }
  const { status, error } = formatDbError(e, 'Something went wrong. Please try again.');
  res.status(status).json({ error });
});

export { app };

const isMain =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const port = process.env.PORT || 4000;
  app.listen(port, () => console.log(`API listening on ${port}`));
}
