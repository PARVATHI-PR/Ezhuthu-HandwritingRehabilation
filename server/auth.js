import { createUserClient, isSupabaseConfigured } from './db.js';

export const USER_FIELDS =
  'id,email,full_name,age,preferred_language,dominant_hand,stroke_date,rehab_start_date,writing_ability,writing_difficulty,role';

export function hasAuthConfig() {
  return isSupabaseConfigured();
}

export async function loadOrCreateProfile(supabase, authUser) {
  const { data: existing, error: selectErr } = await supabase
    .from('users')
    .select(USER_FIELDS)
    .eq('id', authUser.id)
    .maybeSingle();

  if (selectErr) throw selectErr;
  if (existing) return existing;

  const meta = authUser.user_metadata || {};
  const rawAge = meta.age !== undefined && meta.age !== null && meta.age !== '' ? Number(meta.age) : null;
  const age = Number.isInteger(rawAge) && rawAge >= 1 && rawAge <= 120 ? rawAge : null;
  const preferred_language = ['English', 'Tamil', 'Both'].includes(meta.preferred_language)
    ? meta.preferred_language
    : 'English';
  const dominant_hand = ['Right', 'Left'].includes(meta.dominant_hand) ? meta.dominant_hand : 'Right';
  const full_name =
    (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
    (authUser.email ? authUser.email.split('@')[0] : 'User');

  const { data: created, error: insertErr } = await supabase
    .from('users')
    .insert({
      id: authUser.id,
      email: (authUser.email || '').toLowerCase(),
      full_name,
      age,
      preferred_language,
      dominant_hand,
      writing_ability: typeof meta.writing_ability === 'string' ? meta.writing_ability.trim() || null : null,
      writing_difficulty:
        typeof meta.writing_difficulty === 'string' ? meta.writing_difficulty.trim() || null : null,
      role: 'user',
      consent_at: new Date().toISOString(),
    })
    .select(USER_FIELDS)
    .single();

  if (insertErr) throw insertErr;
  return created;
}

export async function auth(req, res, next) {
  if (!isSupabaseConfigured()) {
    return res.status(503).json({
      error: 'Supabase is not configured. Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in .env.',
    });
  }
  const header = req.headers.authorization || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  const token = match ? match[1].trim() : '';
  if (!token) {
    return res.status(401).json({ error: 'Please sign in again.' });
  }
  try {
    const supabase = createUserClient(token);
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data?.user) {
      return res.status(401).json({ error: 'Please sign in again.' });
    }
    const profile = await loadOrCreateProfile(supabase, data.user);
    req.supabase = supabase;
    req.user = profile;
    req.auth = {
      sub: data.user.id,
      email: data.user.email,
      role: profile.role,
    };
    next();
  } catch (err) {
    console.error('Auth verification error:', err);
    return res.status(401).json({ error: 'Please sign in again.' });
  }
}
