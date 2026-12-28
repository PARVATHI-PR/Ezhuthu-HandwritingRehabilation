-- Supabase schema for Stroke & Script (run in Supabase SQL Editor or via migration)
CREATE SCHEMA IF NOT EXISTS private;

CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  age INTEGER CHECK (age BETWEEN 1 AND 120),
  preferred_language TEXT NOT NULL DEFAULT 'English' CHECK (preferred_language IN ('English', 'Tamil', 'Both')),
  dominant_hand TEXT NOT NULL DEFAULT 'Right' CHECK (dominant_hand IN ('Right', 'Left')),
  stroke_date DATE,
  rehab_start_date DATE NOT NULL DEFAULT CURRENT_DATE,
  writing_ability TEXT,
  writing_difficulty TEXT,
  caregiver_details TEXT,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'therapist')),
  consent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_idx ON public.users (LOWER(email));

CREATE TABLE IF NOT EXISTS public.therapist_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  therapist_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (therapist_id, user_id)
);

CREATE INDEX IF NOT EXISTS therapist_assignments_therapist_idx ON public.therapist_assignments (therapist_id);
CREATE INDEX IF NOT EXISTS therapist_assignments_user_idx ON public.therapist_assignments (user_id);

CREATE TABLE IF NOT EXISTS public.samples (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  language TEXT NOT NULL CHECK (language IN ('English', 'Tamil')),
  prompt TEXT,
  image_data TEXT,
  strokes JSONB NOT NULL DEFAULT '[]'::jsonb,
  metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
  ai_analysis JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS samples_user_created ON public.samples (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.exercise_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  sample_id UUID REFERENCES public.samples(id) ON DELETE SET NULL,
  language TEXT NOT NULL CHECK (language IN ('English', 'Tamil')),
  category TEXT NOT NULL,
  stage TEXT NOT NULL DEFAULT 'alphabets',
  difficulty INTEGER NOT NULL DEFAULT 1 CHECK (difficulty BETWEEN 1 AND 5),
  target TEXT NOT NULL,
  source_target TEXT,
  source_language TEXT,
  repetitions INTEGER NOT NULL DEFAULT 5,
  score NUMERIC,
  accuracy NUMERIC,
  passed BOOLEAN NOT NULL DEFAULT FALSE,
  attempt_number INTEGER NOT NULL DEFAULT 1,
  practiced_item JSONB NOT NULL DEFAULT '{}'::jsonb,
  strokes JSONB NOT NULL DEFAULT '[]'::jsonb,
  client_submission_id TEXT,
  metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
  recommendation_reason TEXT,
  completed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sessions_user_created ON public.exercise_sessions (user_id, completed_at DESC);
CREATE INDEX IF NOT EXISTS sessions_sample_id_idx ON public.exercise_sessions (sample_id);
CREATE UNIQUE INDEX IF NOT EXISTS sessions_user_submission ON public.exercise_sessions (user_id, client_submission_id) WHERE client_submission_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS sessions_user_target_completed ON public.exercise_sessions (user_id, target, completed_at DESC);

CREATE OR REPLACE FUNCTION private.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_full_name TEXT;
  v_age INTEGER;
  v_lang TEXT;
  v_hand TEXT;
  v_ability TEXT;
  v_difficulty TEXT;
BEGIN
  v_full_name := NULLIF(BTRIM(COALESCE(NEW.raw_user_meta_data->>'full_name', '')), '');
  IF v_full_name IS NULL THEN
    v_full_name := COALESCE(SPLIT_PART(NEW.email, '@', 1), 'User');
  END IF;

  BEGIN
    v_age := NULLIF(BTRIM(COALESCE(NEW.raw_user_meta_data->>'age', '')), '')::INTEGER;
    IF v_age IS NOT NULL AND (v_age < 1 OR v_age > 120) THEN
      v_age := NULL;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_age := NULL;
  END;

  v_lang := COALESCE(NEW.raw_user_meta_data->>'preferred_language', 'English');
  IF v_lang NOT IN ('English', 'Tamil', 'Both') THEN
    v_lang := 'English';
  END IF;

  v_hand := COALESCE(NEW.raw_user_meta_data->>'dominant_hand', 'Right');
  IF v_hand NOT IN ('Right', 'Left') THEN
    v_hand := 'Right';
  END IF;

  v_ability := NULLIF(BTRIM(COALESCE(NEW.raw_user_meta_data->>'writing_ability', '')), '');
  v_difficulty := NULLIF(BTRIM(COALESCE(NEW.raw_user_meta_data->>'writing_difficulty', '')), '');

  INSERT INTO public.users (
    id, email, full_name, age, preferred_language, dominant_hand,
    writing_ability, writing_difficulty, role, consent_at
  )
  VALUES (
    NEW.id,
    LOWER(NEW.email),
    v_full_name,
    v_age,
    v_lang,
    v_hand,
    v_ability,
    v_difficulty,
    'user',
    now()
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.handle_new_user() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION private.handle_new_user();

CREATE OR REPLACE FUNCTION private.prevent_role_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Changing role is not allowed.';
    END IF;
    IF NEW.email IS DISTINCT FROM OLD.email THEN
      RAISE EXCEPTION 'Changing email directly is not allowed.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.prevent_role_escalation() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.prevent_role_escalation() TO authenticated;

DROP TRIGGER IF EXISTS trg_prevent_role_escalation ON public.users;
CREATE TRIGGER trg_prevent_role_escalation
  BEFORE UPDATE ON public.users
  FOR EACH ROW
  EXECUTE FUNCTION private.prevent_role_escalation();

REVOKE ALL ON public.users FROM anon;
REVOKE ALL ON public.therapist_assignments FROM anon;
REVOKE ALL ON public.samples FROM anon;
REVOKE ALL ON public.exercise_sessions FROM anon;

GRANT SELECT, INSERT, UPDATE ON public.users TO authenticated;
GRANT SELECT ON public.therapist_assignments TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.samples TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.exercise_sessions TO authenticated;

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.therapist_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.samples ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exercise_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY users_select_own_or_assigned
  ON public.users FOR SELECT TO authenticated
  USING (
    (SELECT auth.uid()) = id
    OR EXISTS (
      SELECT 1 FROM public.therapist_assignments ta
      WHERE ta.therapist_id = (SELECT auth.uid()) AND ta.user_id = users.id
    )
  );

CREATE POLICY users_insert_own
  ON public.users FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = id AND role = 'user');

CREATE POLICY users_update_own
  ON public.users FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = id)
  WITH CHECK ((SELECT auth.uid()) = id);

CREATE POLICY therapist_assignments_select_involved
  ON public.therapist_assignments FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = therapist_id OR (SELECT auth.uid()) = user_id);

CREATE POLICY samples_select_own_or_assigned
  ON public.samples FOR SELECT TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    OR EXISTS (
      SELECT 1 FROM public.therapist_assignments ta
      WHERE ta.therapist_id = (SELECT auth.uid()) AND ta.user_id = samples.user_id
    )
  );

CREATE POLICY samples_insert_own
  ON public.samples FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY samples_update_own
  ON public.samples FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY samples_delete_own
  ON public.samples FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

CREATE POLICY sessions_select_own_or_assigned
  ON public.exercise_sessions FOR SELECT TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    OR EXISTS (
      SELECT 1 FROM public.therapist_assignments ta
      WHERE ta.therapist_id = (SELECT auth.uid()) AND ta.user_id = exercise_sessions.user_id
    )
  );

CREATE POLICY sessions_insert_own
  ON public.exercise_sessions FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY sessions_update_own
  ON public.exercise_sessions FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY sessions_delete_own
  ON public.exercise_sessions FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);
