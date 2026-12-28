CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE IF NOT EXISTS users (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL,
 full_name TEXT NOT NULL, age INTEGER CHECK (age BETWEEN 1 AND 120), preferred_language TEXT NOT NULL DEFAULT 'English', dominant_hand TEXT NOT NULL DEFAULT 'Right',
 stroke_date DATE, rehab_start_date DATE NOT NULL DEFAULT CURRENT_DATE, writing_ability TEXT, writing_difficulty TEXT, caregiver_details TEXT,
 role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user','therapist')), consent_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS therapist_assignments (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), therapist_id UUID REFERENCES users(id) ON DELETE CASCADE, user_id UUID REFERENCES users(id) ON DELETE CASCADE, created_at TIMESTAMPTZ DEFAULT now(), UNIQUE(therapist_id,user_id));
CREATE TABLE IF NOT EXISTS samples (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, language TEXT NOT NULL, prompt TEXT, image_data TEXT, strokes JSONB NOT NULL DEFAULT '[]', metrics JSONB NOT NULL DEFAULT '{}', ai_analysis JSONB, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS exercise_sessions (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, sample_id UUID REFERENCES samples(id) ON DELETE SET NULL, language TEXT NOT NULL, category TEXT NOT NULL, difficulty INTEGER NOT NULL DEFAULT 1 CHECK(difficulty BETWEEN 1 AND 5), target TEXT NOT NULL, repetitions INTEGER NOT NULL DEFAULT 5, score NUMERIC, metrics JSONB NOT NULL DEFAULT '{}', recommendation_reason TEXT, completed_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS samples_user_created ON samples(user_id,created_at DESC);
CREATE INDEX IF NOT EXISTS sessions_user_created ON exercise_sessions(user_id,completed_at DESC);

ALTER TABLE exercise_sessions ADD COLUMN IF NOT EXISTS strokes JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE exercise_sessions ADD COLUMN IF NOT EXISTS client_submission_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS sessions_user_submission ON exercise_sessions(user_id,client_submission_id);
ALTER TABLE exercise_sessions ADD COLUMN IF NOT EXISTS source_target TEXT;
ALTER TABLE exercise_sessions ADD COLUMN IF NOT EXISTS source_language TEXT;
ALTER TABLE exercise_sessions ADD COLUMN IF NOT EXISTS stage TEXT NOT NULL DEFAULT 'alphabets';
ALTER TABLE exercise_sessions ADD COLUMN IF NOT EXISTS accuracy NUMERIC;
ALTER TABLE exercise_sessions ADD COLUMN IF NOT EXISTS passed BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE exercise_sessions ADD COLUMN IF NOT EXISTS attempt_number INTEGER NOT NULL DEFAULT 1;
ALTER TABLE exercise_sessions ADD COLUMN IF NOT EXISTS practiced_item JSONB NOT NULL DEFAULT '{}'::jsonb;
CREATE INDEX IF NOT EXISTS sessions_user_target_completed ON exercise_sessions(user_id,target,completed_at DESC);
