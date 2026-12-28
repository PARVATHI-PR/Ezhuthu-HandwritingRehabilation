# Frontend Architecture & Stroke-Friendly UX Guide

This document describes the visual design system, frosted glassmorphism implementation, stroke-accessible motor-assist layer, and component/API structure of the **Stroke & Script** web frontend (`src/`).

---

## 1. Color System

All visual tokens live in `:root` in [`src/style.css`](src/style.css) and adhere strictly to the calm Lavender & Deep Plum palette:

| Token | Hex | Role |
|---|---|---|
| `--primary` | `#A77CB5` | Primary accents, active borders, focus halos, chart fills, primary button gradient start |
| `--deep-plum` | `#76518A` | Primary CTA gradient end, active nav state, canvas ink, chart stroke, emphasized headings |
| `--pale-lavender` | `#F2EAF5` | Tinted glass pills, chips, secondary surfaces, soft badges, undo bar |
| `--bg` | `#FAF8FB` | Page canvas base behind ambient frosted-glass orbs |
| `--white` | `#FFFFFF` | Crisp glass specular highlights, writing canvas paper, pure surfaces |
| `--text-main` | `#30283A` | Primary headings, labels, form text (high-contrast readability) |
| `--text-secondary` | `#706778` | Subtitles, hints, metadata, chart axis labels |
| `--border` | `#E8DFED` | Glass card edges, dividers, input outlines, canvas guide lines |

---

## 2. Frosted Glassmorphism Design

The UI pairs serene readability with layered translucent glass surfaces:

- **Ambient Glass Backdrop (`AmbientBackdrop` + `.ambient-bg`)**: Fixed soft radial gradients and three slow-drifting lavender/plum gradient orbs sit behind the layout so translucent cards visibly refract soft tonal depth without competing with text legibility. Motion automatically stops when `prefers-reduced-motion: reduce` is active.
- **Frosted Containers (`.panel`, `.stat-card`, `.aside-card`, `.auth-form-card`, `.finish-modal`, `.sidebar`, `.topbar`)**:
  - Translucent white surface (`rgba(255, 255, 255, 0.64–0.78)`)
  - Real background blur (`backdrop-filter: blur(20px) saturate(165%)`)
  - Crisp specular rim highlights (`inset 0 1.5px 1px rgba(255, 255, 255, 0.95)`) and soft plum ambient depth shadows (`0 12px 32px rgba(118, 81, 138, 0.08)`)
  - Subtle diagonal glass sheen animation on primary focus cards (`.focus-panel::after`, `.auth-form-card::after`)
- **Pill Navigation & Circular Icon Buttons**: Sticky frosted-pill topbar, floating frosted sidebar (converting into a slide-out frosted drawer on mobile/tablet), and circular glass icon controls.

---

## 3. Stroke-Friendly Motor Accessibility (`src/motorAssist.js`)

Designed specifically for users recovering from stroke who may experience hand tremor, reduced fine-motor precision, or unintentional rapid taps. **Steady mode** is enabled by default and can be toggled anytime from the topbar (`Steady on` / `Steady off`) or customized under **My profile → Steady hand & motor comfort**.

### 3.1 Oversized Targets & Expanded Trigger Zones (Magnetic Forgiveness)
- **Generous physical sizing**: Buttons and controls maintain a minimum height of `46px–54px` (`min-width: 46px` for circular icons) with `12px–16px` spacing to prevent hitting neighboring buttons.
- **CSS invisible hit expansion**: Interactive controls include an expanded `::after` hit area (`inset: -10px`) extending beyond the visible border.
- **Global magnetic proximity sensing (`findNearestInteractive`)**: When a tap lands on non-interactive empty space within `18px` of a visible button, `motorAssist.js` senses the closest control, renders a gentle lavender confirmation ripple (`.motor-assist-ripple` + `.motor-sensed`), and activates it cleanly. Canvas, text inputs, selects, and textareas are excluded so typing and writing are never hijacked.

### 3.2 Jitter-Tolerant Click Completion
- Standard browsers cancel a click if a shaking finger shifts off a button between `pointerdown` and `pointerup`.
- `installMotorAssist` remembers the pressed button on `pointerdown` and still completes the click if `pointerup` lands within a `28px` forgiveness radius (and total movement stays under `30px` so drags/scrolls aren't misread as clicks).

### 3.3 Erratic / Non-Periodic Tremor Tap Rejection
- **Per-control cooldown (`420ms`)**: Once a button activates, involuntary rapid tremor re-taps on the same button are safely ignored—preventing duplicate form submissions, accidental double navigation, or repeated saves.
- **Adjacent-control slip guard (`210ms`)**: Rapid non-periodic jumps between two different buttons within `210ms` are treated as tremor slips and ignored safely.
- **Undo protection for destructive canvas clearing**: Clicking **Clear** or **Try again** on the Assessment or Practice canvas opens a 6.5-second **Undo clear** banner (`.undo-bar`) so a shaky tap never permanently erases handwriting strokes.

### 3.4 Tremor-Smoothed Dragging & Writing Motion (`TremorSmoother`)
- Implements a **velocity-adaptive One-Euro-style low-pass filter** with a micro-tremor dead-zone (`1.8px` in `steady` mode, `0.9px` in `gentle` mode):
  - Suppresses 4–8 Hz hand tremor when moving slowly.
  - Adapts smoothly with minimal lag during intentional fast sweeps.
- **Quadratic Bézier midpoint rendering (`drawSmoothStroke`)**: Eliminates sharp polygonal tremor corners on the canvas.
- **Honest measurement separation**: Smoothed points are used for calm visual ink (`#76518A`), while raw pointer trajectories are preserved and sent to the backend so server-side steadiness metrics remain accurate. Users can cycle ink smoothing (`steady` → `gentle` → `off`) directly on the writing toolbar or in Settings.

### 3.5 Tremor-Damped Smooth Scrolling
- **Wheel jitter & reversal filtering**: `onWheel` ignores micro-jitter noise (`< 3px`), suppresses rapid back-and-forth tremor reversals (`< 140ms`), clamps sudden wheel spikes, and animates vertical scroll via a critically-damped `requestAnimationFrame` easing loop.
- **Floating Smooth-Scroll Step Controls (`ScrollAssistDock`)**: Two large circular frosted buttons (bottom-right) let users scroll smoothly up or down by ~62% of the viewport height with a single tap—ideal when wheel or trackpad scrolling is difficult.

---

## 4. File & Module Structure

| File | Responsibility |
|---|---|
| [`index.html`](index.html) | App entry shell and `#FAF8FB` theme-color metadata |
| [`src/main.jsx`](src/main.jsx) | React application root, views (`Auth`, `Dashboard`, `CanvasPanel`, `Results`, `Exercise`, `Progress`, `HistoryPage`, `Assistant`, `SettingsPage`, `Therapist`), ambient backdrop, and scroll dock |
| [`src/motorAssist.js`](src/motorAssist.js) | Stroke motor-accessibility engine (`installMotorAssist`, `TremorSmoother`, `drawSmoothStroke`, `smoothScrollBy`, persisted `motorPrefs`) |
| [`src/api.js`](src/api.js) | Centralized backend API client (`VITE_API_BASE_URL`, Bearer auth, automatic `/api/auth/refresh` renewal, `auth:expired` handling, named `backendApi` helpers) |
| [`src/style.css`](src/style.css) | Lavender & Deep Plum design tokens, frosted glassmorphism system, expanded hit zones, responsive mobile drawer, and reduced-motion support |
| [`vite.config.js`](vite.config.js) | Vite dev server and `/api` proxy (`VITE_API_PROXY_TARGET`, default `http://localhost:4000`) |

---

## 5. Development & Build

```bash
# Run frontend + Express API together
npm run dev

# Build production bundle
npm run build
```

Configure optional frontend environment variables in `.env`:
- `VITE_API_BASE_URL` (default: `/api`)
- `VITE_API_PROXY_TARGET` (default: `http://localhost:4000`)
