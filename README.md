# Stroke & Script

A bilingual handwriting practice companion for English and Tamil. The app records pointer trajectories, calculates writing measures on the server, and uses Gemini for cautious visual observations and practice explanations. Its adaptive exercise choice is based on each user’s recent measured samples and sessions.

## Stack

- React 18, Vite, Tailwind CSS, Recharts
- Node.js, Express, PostgreSQL
- Gemini API (`GEMINI_API_KEY` is only read by the server; default model: `gemini-3.5-flash-lite`)
- Signed JWT sessions and bcrypt password hashes

## Run locally

Requirements: Node.js 20+, PostgreSQL 14+, and a Gemini API key for AI assessment and assistant replies.

1. Create a PostgreSQL database, for example `handwriting_rehab`.
2. Copy `.env.example` to `.env`; set `DATABASE_URL`, a long random `JWT_SECRET`, and `GEMINI_API_KEY`.
3. Apply the schema: `psql "$env:DATABASE_URL" -f server/schema.sql` (PowerShell), or `psql "$DATABASE_URL" -f server/schema.sql` (bash).
4. Install packages with `npm install`.
5. Start the client and API with `npm run dev` and open `http://localhost:5173`.
6. For production, run `npm run build`, then set `CLIENT_ORIGIN` to the deployed frontend origin and run `npm start` for the API. Serve `dist/` from a static host or add a reverse proxy.

### Local rehabilitation mode

`npm run dev` enables a development-only practice mode by default. It opens the dashboard with the stable `local-practice-user` profile and stores captured samples and exercise sessions in browser `localStorage`. PostgreSQL and JWT authentication remain available outside this mode. Set `VITE_LOCAL_DEV_MODE=false` to use the regular login and API flow while running Vite. The bypass is compiled out of production because it also requires Vite's development flag.

The local mode does not call Gemini. Handwriting measurements and deterministic adaptive recommendations work without the database or Gemini service. Current reference-backed component assessment is intentionally limited to English uppercase A and T, Tamil உ, and isolated diagonal, horizontal, and downward-vertical movements. Cross-language transfer is enabled only for the documented horizontal relationship from A or T to உ, and downward-vertical relationship from T to உ. Other characters and movement families remain unsupported until their stroke order and reference geometry are validated.

Supported component accuracy is a measured path-similarity score, not handwriting recognition. Repeatability is shown only after three attempts of the same target. Speed uses captured pointer timestamps; pressure is available only from a pressure-sensitive pen. The default progression threshold is 55%; set `VITE_PROGRESS_THRESHOLD` to a value from 50 through 70 to configure it. Passing the threshold permits progression but does not clear individual weak components.

The API health endpoint (`GET /api/health`) reports whether database and Gemini configuration are present. If Gemini is missing or unavailable, assessment/assistant calls return a clear retryable error; the system does not substitute fabricated AI results. Local practice sessions and measured samples can still be saved when Gemini is unavailable by using the sample action rather than requesting an AI assessment.

## Main workflows

- Register with consent, sign in, set preferred language and writing hand.
- Complete an assessment from a mouse, finger or stylus, or upload a PNG/JPEG/WebP sample.
- Assessment metrics are calculated from pointer points, including path speed, direction changes, stroke-length consistency, stroke-size variation, inter-stroke spacing, and stylus pressure when available. Accuracy stays unavailable without a verified reference-template matcher.
- Gemini receives the uploaded image and measured metrics for structured, cautious qualitative observations. It is instructed not to diagnose or claim neurological recovery.
- Start the recommended exercise, write on the guided canvas, and finish to store the session. Recommendations use the latest sample metrics and recent sessions, with conservative multi-session adaptation.
- Review writing measures and practice history separately by language. The dashboard does not label these measures as clinical progress.

## API

All authenticated endpoints use `Authorization: Bearer <token>`. Gemini assessment and assistant calls are limited to 20 per account per hour in this prototype.

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Configuration status |
| POST | `/api/auth/register` | Create account (consent required) |
| POST | `/api/auth/login` | Sign in |
| GET | `/api/me` | Read current profile |
| PUT | `/api/profile` | Update profile |
| GET | `/api/dashboard` | Per-user samples, sessions and current exercise |
| POST | `/api/samples` | Save sample and calculated metrics; `assessment: true` requests Gemini analysis |
| POST | `/api/sessions` | Save completed practice |
| GET | `/api/history` | Current user's sample history |
| GET | `/api/samples/:id` | Read one of the current user's samples |
| POST | `/api/assistant` | Gemini practice assistant question |
| GET | `/api/therapist/clients` | List assigned clients (therapist role only) |
| GET | `/api/therapist/clients/:id` | Read assigned client's samples/sessions |

## Data and access

`server/schema.sql` creates users, therapist assignments, handwriting samples (including stroke JSON and optional image data), and exercise sessions. Every user-facing sample/session query is scoped by the verified token subject. Therapist endpoints require a therapist role and an explicit `therapist_assignments` row. For a local demo, an administrator must create a therapist user and assignment directly in PostgreSQL; there is no public self-promotion or assignment endpoint.

Sample images and stroke data contain sensitive personal information. This prototype stores uploaded image data in PostgreSQL for straightforward local setup. Before real clinical deployment, use private object storage with encryption, retention controls, audit logging, CSRF/rate-limit protections, a formal consent and deletion flow, and a security/privacy review. No patient data should be entered into a real deployment until those controls are completed.

## Limitations

This is a working software prototype, not a validated medical device or a clinical rehabilitation program. Pointer geometry is a simple measure, not handwriting recognition; a Gemini visual response can be uncertain and must be reviewed by a human when used in care. The current reference glyph list uses verified Unicode text rendered through system/Tamil fonts and is intentionally a small starter exercise library. The automatic exercise algorithm is transparent rule-based personalization; Gemini adds context but does not replace the measured adaptation logic. No diagnosis or claim about brain recovery is made.
