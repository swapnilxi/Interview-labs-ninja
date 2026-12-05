# Career Studio — Modular Improvement Plan (Chunked Tasks)

> Each task below is **small, self-contained, and independently shippable** so smaller modules/agents can work on them without stepping on each other.

---

## Architecture Overview (Quick Reference)
- **Routes**: `/career` (`CareerStudioTabs.tsx`), `/career/view/[viewId]` (`ViewEditor.tsx`), `/p/[slug]` (`PublicPortfolioClient.tsx`), `/r/[slug]` (`PublicResumeClient.tsx`)
- **Verticals**: `profile/`, `resume/`, `portfolio/`, `templates-designer/`, `job-finder/`, `tracker/`, `job-match/`, `cover-letter/`, `views/`
- **Dual Backends**: `backend/modules/career_studio/` (FastAPI + `career_studio.sqlite3`) and `frontend/fe-apis/career/` (Next.js FE-API mirror)

---

## Track 1: 3D Three.js Portfolio & Templates

### `CS-01` — True 3D Three.js Spatial World (`Modern3DView` + `ThreeDScene`)
- **Status**: Implemented (`ThreeDScene.tsx` + `Modern3DView.tsx`)
- **Files**:
  - `frontend/src/modules/career-studio/portfolio/templates/modern3d/ThreeDScene.tsx`
  - `frontend/src/modules/career-studio/portfolio/templates/modern3d/Modern3DView.tsx`
- **Scope**: Persistent full-viewport WebGL world with scroll-linked `CatmullRomCurve3` camera flight through 6 3D stations (Hero, About, 3D Skills Constellation, 3D Projects Gallery with raycasting + modal, 3D Experience Spline, Contact Portal), `OrbitControls` toggle, `prefers-reduced-motion` + WebGL fallback, and `ViewEditor` scroll-container support.

### `CS-02` — Dark 3D Preview Thumbnails for `modern3d` & `visionary`
- **Status**: Implemented (`templatePreview.ts` + `shared/types.ts`)
- **Files**:
  - `frontend/src/modules/career-studio/templates-designer/templatePreview.ts`
  - `frontend/src/modules/career-studio/shared/types.ts`
- **Scope**: Stop aliasing `modern3d` and `visionary` to `minimal` in `templatePreview.ts`; render dark cosmic 3D wireframe/polyhedron HTML+SVG preview thumbnails and update `PORTFOLIO_STYLE_TEMPLATES` descriptions.
- **Done when**: Template picker cards for `Modern3D` and `Visionary` visually reflect dark 3D scenes instead of white `Minimal` cards.

### `CS-03` — `VisionaryView` Persistent 3D Scroll Stage
- **Status**: Implemented (`VisionaryView.tsx`)
- **Files**:
  - `frontend/src/modules/career-studio/portfolio/templates/visionary/VisionaryView.tsx`
- **Scope**: Make `VisionaryView`'s Three.js `OctahedronGeometry` + particle field sticky across the entire page and drive subtle Z-depth/rotation from scroll progress (supporting both `window` and `ViewEditor`'s scroll container).
- **Done when**: Scrolling `VisionaryView` keeps the 3D artifact alive behind all sections without breaking `ViewEditor`.

### `CS-04` — 3D Scene Theme Knobs in `PortfolioTheme` & `ViewEditor`
- **Status**: Implemented (`shared/types.ts` + `ThreeDScene.tsx` + `Modern3DView.tsx` + `ViewEditor.tsx`)
- **Files**:
  - `frontend/src/modules/career-studio/shared/types.ts`
  - `frontend/src/modules/career-studio/views/ViewEditor.tsx`
  - `frontend/src/modules/career-studio/portfolio/templates/modern3d/ThreeDScene.tsx`
- **Scope**: Add optional `sceneStyle?: 'nebula' | 'cybergrid' | 'studio'` to `PortfolioTheme` and expose a selector in `ViewEditor` Controls when `template === 'modern3d'`.
- **Done when**: Users can switch 3D environment styles live in `ViewEditor` and save them to `theme`.

---

## Track 2: Portfolio Data Model & Publishing

### `CS-05` — Project Media & Links (`image_url`, `live_url`, `repo_url`)
- **Status**: Implemented (Frontend: `sectionEditors.tsx`, `shared.tsx`, `textures.ts`, `stations.ts`, `Modern3DView.tsx`)
- **Files**:
  - `frontend/src/modules/career-studio/shared/types.ts`
  - `frontend/src/modules/career-studio/resume/sectionEditors.tsx`
  - `frontend/src/modules/career-studio/portfolio/widgetEditors.tsx`
  - `frontend/src/modules/career-studio/portfolio/templates/modern3d/ThreeDScene.tsx`
  - `frontend/src/modules/career-studio/portfolio/templates/shared.tsx`
- **Scope**: Add optional `image_url`, `live_url`, `repo_url` to project items; render real project cover textures in `ThreeDScene` (with gradient fallback) and action links in the 3D modal and 2D templates.
- **Done when**: Projects with URLs/images render them in both 3D and 2D portfolios.

### `CS-06` — Testimonials Widget Wiring
- **Files**:
  - `backend/modules/career_studio/portfolio/router.py`
  - `frontend/fe-apis/career/handlers.ts`
  - `frontend/src/modules/career-studio/portfolio/templates/shared.tsx`
- **Scope**: Wire approved visitor recommendations (`testimonials_db`) into the `testimonials` portfolio widget so they render automatically on `/p/[slug]` and in `Modern3DView`.
- **Done when**: Approving a testimonial displays it in the published portfolio.

### `CS-07` — Static PDF vs Live 3D Print Clarity
- **Status**: Implemented (`PublicPortfolioClient.tsx`)
- **Files**:
  - `frontend/src/modules/career-studio/public/PublicPortfolioClient.tsx`
- **Scope**: Clarify on `/p/[slug]` that PDF export uses the print-safe layout (`modern`) for WebGL templates (`modern3d`, `visionary`) and offer a browser Print option.
- **Done when**: Users understand why downloaded PDFs are 2D print layouts.

---

## Track 3: Job-to-Application Funnel

### `CS-08` — One-Click Handoff (`Job Finder → Tracker → Tailor → Cover Letter`)
- **Files**:
  - `frontend/src/modules/career-studio/job-finder/JobFinderPanel.tsx`
  - `frontend/src/modules/career-studio/views/CareerStudioTabs.tsx`
  - `frontend/src/modules/career-studio/cover-letter/CoverLetterPanel.tsx`
- **Scope**: From any discovered job card in `JobFinderPanel`, add quick actions to **Save to Tracker**, **Tailor Resume**, or **Draft Cover Letter** with job title, company, URL, and JD prefilled.
- **Done when**: Clicking an action switches tabs/opens the editor with job context pre-populated.

### `CS-09` — Tracker CSV Export & Follow-Up Dates
- **Files**:
  - `frontend/src/modules/career-studio/tracker/TrackerPanel.tsx`
- **Scope**: Add a one-click CSV export for tracked jobs/contacts and optional follow-up date badges on cards/rows.
- **Done when**: Users can export their pipeline to CSV from `TrackerPanel`.

---

## Track 4: Code Health, Reliability & Backend Parity

### `CS-10` — Decompose `CareerStudioTabs.tsx`
- **Files**:
  - `frontend/src/modules/career-studio/views/CareerStudioTabs.tsx`
  - `frontend/src/modules/career-studio/views/tabs/` (new small per-tab components)
- **Scope**: Split the ~1,010-line `CareerStudioTabs.tsx` into focused per-tab view modules (`ProfilesTab`, `ResumesTab`, `PortfoliosTab`, `TemplatesTab`, etc.) while keeping URL `?tab=` routing intact.
- **Done when**: `CareerStudioTabs.tsx` is a thin shell (< 250 lines) and all tabs behave identically.

### `CS-11` — AI Request Cancellation & Draft Preservation
- **Files**:
  - `frontend/src/modules/career-studio/resume/AnalyzerPanel.tsx`
  - `frontend/src/modules/career-studio/job-match/JobMatchPanel.tsx`
  - `frontend/src/modules/career-studio/cover-letter/CoverLetterPanel.tsx`
  - `frontend/src/modules/career-studio/views/ViewTailorPanel.tsx`
- **Scope**: Add `AbortController` support + consistent `ErrorBanner` retry buttons, and keep last analysis/tailor results in state across tab switches.
- **Done when**: In-flight AI calls cancel cleanly on unmount/reset and errors offer one-click retry.

### `CS-12` — Dual-Backend Parity Check (`career_studio` ↔ `fe-apis/career`)
- **Files**:
  - `backend/modules/career_studio/shared/schema.py`
  - `frontend/fe-apis/career/db.ts`
  - `frontend/fe-apis/career/handlers.ts`
- **Scope**: Mirror any schema/endpoint additions from `CS-04`–`CS-09` across both Python FastAPI and Next.js `fe-apis/career/`.
- **Done when**: Both backend modes (`fastapi` and `nextjs-api`) pass identical payload/response checks.
