import 'dotenv/config';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import express from 'express';
import cors from 'cors';
import { z } from 'zod';
import { createPublicClient, createUserClient, isSupabaseConfigured, requireDb } from './db.js';
import { auth, hasAuthConfig, loadOrCreateProfile, USER_FIELDS } from './auth.js';
import { measure } from './metrics.js';
import { chooseExercise } from './adaptive.js';
import { analyze } from './gemini.js';

const app = express();
const aiCalls = new Map();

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

function formatSupabaseError(err, fallback = 'Something went wrong. Please try again.') {
  const msg = String(err?.message || '');
  const code = String(err?.code || '');

  if (code === '23505' || /already registered|already exists/i.test(msg)) {
    return { status: 409, error: 'An account with that email already exists.' };
  }
  if (/email not confirmed/i.test(msg)) {
    return {
      status: 403,
      error: 'Please confirm your email address using the link we sent you before signing in.',
    };
  }
  if (/invalid login credentials/i.test(msg)) {
    return { status: 401, error: 'Email or password is incorrect.' };
  }
  if (/rate limit|too many requests/i.test(msg) || err?.status === 429) {
    return { status: 429, error: 'Too many requests. Please wait a moment and try again.' };
  }
  if (/password.*at least/i.test(msg)) {
    return { status: 400, error: msg };
  }
  if (code === '42P01' || /relation .* does not exist/i.test(msg)) {
    return {
      status: 503,
      error: 'Database tables are not initialized. Please apply server/schema.sql in Supabase.',
    };
  }
  if (/fetch failed|ENOTFOUND|ECONNREFUSED|ETIMEDOUT/i.test(msg)) {
    return {
      status: 503,
      error: 'Cannot connect to Supabase. Check your network connection and SUPABASE_URL.',
    };
  }
  return { status: err?.status && err.status >= 400 && err.status < 600 ? err.status : 500, error: fallback };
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
    database: isSupabaseConfigured(),
    supabase: isSupabaseConfigured(),
    auth: hasAuthConfig(),
    gemini: Boolean(process.env.GEMINI_API_KEY),
  })
);

app.post(
  '/api/auth/register',
  requireDb,
  asyncHandler(async (req, res) => {
    const parsed = registerSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }
    const x = parsed.data;
    const supabase = createPublicClient();
    const { data, error } = await supabase.auth.signUp({
      email: x.email,
      password: x.password,
      options: {
        data: {
          full_name: x.fullName,
          age: x.age ?? null,
          preferred_language: x.preferredLanguage,
          dominant_hand: x.dominantHand,
          writing_ability: x.writingAbility ?? null,
          writing_difficulty: x.writingDifficulty ?? null,
        },
      },
    });

    if (error) {
      console.error('Register error:', error);
      const { status, error: message } = formatSupabaseError(error, 'Could not create account.');
      return res.status(status).json({ error: message });
    }

    // Supabase returns empty identities array when email already exists and confirmation is enabled
    if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return res.status(409).json({ error: 'An account with that email already exists.' });
    }

    if (data?.session?.access_token && data?.user) {
      const userClient = createUserClient(data.session.access_token);
      const user = await loadOrCreateProfile(userClient, data.user);
      return res.status(201).json({
        token: data.session.access_token,
        refreshToken: data.session.refresh_token,
        user,
      });
    }

    return res.status(201).json({
      requiresConfirmation: true,
      message: 'Account created! Please check your email and confirm your address, then sign in.',
    });
  })
);

app.post(
  '/api/auth/login',
  requireDb,
  asyncHandler(async (req, res) => {
    const parsed = loginSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }
    const { email, password } = parsed.data;
    const supabase = createPublicClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error || !data?.session?.access_token || !data?.user) {
      console.error('Login error:', error);
      const { status, error: message } = formatSupabaseError(
        error || { message: 'Invalid login credentials' },
        'Email or password is incorrect.'
      );
      return res.status(status).json({ error: message });
    }

    const userClient = createUserClient(data.session.access_token);
    const user = await loadOrCreateProfile(userClient, data.user);
    res.json({
      token: data.session.access_token,
      refreshToken: data.session.refresh_token,
      user,
    });
  })
);

app.post(
  '/api/auth/refresh',
  requireDb,
  asyncHandler(async (req, res) => {
    const refreshToken = String(req.body?.refreshToken || '').trim();
    if (!refreshToken) {
      return res.status(401).json({ error: 'Please sign in again.' });
    }
    const supabase = createPublicClient();
    const { data, error } = await supabase.auth.refreshSession({ refresh_token: refreshToken });
    if (error || !data?.session?.access_token || !data?.user) {
      return res.status(401).json({ error: 'Please sign in again.' });
    }
    const userClient = createUserClient(data.session.access_token);
    const user = await loadOrCreateProfile(userClient, data.user);
    res.json({
      token: data.session.access_token,
      refreshToken: data.session.refresh_token,
      user,
    });
  })
);

app.get(
  '/api/me',
  auth,
  asyncHandler(async (req, res) => {
    res.json(req.user);
  })
);

app.put(
  '/api/profile',
  auth,
  asyncHandler(async (req, res) => {
    const parsed = profileSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res
        .status(400)
        .json({ error: parsed.error.issues[0].message || 'Please check the profile fields.' });
    }
    const x = parsed.data;
    const { data, error } = await req.supabase
      .from('users')
      .update({
        full_name: x.full_name,
        age: x.age,
        preferred_language: x.preferred_language,
        dominant_hand: x.dominant_hand,
        writing_ability: x.writing_ability,
        writing_difficulty: x.writing_difficulty,
      })
      .eq('id', req.auth.sub)
      .select(USER_FIELDS)
      .single();

    if (error) throw error;
    res.json(data);
  })
);

app.get(
  '/api/dashboard',
  auth,
  asyncHandler(async (req, res) => {
    const id = req.auth.sub;
    const [samplesRes, sessionsRes] = await Promise.all([
      req.supabase
        .from('samples')
        .select('id,language,prompt,metrics,created_at,ai_analysis')
        .eq('user_id', id)
        .order('created_at', { ascending: false })
        .limit(30),
      req.supabase
        .from('exercise_sessions')
        .select('*')
        .eq('user_id', id)
        .order('completed_at', { ascending: false })
        .limit(50),
    ]);

    if (samplesRes.error) throw samplesRes.error;
    if (sessionsRes.error) throw sessionsRes.error;

    const samples = samplesRes.data || [];
    const hist = sessionsRes.data || [];
    const latest = samples[0];
    const exercise = chooseExercise(latest?.metrics || {}, hist, latest?.language || 'English');
    res.json({ user: req.user, samples, sessions: hist, exercise });
  })
);

app.post(
  '/api/samples',
  auth,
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
    const { data: oldRows, error: oldErr } = await req.supabase
      .from('samples')
      .select('metrics')
      .eq('user_id', req.auth.sub)
      .eq('language', x.language)
      .order('created_at', { ascending: false })
      .limit(1);
    if (oldErr) throw oldErr;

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
          previous: oldRows?.[0]?.metrics,
          imageData: x.imageData,
        });
      } catch (e) {
        return res.status(e.status || 502).json({ error: e.message, metrics });
      }
    }

    const { data, error } = await req.supabase
      .from('samples')
      .insert({
        user_id: req.auth.sub,
        language: x.language,
        prompt: x.prompt || null,
        image_data: x.imageData || null,
        strokes: x.strokes,
        metrics,
        ai_analysis: ai,
      })
      .select('id,language,prompt,metrics,ai_analysis,created_at')
      .single();

    if (error) throw error;
    res.status(201).json(data);
  })
);

app.post(
  '/api/assistant',
  auth,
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

    const { data, error } = await req.supabase
      .from('exercise_sessions')
      .insert({
        user_id: req.auth.sub,
        language: x.language,
        category: x.category,
        difficulty: x.difficulty,
        target: x.target,
        repetitions: x.repetitions,
        score,
        metrics,
        recommendation_reason: x.reason,
      })
      .select('*')
      .single();

    if (error) throw error;
    res.status(201).json(data);
  })
);

app.get(
  '/api/history',
  auth,
  asyncHandler(async (req, res) => {
    const { data, error } = await req.supabase
      .from('samples')
      .select('id,language,prompt,image_data,metrics,ai_analysis,created_at')
      .eq('user_id', req.auth.sub)
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) throw error;
    res.json(data || []);
  })
);

app.get(
  '/api/samples/:id',
  auth,
  asyncHandler(async (req, res) => {
    const { data, error } = await req.supabase
      .from('samples')
      .select('id,language,prompt,image_data,metrics,created_at')
      .eq('id', req.params.id)
      .eq('user_id', req.auth.sub)
      .maybeSingle();
    if (error) throw error;
    if (!data) return res.status(404).json({ error: 'Sample not found.' });
    res.json(data);
  })
);

app.get(
  '/api/therapist/clients',
  auth,
  asyncHandler(async (req, res) => {
    if (req.auth.role !== 'therapist') {
      return res.status(403).json({ error: 'Therapist access is required.' });
    }
    const { data: assignments, error: assignErr } = await req.supabase
      .from('therapist_assignments')
      .select('user_id')
      .eq('therapist_id', req.auth.sub);
    if (assignErr) throw assignErr;

    const clientIds = (assignments || []).map((a) => a.user_id);
    if (!clientIds.length) return res.json([]);

    const [clientsRes, samplesRes, sessionsRes] = await Promise.all([
      req.supabase
        .from('users')
        .select('id,full_name,preferred_language,rehab_start_date')
        .in('id', clientIds)
        .order('full_name', { ascending: true }),
      req.supabase.from('samples').select('user_id,created_at').in('user_id', clientIds),
      req.supabase.from('exercise_sessions').select('user_id').in('user_id', clientIds),
    ]);

    if (clientsRes.error) throw clientsRes.error;
    if (samplesRes.error) throw samplesRes.error;
    if (sessionsRes.error) throw sessionsRes.error;

    const sampleStats = new Map();
    for (const s of samplesRes.data || []) {
      const prev = sampleStats.get(s.user_id) || { count: 0, latest: null };
      prev.count += 1;
      if (!prev.latest || new Date(s.created_at) > new Date(prev.latest)) {
        prev.latest = s.created_at;
      }
      sampleStats.set(s.user_id, prev);
    }

    const sessionCounts = new Map();
    for (const e of sessionsRes.data || []) {
      sessionCounts.set(e.user_id, (sessionCounts.get(e.user_id) || 0) + 1);
    }

    res.json(
      (clientsRes.data || []).map((u) => {
        const st = sampleStats.get(u.id) || { count: 0, latest: null };
        return {
          ...u,
          samples: st.count,
          sessions: sessionCounts.get(u.id) || 0,
          latest_sample: st.latest,
        };
      })
    );
  })
);

app.get(
  '/api/therapist/clients/:id',
  auth,
  asyncHandler(async (req, res) => {
    if (req.auth.role !== 'therapist') {
      return res.status(403).json({ error: 'Therapist access is required.' });
    }
    const { data: allowed, error: allowErr } = await req.supabase
      .from('therapist_assignments')
      .select('id')
      .eq('therapist_id', req.auth.sub)
      .eq('user_id', req.params.id)
      .maybeSingle();
    if (allowErr) throw allowErr;
    if (!allowed) {
      return res.status(403).json({ error: 'This client is not assigned to your account.' });
    }

    const [samplesRes, sessionsRes] = await Promise.all([
      req.supabase
        .from('samples')
        .select('id,language,prompt,image_data,metrics,ai_analysis,created_at')
        .eq('user_id', req.params.id)
        .order('created_at', { ascending: false }),
      req.supabase
        .from('exercise_sessions')
        .select('*')
        .eq('user_id', req.params.id)
        .order('completed_at', { ascending: false }),
    ]);
    if (samplesRes.error) throw samplesRes.error;
    if (sessionsRes.error) throw sessionsRes.error;

    res.json({ samples: samplesRes.data || [], sessions: sessionsRes.data || [] });
  })
);

app.use((e, _req, res, _next) => {
  console.error(e);
  if (e?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid request format.' });
  }
  const { status, error } = formatSupabaseError(e, 'Something went wrong. Please try again.');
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
