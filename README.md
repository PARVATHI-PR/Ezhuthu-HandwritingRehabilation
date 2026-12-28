# Ezhuthu – Adaptive Bilingual Handwriting Practice

> **Every Stroke Matters.**

Ezhuthu is a handwriting practice prototype for English and Tamil. It captures pen, mouse, or touch input, measures movement against supported stroke references, and uses transparent rules to choose the next practice target. Gemini can add cautious, plain-language observations to an assessment when configured.

[🚀 Open the live demo](https://ezhuthu-handwritingrehabilation.onrender.com/)

> **Prototype notice:** Ezhuthu is an educational software prototype, not a medical device or clinically validated rehabilitation program. Its measurements describe captured input and must not be treated as diagnosis or evidence of clinical recovery.

## Why Ezhuthu

Handwriting practice often needs to be repeated and adjusted to the learner. Ezhuthu explores a feedback loop: capture an attempt, measure what the stroke did, identify the weakest supported movement, then recommend a suitable next exercise. The practice library includes a small set of English and Tamil letter references alongside foundational and combined stroke patterns.

The project focuses on practice and observable movement data. It does not claim general handwriting recognition. Accuracy is only calculated when a target has a supported reference geometry.

## How it works

```mermaid
flowchart LR
    A[Choose language and target] --> B[Write on guided canvas]
    B --> C[Capture pointer coordinates, time and available pressure]
    C --> D[Measure movement and compare supported target geometry]
    D --> E[Identify weaker components]
    E --> F[Rule-based next exercise and explanation]
    F --> B
    D --> G[Save attempt and review progress]
    H[Optional Gemini observations] -. assessment request .-> D
```

The adaptive progression starts with an alphabet probe. A passing attempt can move to another letter. Repeated below-threshold alphabet attempts step down to a mapped simple stroke; a passing simple stroke advances to a complex pattern. Complex practice can return to alphabet practice. The decision uses the configured threshold (55% by default), supported component similarities, and recent session history. It is deterministic for the same input and history.

The threshold is a practice progression setting, not a claim that the learner has mastered a character. An attempt can pass while still showing individual components that need practice.

## Technology

| Area | Technology | Role |
|---|---|---|
| User interface | React 18, CSS, Lucide React | Application pages, canvas controls, icons and accessible interaction |
| Development and build | Vite 6 | Local client server and production bundle |
| Charts | Recharts | Progress visualizations |
| API server | Node.js 20+, Express | Authentication, profile, sample, session, history and assistant endpoints |
| Database and account | Supabase Auth and PostgreSQL via `@supabase/supabase-js` | Persistent accounts and per-user records; schema and access policies are in `server/schema.sql` |
| Qualitative assistant | Google Gemini via `@google/genai` | Optional cautious observations and practice explanations, using server-side `GEMINI_API_KEY` |
| Local practice adapter | Browser `localStorage` | A standalone local storage implementation for samples and sessions; see the current integration note below |

Touchpad, mouse, finger and stylus input use the browser Pointer Events API on the existing canvas. Coordinates and timestamps are captured from pointer events. Pressure is recorded when the browser and input device expose it; a mouse generally does not provide meaningful pressure.

## Run locally

### Requirements

- Node.js 20 or later and npm
- A Supabase project for the currently connected app login and API workflow
- A Gemini API key only if you want Gemini-assisted observations or assistant replies

### Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create a local environment file:

   **PowerShell**

   ```powershell
   Copy-Item .env.example .env.local
   ```

   **macOS / Linux**

   ```bash
   cp .env.example .env.local
   ```

3. Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in `.env.local`. Add `GEMINI_API_KEY` for Gemini features. The Gemini key is read by the server; do not put it in a `VITE_` variable.

4. In the Supabase SQL Editor, run [`server/schema.sql`](server/schema.sql).

5. Start the client and API together:

   ```bash
   npm run dev
   ```

6. Open the Vite URL printed in the terminal, usually `http://localhost:5173`.

The default Vite API base is `/api`, proxied to `http://localhost:4000`. `PORT`, `CLIENT_ORIGIN`, `VITE_API_BASE_URL`, and `VITE_API_PROXY_TARGET` can be adjusted in `.env.local` as needed. Environment files are ignored by Git; keep real credentials out of commits.

### Current local-auth and storage status

The current app UI uses Supabase-backed registration/login and authenticated API requests. Although [`src/core/local-rehab-store.js`](src/core/local-rehab-store.js) implements a stable `local-practice-user` and browser-persisted sample/session storage, the current UI and API client do not route into that adapter. Therefore, `npm run dev` does **not** currently bypass authentication, and the adapter’s presence alone does not make the live application usable without Supabase. Its behavior is covered by a standalone script, but it is not an integrated app mode.

## Handwriting measurements

`core/handwriting.js` derives measures from captured pointer trajectories. These are input-level measures, not physical pen measurements:

- **Speed and duration:** path movement per elapsed time, reported in pixels per second because canvas coordinates are CSS pixels.
- **Smoothness:** movement direction changes and related trajectory features.
- **Consistency:** variation in stroke lengths and, when enough attempts exist, repeatability-related measures.
- **Size variation:** variation in captured stroke bounds.
- **Spacing:** distances between separate strokes.
- **Pressure:** mean and variability only when the device provides pressure samples.
- **Accuracy:** unavailable for generic samples; for supported practice targets, `core/stroke-assessment.js` compares normalized stroke paths, endpoints, lengths, component matching and extra/missing strokes against the target geometry.

Reference matching is geometry-based and does not recognize arbitrary writing. The small reference set currently includes English uppercase `A`, `T`, `L`, `V`, `H`, `E`; Tamil `உ`, `ட`, `ப`; four simple line/diagonal strokes; and four complex patterns (corner, cross, zigzag and square). Tamil and English references are movement-level practice definitions, not an exhaustive or officially standardized handwriting font. Bilingual transfer is limited to explicit relationships in `core/stroke-mapping.js`.

## Adaptive practice and progress

`core/adaptive.js` combines the current supported assessment with recent sessions. It finds the lowest-scoring non-good component, maps weaknesses to a simple stroke where possible, counts consecutive below-threshold attempts, and applies stage-specific progression. Each saved session records its target, language, stage, measured accuracy when supported, pass status, attempt number, strokes, and recommendation reason. The UI provides practice history and progress views so attempts can be compared over time.

No score is generated when input is missing or a target lacks supported references. Scores come from captured strokes and reference comparisons; the adapter and assessment code do not substitute random values.

## Gemini’s role

Gemini is optional and does not select adaptive exercises or calculate the geometric accuracy score. The server can send measured metrics, language, prompt, prior context and (when supplied and accepted) a PNG, JPEG or WebP image for structured qualitative observations. Its instructions prohibit diagnosis and medical conclusions. The deterministic adaptive engine remains the source of exercise selection. Without a configured or reachable Gemini service, those AI calls can fail while local geometric measurement logic remains available wherever the app workflow can reach it.

## Architecture

```mermaid
flowchart TB
    UI[React app and practice canvas] --> API[Express API]
    UI --> CORE[Shared handwriting and adaptive modules]
    API --> DB[Supabase Auth and PostgreSQL]
    API --> GEM[Gemini API, optional]
    LOCAL[local-rehab-store.js] -. standalone adapter today .-> CORE
```

### Project layout

```text
.
├── core/
│   ├── adaptive.js             # Rule-based recommendations and progression
│   ├── character-geometry.js   # Reference geometry helpers
│   ├── handwriting.js          # Pointer trajectory measurements
│   ├── progression.js          # Threshold and pass/fail rules
│   ├── stroke-assessment.js    # Supported target path comparison
│   └── stroke-mapping.js       # Targets, components and bilingual relations
├── scripts/
│   ├── test-local-store.mjs    # Local adapter workflow checks
│   └── test-rehab.mjs          # Assessment/progression checks
├── server/
│   ├── auth.js                 # Supabase token verification
│   ├── db.js                   # Supabase client and database access
│   ├── gemini.js               # Optional structured Gemini interaction
│   ├── index.js                # Express routes and static production serving
│   ├── metrics.js              # Server export of shared measurement logic
│   └── schema.sql              # PostgreSQL tables, indexes and policies
├── src/
│   ├── core/
│   │   ├── local-rehab-store.js # Browser localStorage adapter (not UI-wired)
│   │   └── trace-guide.js      # Canvas tracing and animation guides
│   ├── api.js                  # Browser API client and token refresh
│   ├── main.jsx                # Application UI and pages
│   ├── motorAssist.js          # Optional steady touch and scroll assistance
│   ├── practice-canvas.css     # Practice canvas styling
│   └── style.css               # Application styling
├── .env.example
├── render.yaml                 # Render web service configuration
└── vite.config.js
```

## API overview

Authenticated routes use Supabase-issued bearer access tokens. The Express server validates tokens with Supabase Auth and scopes user data to the authenticated user. The therapist routes also require the therapist role and an assignment.

| Method | Route | Purpose |
|---|---|---|
| `GET` | `/api/health` | Service/configuration health |
| `POST` | `/api/auth/register` | Register through Supabase Auth and create a profile |
| `POST` | `/api/auth/login` | Sign in through Supabase Auth |
| `POST` | `/api/auth/refresh` | Refresh an access token |
| `GET` | `/api/me` | Read the current profile |
| `PUT` | `/api/profile` | Update profile fields |
| `GET` | `/api/dashboard` | Dashboard data and current recommendation |
| `GET` | `/api/practice/records` | Practice attempt records |
| `POST` | `/api/samples` | Save a sample and measured features; optional assessment request |
| `POST` | `/api/sessions` | Save a completed guided exercise |
| `GET` | `/api/history` | Read sample history |
| `GET` | `/api/samples/:id` | Read one owned sample |
| `POST` | `/api/assistant` | Ask the Gemini-backed practice assistant |
| `GET` | `/api/therapist/clients` | List assigned clients for therapist accounts |
| `GET` | `/api/therapist/clients/:id` | Read an assigned client’s progress |

## Tests and build

Run the included checks with Node:

```bash
node scripts/test-rehab.mjs
node scripts/test-local-store.mjs
npm run build
```

The rehab script checks the 55% progression threshold, alphabet → simple → complex → alphabet flow, square guidance animation, and bilingual mapping. The local-store script checks that adapter separately, including duplicate-submission prevention and persisted practice records; it does not prove the UI is connected to the adapter.

Verified in this checkout: both Node scripts passed, and `npm run build` completed. Vite reports a bundle-size warning because the generated JavaScript chunk is over 500 kB minified; the build still succeeds.

## Deployment

[`render.yaml`](render.yaml) defines a Render Node web service that installs dependencies, builds the Vite client, starts the Express server, and checks `/api/health`. Configure `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `CLIENT_ORIGIN`, and optionally `GEMINI_API_KEY` in the Render service environment. Never commit secret values.

The hosted demonstration is available at [ezhuthu-handwritingrehabilation.onrender.com](https://ezhuthu-handwritingrehabilation.onrender.com/).

## Known limitations and next steps

- Login and account creation require working Supabase configuration; the local adapter is not integrated into the current app UI.
- The geometric target library is intentionally small. Unsupported targets cannot receive a reference accuracy score.
- Speed is measured in screen pixels per second and changes with canvas/device conditions; pressure depends on hardware/browser support.
- Path similarity is a practice aid, not a handwriting-recognition system or clinical assessment.
- Gemini output is qualitative, optional and not part of deterministic exercise selection.
- For future clinical use, the project would need clinical validation, a privacy/security review, retention and deletion controls, and appropriate oversight.

Potential next steps include wiring the local adapter behind an explicit development-only switch, expanding and validating reference geometry, splitting the large UI bundle, and evaluating recommendations with real supervised practice data.
