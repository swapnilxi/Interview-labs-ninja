# Lab-Ninja (CV-Aware Interview Coach)

## UI rules for agents and contributors

Apply these rules to mobile and desktop. Start with [the shared UI system](frontend/src/styles/ui-system.css), [motion primitives](frontend/docs/motion-system.md) and [mobile materials](frontend/docs/mobile-glass.md). Reuse the existing components before creating local styles.

- Give each screen one clear page title, a primary action and a predictable reading order. Use real headings. Keep secondary actions quieter and supporting copy close to the control it explains.
- Use four interface type roles. `.ui-meta` is 13px for labels and metadata, `.ui-body` is 16px for text and forms, `.ui-section` is 20px for headings, and `.ui-title` is 28px on phones or 32px from 768px. Use weight and spacing for emphasis. Use the rem tokens so browser zoom works. Leave authored documents, code, media and editor previews at their own scale. Mark a custom rendering boundary with `data-ui-custom` for typography.
- Align layout to 8px increments. Use `--ui-1/2/3/4/6` (8/16/24/32/48px) and `.ui-page`, `.ui-stack`, `.ui-grid`, `.ui-panel` and `.ui-cluster`. Allow 4px for tight icon gaps and 1px borders. Check computed values because the repo overrides several Tailwind spacing utilities.
- Use a subtle, single-hue ambient wash on the canvas or lab/project hero, opaque reading surfaces, and glass only on navigation, sheets or floating tools. Use `.ui-glass` for translucent chrome and `.ui-glass-raised` for a solid elevated tool layer. Keep the interface on one shared type/spacing system; do not introduce a second token scale. Avoid nested blur and animated lighting. Respect solid surfaces, forced colors, reduced transparency and reduced motion. The existing device preference now controls both screen sizes.
- Preserve visible keyboard focus, safe areas, scroll and 44px touch targets. Check light and dark modes, long labels, keyboard opening, sheet dismissal and horizontal overflow at 320, 390, 430, 768 and 1280px. Run `npm run test:motion` and the frontend build. Report any untested layouts. For labs, verify that breadcrumbs sit above (never over) the page title and that the header collapses using its available width, including the sidebar. Test CV curriculum backfill on a partially seeded database, and generation/save/reload in General, AgriVision and WorldForge separately.

Lab-Ninja is a monorepo containing a FastAPI backend and a Next.js frontend for an
agent-powered interview coach for software and computer vision engineers. It:

- Uses a system prompt tailored for daily interview training.
- Generates 10 questions per day (5 Core Interview, 5 Computer Vision).
- Is CV / Job Description aware (inputs provided by the host UI).
- Persists all questions in SQLite for review and filtering.
- Supports a UI with two main tabs:
  - **Curate Questions**: choose topics and start a new daily session.
  - **Previous Questions**: review past questions with filters.

## Monorepo Layout

- Backend (FastAPI API server)
  - `backend/main.py`: FastAPI app exposing health, sessions, questions, and export endpoints.
  - `lab_ninja/db.py`: SQLite schema and helpers for sessions and
    questions, optimized for the Previous Questions tab filters.
  - `lab_ninja/export_md.py`: Markdown export utilities used when
    the user chooses to export a day's questions.
  - `lab_ninja/rubrics.md`: answer-evaluation rubrics by question
    sub-type.
- Frontend (Next.js + TypeScript + Tailwind)
  - `frontend/`: Next.js app (App Router, TypeScript, Tailwind) that can
    talk to the FastAPI backend.

## Framecraft video studio

Open **Video Generator** in the Lab Ninja sidebar or visit `/video-generator` after signing in.
The studio creates storyboards from topics, scripts, prompts, or reference clips.
It also imports storyboards and exports narrated videos and project ZIPs.

The sample preview and silent export work without a provider key. For Sarvam
Bulbul audio and narration, set `SARVAM_API_KEY` in `frontend/.env.local` and
restart Next.js. Select **Sarvam** in the studio and leave its key field blank
to use the server key. On Vercel, set `SARVAM_API_KEY` and `ALLOW_SERVER_KEYS=1`
for the deployment environment. Users can also enter their own provider key in
Framecraft Settings.

In **Library**, choose **Connect folder** in desktop Chrome or Edge and select
the same output directory you use in your IDE. Library shows videos in that
directory and its immediate project folders. Exports save a playable video in
the connected folder and still download the project ZIP. Use **Refresh** after
adding, renaming, or removing files in the IDE. Deleting from Library deletes
the selected file from disk. Connect the folder again after reopening the studio.

Open **Brand Factory** inside Video Generator to create a brand, define its
identity and audience, attach reference documents, and upload brand media up to
3 MiB per file. Select the brand in Studio or mark it as the default for
automatic selection. Generated storyboards appear in that brand's Video History.

Brand profiles and media are private to the signed-in Lab Ninja account. Hosted
deployments use Lab Ninja's Neon `DATABASE_URL`. Local runs without that
connection store brand workspaces under `backend/data/framecraft/`.
Research, Asset Finder, Creative Styles, and the footage editor are available
through the standalone Framecraft server. See the
[Framecraft README](frontend/src/modules/framecraft/README.md) for its local setup.

## Backend Core Components

- `agent_config.lab_ninja.json`: configuration and system prompt
  for the Lab-Ninja agent, including output schema and topic
  selection rules.

You can integrate this package into any agent runtime or UI stack
(web, desktop, or CLI). The UI is responsible for:

- Collecting CV text or uploaded files.
- Collecting job descriptions (pasted or uploaded).
- Letting the user select or edit topics in the Curate Questions tab.
- Calling the agent with those inputs and then saving questions via
  `backend/data/lab_ninja.sqlite3`.
- Using `lab_ninja.export_md.render_markdown_for_day` to
  generate Markdown when the user opts to export.

## Running Locally

### Quick Start (Start Both Frontend and Backend)

You can run both services concurrently using the startup script in the workspace root:

```bash
# 1. Make the script executable (one-time)
chmod +x startup.sh

# 2. Run both services
./startup.sh
```

To stop both services, simply press `Ctrl+C`.

### Backend (FastAPI)

- Requires [`uv`](https://docs.astral.sh/uv/) installed locally.
- From `backend/`, dependencies are managed via `pyproject.toml` / `uv.lock`; `uv run` installs
  them automatically into a local `.venv` on first use.
- Initialize the SQLite DB (one-time convenience):
  - `cd backend && uv run python main.py`
- Run the API server (for local dev):
  - `cd backend && uv run uvicorn main:app --reload --port 8082`

The API will be available at `http://localhost:8082` with an OpenAPI UI
at `http://localhost:8082/docs`.

### Frontend (Next.js)

- From the `frontend/` directory:
  - `npm install` (first time only, if needed)
  - `npm run dev`

By default the app runs at `http://localhost:4028`.

You can then wire the frontend to call the FastAPI endpoints under
`http://localhost:8082` for sessions, questions, and exports.

## Authentication & Multi-User Data (login-only since 2026-11-16)

**Status: implemented and browser-tested (2026-08-02). Read this before continuing the work.**

**Since 2026-11-16 the app is login-only:** every page and every API endpoint on both backends
needs a logged-in user. Still public: `/login` (log in and sign up; a FastAPI signup starts as
`pending` until an admin approves it), the health checks (`/`, `/health`, `/api/health`), the
published Career Studio pages `/p/*` and `/r/*` with their `/career/public/*` endpoints (incl. the
visitor testimonial form), and static files (`/_next`, `/icons`, `/downloads` with the APK
metadata). Pages: `AuthGate` (`frontend/src/modules/auth/AuthGate.tsx`, mounted once in
`app/layout.tsx`, allowlist `PUBLIC_PATH_PREFIXES`) renders a neutral skeleton until the login
state is known and sends a guest to `/login?next=<page>`; `/login` (`modules/auth/AuthModule.tsx`,
form in `components/auth/LoginForm.tsx`) sends them back after logging in. The guest-mode notes
below describe the code as it still exists, but no guest reaches it any more.

### The model
- **Guests (until 2026-11-16; the code is still there but unreachable)** got full manual CRUD on the Todo app (tasks, quick-tasks,
  projects) with data stored **only in the browser** (IndexedDB) — nothing touches the
  backend. AI-powered features (dive deeper, brain dump, copilot, auto-prioritize, etc.)
  require login.
- **Logging in** unlocks: server-side persistence (SQLite, scoped per-user), all AI
  features across the whole app, and the interview-prep modules (Daily Session, DSA/CV/
  System Design Labs, Question Bank, Question Review, Progress Dashboard), which are
  fully login-gated since they're AI-driven and track per-user history.
- On first login/signup, whatever the guest built up locally is migrated into the new
  account automatically (`POST /todo/import`, id-remapped, one-shot).

### Admin portal & roles (added 2026-08-05)
- `users` now has a `role` column (`'user'` default / `'admin'`), added via the standard
  `PRAGMA table_info` + `ALTER TABLE` migration in `modules/auth/schema.py`.
- **Bootstrapping admins:** set `LABNINJA_ADMIN_EMAILS` (comma-separated) in the backend
  environment. On every startup, `promote_admins_from_env()` (called from `main.py`'s
  lifespan) promotes those emails to `admin` — idempotent, and only affects accounts that
  already exist. After the first admin exists, admins can promote/demote others from the
  portal UI, so the env var is really just the initial seed.
- **Backend:** `modules/auth/admin_router.py` (prefix `/admin`, every route behind the new
  `get_current_admin` dependency → 403 for non-admins, 401 for guests) exposes
  `GET /admin/stats`, `GET /admin/users?search=`, `PATCH /admin/users/{id}/role`,
  `POST /admin/users/{id}/reset-password`, `DELETE /admin/users/{id}`. User-scoped tables
  are discovered dynamically (any table with a `user_id` column), so resource counts and
  the delete-cascade pick up new modules automatically — there are no FK cascades on those
  tables, so `delete_user()` clears them manually. Two guardrails: you can't delete your own
  account via the API, and you can't demote/delete the last remaining admin.
- **Frontend:** `/admin` page → `modules/admin/AdminModule.tsx` (overview dashboard: stat
  cards, resource-usage breakdown, searchable users table with promote/demote, reset
  password, delete + confirmation modals) gated by `modules/admin/RequireAdmin.tsx`.
  `AuthContext` now exposes `isAdmin`; the Header/Sidebar show an **Admin** link only to
  admins. Service layer: `lib/services/adminService.ts` (all via `apiFetch`).
- Career Studio data lives in a **separate** `career_studio.sqlite3`, so it is intentionally
  **not** counted or cascaded by the admin portal (which only touches `lab_ninja.sqlite3`) —
  a known follow-up if cross-DB admin is ever needed.

### Account approval and password recovery

- New accounts start as **Pending**. An admin or superadmin can review them under **Admin → Pending signups**. Role changes keep the current approval status. After approval, users can select **Check if approved** to enter the app. To suspend an existing account, select **Revoke access** in the users table.
- **Forgot password?** on the sign-in page sends a single-use recovery link that expires within 30 minutes. Resetting the password signs out existing sessions and preserves the account's approval status.
- Set `LABNINJA_RESEND_API_KEY`, `LABNINJA_PASSWORD_RESET_FROM` (an address on your verified Resend domain), `LABNINJA_PUBLIC_URL` (the frontend origin, such as `https://labs.example.com`), and `LABNINJA_JWT_SECRET` in the environment of the active API server. Both API modes use these settings. For local testing the frontend origin can be `http://localhost:4028`.

### Backend
- New `backend/modules/auth/` package: JWT (PyJWT) + bcrypt (`passlib[bcrypt]`, pinned
  to `bcrypt<4.1` — newer bcrypt breaks passlib's backend detection). Set
  `LABNINJA_JWT_SECRET` in the environment for production/stable sessions; without it,
  a per-process ephemeral secret is used (fine for dev, invalidates tokens on restart).
- Every table that stores user data got a nullable `user_id` column (migrations already
  applied to the live DB) and every `/todo/*`, `/pareto/*`, `/dsa/*`, `/cv/*`,
  `/system-design/*`, `/daily-session*` endpoint now requires
  `Depends(get_current_user_id)` and scopes its queries accordingly. `linkedin_post_generator`
  was left out of scope at first; since 2026-11-16 it needs a login like `/config/*` and
  `/api/pdf/*`, but its data (and the PDF documents) are still global, not per user.
- CORS origin defaults to `http://localhost:4028` (this repo's actual frontend dev port —
  **not** Next.js's generic 3000 default; don't "fix" this back to 3000). Override via
  `LABNINJA_CORS_ORIGINS` (comma-separated) in production.
- **Centralized Data Directory (`backend/data/`)**:
  All backend databases, file uploads, and persistence files are strictly centralized inside **`backend/data/`**:
  - `backend/data/lab_ninja.sqlite3`: Main app, Todo, DSA/CV/System Design labs & Swipe PDF database.
  - `backend/data/career_studio.sqlite3`: Career Studio module database.
  - `backend/data/uploads/`: Task & Goal file attachments.
  - `backend/data/pdf_uploads/`: Cloud PDF reader uploaded documents.
  - All database path resolvers (`get_db_path()` and `get_career_db_path()`) automatically resolve to `backend/data/`.
  
  **Git Tracking & Main DB Strategy**:
  - In `.gitignore`, the general rule `*.sqlite3` ignores temporary/local database files, but the primary application databases are explicitly tracked using the negation prefix `!` (`!backend/data/lab_ninja.sqlite3`, `!backend/data/career_studio.sqlite3`).
  - This ensures the production SQLite databases are committed to GitHub and bundled with deployments on Vercel.
  - On the frontend (`frontend/`), client-side data is managed strictly locally (IndexedDB / localStorage), while server-side data operations route to the centralized backend SQLite databases.
  - **Vercel Runtime Seeding**: Since Vercel serverless function filesystems are read-only (except `/tmp`), the FastAPI backend (`api/index.py`) seeds the bundled SQLite database to `/tmp/` on cold start so both reads and writes run smoothly during runtime.
- For any manual testing, **never** run scripts against the real DB directly. Set
  `LABNINJA_TEST_DB_PATH=/path/to/a/copy.sqlite3` (an override `get_db_path()` already
  supports) and copy `backend/data/lab_ninja.sqlite3` first. This is how all of the
  migration/auth testing for this feature was verified without any risk to real data.

### Frontend
- `frontend/src/lib/auth/tokenStore.ts` (JWT in localStorage) + `frontend/src/lib/http/apiClient.ts`
  (shared authed fetch wrapper) + `frontend/src/contexts/AuthContext.tsx` (real signup/login/logout,
  replacing the old dummy-user stub).
- `frontend/src/lib/services/local/` — hand-rolled IndexedDB layer + adapters
  (`localTodoAdapter`, `localProjectAdapter`, `localQuickTaskAdapter`) implementing the
  manual-CRUD subset of `todoService`/`projectService`/`quickTaskService`. Each service
  now dispatches to local vs. remote based on `isLoggedIn()`; AI methods always go
  remote (401s for guests, which `apiClient.parseApiError` turns into a friendly
  "Log in to use this feature" message).
- `frontend/src/lib/services/migration.ts` — exports the guest's IndexedDB data and
  calls `/todo/import` on first login/signup.
- `frontend/src/modules/auth/AuthModule.tsx` + `app/login/page.tsx` — login/signup UI.
  `frontend/src/modules/auth/RequireAuth.tsx` — wraps the 7 gated interview-prep pages
  with a "log in to use this feature" screen for guests (since 2026-11-16 a fallback that
  never shows: `AuthGate` in the root layout handles every page).
- Removed unused `@supabase/supabase-js` / `@supabase/ssr` (were installed but never
  wired up — dead code from an earlier direction).
- **2026-08-02 follow-up fix:** when auth was added to the CV/DSA/System-Design lab and
  Daily Session routers, several frontend call sites had bare `fetch()` with no auth
  header and started 401ing (`GenerateQuestionsPanel.tsx`, each lab module's
  subtopic/topic/section CRUD, `paretoService.ts`, `questionsService.ts`,
  `sessionService.ts`, `DailySessionModule.tsx`'s direct fetches) — all now routed
  through `apiFetch`. `ParetoSidebar` (visible on the guest-accessible Todo page) now
  skips its top-20 fetch entirely for guests instead of firing a call that always
  401s, showing a login prompt in its place. One endpoint, `GET /settings/ollama-models`,
  was moved off the authenticated `daily_session` router onto a new unauthenticated
  `public_router` in the same file — it's a pure local-Ollama-server proxy with no user
  data involved, used from the guest-accessible Config page, so it shouldn't have
  required login in the first place. (2026-11-16: it is back behind auth, like the
  whole app; `public_router` is empty.) **If you add a new frontend call to any endpoint
  under `/todo`, `/pareto`, `/dsa`, `/cv`, `/system-design`, or the `daily_session`
  router, use `apiFetch` from `frontend/src/lib/http/apiClient.ts` — plain `fetch()` to
  these will 401.**

### Settings: model choice, added models and endpoints
- `GET/PUT /auth/profile` (`backend/modules/auth/router.py` ↔ `frontend/fe-apis/account/index.ts`) syncs the
  Settings page's model choice for logged-in users, plus `custom_models`: the models a user added to a
  provider's list and their own OpenAI-compatible endpoints (`user_profile.custom_models`, a JSON array;
  `NULL` = never saved, so a guest's list isn't wiped on first login). Same limits, same 422s and
  byte-identical stored JSON in both twins; `backend/tests/profile_custom_models_test.py` covers it.
- **No keys in the database.** An endpoint's key lives in the browser (`endpointKeys` in
  `settingsService.ts`); unknown fields such as `key` are dropped on save.
- Routing stays in the browser (`aiRequestFields`): an added model whose name its provider recognises
  (`gemini-*`, `claude-*`, `gpt-*`, a `/` id for OpenRouter…) is sent as-is; any other is stored as
  `<provider>::<model>` and sent as the generic `custom` request to that provider's OpenAI-compatible URL
  with the browser's key; an endpoint is `endpoint::<id>`. No backend AI-layer change was needed.

### Known follow-ups (not done — pick up here)
- `linkedin_post_generator` module is **not** scoped to `user_id` (global/shared). Since
  2026-11-16 its page and endpoints need a login, but every user still sees the same data.
- `ai-lms` is a full module now and login-required like everything else (2026-11-16).
- No formal automated test suite was added for the auth flow — verification so far is a
  one-off Playwright smoke script (guest CRUD → signup → migration → gated-module check,
  12/12 passing) plus manual backend `TestClient` checks. Consider turning either into a
  committed test suite.
- Mobile Sidebar auth affordance is functional but not polished; Header's `AuthStatus`
  on narrow screens is cramped.
- Guest stats (streak/completion count) are computed from local task timestamps as a
  best-effort approximation, not a dedicated increment-on-completion counter like the
  server side has — fine for the common case, but edits-after-completion can skew it.

## AI LMS Module (`/ai-lms`)

AI-generated learning content. Backend: `backend/modules/ai_lms/` (FastAPI, mirrored for
`nextjs-api` mode in `frontend/fe-apis/lms/`). Frontend: `frontend/src/modules/ai-lms/`.

### Content hierarchy

```
Class
 ├─ Subject   (lms_subjects.kind = 'subject')
 │    └─ Lesson                      # flat, ordered list of generated lessons
 └─ Project   (lms_subjects.kind = 'project')
      └─ Module / Step                # top-level entries of the project outline
           └─ Sub-step / Sub-module   # optional; created by "Break Down" or added by the user
                                      # (each one generates exactly one Lesson)
```

- A **Project** is an `lms_subjects` row with `kind='project'`. Its outline is JSON in
  `lms_subjects.project_plan`: `[{title, focus, context, lesson_id, sublessons: [...]}]`.
  The outline is only two levels deep (module -> sublesson). Every module/sub-step that has
  been generated points at an ordinary `lms_lessons` row via `lesson_id`, so the lesson
  viewer, navigation and downloads work the same as for Subjects.
- A module that has sub-steps is generated sub-step by sub-step, not as one lesson.
- `context` on a step is user-supplied notes/findings/documents (typed or uploaded); it is
  folded into that step's generation prompt (first 12k chars).
- The project **README / context** (`project_context`) is the source the AI plans the outline
  from. It can be AI-summarised (`context_summary`) and RAG-indexed (`backend/modules/common/rag/`).

### Project page UX

- Default view ("modules"): outline list + a **Quick add & generate** box. Paste/upload a
  finding; "Recommend placement" asks the AI where it fits (judged on module titles + focus),
  and clicking a position inserts the step there and generates its lesson.
- "+" gaps between rows add a module or sub-step by hand; rows drag-and-drop to reorder
  (modules among modules, sub-steps within their module).
- **Edit Project** switches the page to an in-page edit view (name, description, README /
  context + summary + search index) -- not a popup. The README editor only appears there.

### Project endpoints (`/api/lms/projects/{id}/...`)

`plan`, `modules/{i}/generate`, `modules/{i}/breakdown`, `modules/{i}/sublessons/{j}/generate`,
`steps` (insert), `reorder` (move), `suggest-placement` (AI recommendation). Any change to
these must be made in both `router.py` and `fe-apis/lms/index.ts`.

### Project question topics ("Add question or topic")

Inside a Project a learner types a question ("What type of algorithm relies on a similarity measure to make
predictions?") or a topic ("K-nearest neighbors") and gets a practical lesson tied to that project.

- **Flow:** *Add question or topic* (`?ask=1` on the project page) → **Continue** asks the AI for a short editable
  title and a section (an existing section only when it clearly fits, otherwise **User Questions Topics**, created
  when the first topic that needs it is saved) → the learner can edit the type, title, guiding question (topics)
  and section → **Generate lesson**. If the suggestion fails, the preview is filled in by hand; if generation fails,
  everything typed stays (draft in localStorage, `lms.questionTopicDraft.<project>`).
- **Where it lives:** a sub-step of one of the project's outline modules in `lms_subjects.project_plan`, with
  `kind: "question"`, `input_type`, `original_input` (verbatim), `version`, plus a normal `lms_lessons` row
  (`source_type = 'project-question'`). So the outline, navigation, lesson URLs and every viewer mode (Easy Read,
  Swipe, Breakdown, …) work unchanged. Every outline entry now has an `id` (stored, or derived from parent + title
  until the next save, `ensure_ids`); sections are addressed by that id.
- **Lesson:** the model returns JSON with the six required parts (direct answer + concept, real-world use, connection
  to this project with an honest fit/illustrative flag, step-by-step code with expected output and checks, KPI +
  baseline + measurement, STAR answer whose result is labelled *projected* unless the project data says it was
  achieved). It is validated (`normalize_lesson`, one retry with the reason) and rendered by a template; every model
  string is HTML-escaped and the page carries no script, event handler or link of its own. The page never names its
  section (topics can move without regenerating).
- **Organize:** *Rename or move* (title + section of the same project), *Regenerate* (AI, same lesson id),
  delete. Moving appends to the destination, keeps the topic id, lesson id/slug/URL and HTML, never calls the AI.
  Regenerating the module outline and *Break down* keep question topics (and their lessons).
- **Endpoints** (both twins, same texts and codes): `POST .../question-topics/preview`, `POST .../question-topics`
  (`operation_id` required), `GET .../question-topics/operations/{id}`, `PATCH|DELETE .../question-topics/{topic}`.
  Access = the existing project rule: `ai_lms:edit` (editor+) or owning the project's class; reads need a login.
  A section id from another project is a 422.
- **No duplicates:** one `operation_id` per request, reused by every retry (timeouts, the FastAPI → Next.js
  fallback, a refresh mid-generation). `lms_topic_operations` records it (`generating`/`done`/`failed`); the commit
  re-checks it inside `BEGIN IMMEDIATE`, so the second of two simultaneous runs returns the first one's topic. The
  same id with a different request is a 409; a running one is a 409 with `operation`, which the UI polls.
- **Stale edits:** PATCH sends `base_version`; an edit made on an old screen gets a 409 with the current topic instead
  of undoing a newer move or rename made on another device.
- **Sync:** generation is self-synced (`runSyncedWrite` ↔ `synced_write`): the claim and the commit are short synced
  writes and the AI call holds no lock; rename/move/delete are ordinary synced writes. See "Data sync across devices".
- **Code:** `backend/modules/ai_lms/question_topics.py` (pure) + `question_topics_api.py` ↔
  `frontend/fe-apis/lms/questionTopics.ts` + `questionTopicHandlers.ts`; UI `AddQuestionTopicPanel.tsx` and the
  question rows in `ProjectDetailModule.tsx`.
- **Checks:** `cd backend && python3 tests/lms_question_topics_test.py` (twin diff of prompts, validation, renderer,
  ids; 38 cases) and `backend/tests/lms_question_topics_e2e.sh` (FastAPI + two Next.js servers + a mock AI + a folder
  standing in for Neon; the LCB GrowthAI acceptance scenario, retries, access, offline, convergence; 70 checks).

### Video links (labs and AI LMS)

- **Rules in one place.** `frontend/src/lib/video/videoLinks.ts` (browser + `fe-apis`) and its Python mirror
  `backend/modules/common/video_links.py` accept and refuse the same strings with the same texts: `http(s)` with a
  host, no whitespace or `user:pass@`, at most 500 characters, 20 videos per item (422), a repeat is a 409. Only the
  url and an optional title are stored; provider, playlist/video, start time and embed address are derived in the browser.
- **AI LMS (shared, editors write, everyone reads).** Class and subject (a project is a subject): table `lms_videos`,
  `GET/POST /api/lms/videos`, `PATCH/DELETE /api/lms/videos/{id}`, `POST /api/lms/videos/reorder`. Project module or
  sub-step: the `videos` list inside its outline entry, `PUT /api/lms/projects/{id}/modules/{i}/videos` and
  `.../sublessons/{j}/videos` (answers with the project). Deleting a class or subject removes its rows. Python
  `ai_lms/videos.py` <-> `fe-apis/lms/videos.ts`; no allowlist entry, so the editor gate applies.
- **Labs (personal).** Table `lab_page_videos`, `GET/POST /lab-sections/videos`, `DELETE /lab-sections/videos/{id}`
  (own rows only; another user's id is a 404), any lab key, topic or subtopic page. Python `lab_sections/videos.py` <->
  `fe-apis/labSections/videos.ts`. Shown by `LabPageVideos` in `TopicLab`. Every link is a card: the owner (or an admin, on
  a shared one) sets its preview image, shape and `icon` (a `LINK_ICONS` slug, `''` = automatic); only "Everyone" is
  admin-only. With no image the card shows its mark (`modules/labs/common/linkIcons.tsx`): the picked icon, else the
  site's own `/favicon.ico`, else an icon guessed from the url. The AI "References & Resources" section draws its links
  with the same cards (`ResourceCards.tsx`).
- **Code snippets** (DSA Approaches / Practical Implementation): table `lab_section_snippets`, `/lab-sections/snippets`
  (GET/POST, PATCH/DELETE `/{id}`), user_id 0 = shared by an admin. Python `lab_sections/snippets.py` <->
  `fe-apis/labSections/snippets.ts` (DDL in `videosSchema.ts`); UI `dsa-lab/SnippetPanel.tsx`.
- **Embeds.** YouTube videos, playlists (`playlist?list=`, `watch?v=&list=`), shorts/live/embed, `m.` and `music.`
  hosts, `t=`/`start=`; Vimeo (with unlisted hash); Loom; direct `.mp4/.webm/.mov/.m4v`. Anything else is a plain link.
  YouTube uses `www.youtube.com/embed`, not `youtube-nocookie.com` (which never sends the viewer's login, so private
  videos could not play for their owner). The iframe is created only after Play, and every YouTube card has an
  "Open on YouTube" link. Private videos play in the page only for their owner: set shared ones to Unlisted.
- **UI.** `components/ui/VideoLinks.tsx` (presentational) with wrappers `ai-lms/components/{LmsVideos,ModuleVideos}.tsx`
  and `labs/common/LabPageVideos.tsx`. Checks: `backend/tests/videos_test.py`.

### Import from labs, sharing and the class page

- **Import from labs** (class page, instructors): `components/ImportLabModuleButton.tsx` + `utils/importLabModule.ts`. A *lab
  module* is one topic of a topic lab; it becomes a Subject, its own page plus each subtopic page become Lessons
  (`utils/labLessonHtml.ts`, themed like AI lessons, saved quiz questions become an interactive quiz). Content per section: the
  user's saved lab text, else the lab's template (topic page only), else AI-written on request (saved in the lab too). It only
  calls existing lab and LMS endpoints, so it needs no twin. A lab is importable by adding one line to
  `modules/labs/common/labModules.ts`. The user's lab video links are copied onto the subject. Re-import = delete the subject first.
- **Share** (`components/ShareClassButton.tsx`): copies `/ai-lms/classes/<slug>` (or `/landing`). Classes are shared content: any signed-in
  user can open the link; a guest goes to `/login?next=`, and the login screen says what it is opening (`describeReturnTarget`).
- **Class page layout:** the toolbar button look lives in `components/toolbarStyles.ts`. Mind the pixel spacing keys (`px-6` is 6px).

### Class folders (editable HTML)

Every class is mirrored to a folder you can edit in the IDE:

```
frontend/src/modules/ai-lms/classes/<class>/
  landingpage.html                         landing page (yours; see lms:auto below)
  class.json                               generated manifest: titles, order, ids, file hashes
  <subject>/lessons/<lesson>.html
  <project>/modules/<module>.html          a module's own lesson
  <project>/modules/<module>/<step>.html   sub-step lessons
  <project>/lessons/<lesson>.html          project lessons the outline doesn't list
  lessons/<lesson>.html                    lessons with no subject
```

- **The DB stays the store of record.** HTML lives in `lms_lessons.generated_html` and
  `lms_classes.landing_html`. The files are a second copy, kept in sync both ways by
  `backend/modules/ai_lms/class_folders.py` and its nextjs-api twin
  `frontend/fe-apis/lms/classFolders.ts`.
  - The two must write byte-identical files, so change both.
- **Edit a lesson or landing file in the IDE.** The edit is imported into the DB the next
  time the app reads it:
  - opening the lesson or landing page;
  - opening the class;
  - any LMS write;
  - a server start.

  In dev, the open page refreshes about 2 s after you save.
  - The DB version it replaced goes to `lms_html_backups`, which keeps the last 5 per lesson.
  - App writes (generate, revise, embed visual, in-app edit) rewrite the file.
- **Who wins:** each row stores the hash both sides last agreed on (`file_hash`, `landing_hash`).
  - Only the file changed: it is imported.
  - Only the DB changed: the file is rewritten.
  - Both changed: the file wins, and the DB version is backed up.

  The in-app editors send `base_hash`. If the file changed meanwhile they get a 409, with an
  "Overwrite" option.
- **landingpage.html** starts from `backend/modules/ai_lms/templates/landingpage.html`, and you
  can edit anything in it.
  - Only the regions between `<!-- lms:auto:NAME -->` and `<!-- /lms:auto:NAME -->` are
    re-rendered: name, description, stats, subjects, projects, lessons.
  - They re-render only when the class data they show changes. Delete a marker pair to freeze
    that region.
  - Links are relative file paths, so the page works when the folder is hosted on its own. In
    the app they open the matching routes.
- **Not synced:**
  - New `.html` files you create don't become lessons.
  - A lesson file deleted in the IDE is re-created from the DB; delete lessons in the app.
  - Files that aren't valid UTF-8 are skipped until fixed.
- **Export site** (class page and landing page) downloads `<class>.zip`. The zip contains the
  folder as a static site with an `index.html`, plus deploy files from
  `backend/modules/ai_lms/templates/deploy/`:
  - Vercel: `npx vercel deploy --prod`.
  - Google Cloud Run: `gcloud run deploy <name> --source .`, which builds an nginx
    `Dockerfile` serving on `$PORT`.

  The zip's README has the details.
- **CLI:** `uv run python -m modules.ai_lms.class_folders` (from `backend/`) forces a full sync.
  - `--prefer-db` lets the DB win every disagreement. Use it after copying newer `lms_*` tables
    onto an older checkout of the folders.
- **When it's off:**
  - No folder is touched when the DB is redirected (`LABNINJA_TEST_DB_PATH` or
    `LABNINJA_DB_DIR`) unless `LMS_CLASSES_DIR` names one.
  - Nothing is written on Vercel, whose filesystem is read-only.
  - On the Vercel deployment, `/api` is served by the Python function, which runs DB-only. After
    editing files, open the app (or run the CLI) before committing the DB.

### Workbooks (AI Interactive Workbooks)

A third band on every class page, beside Subjects & Projects: a book, chapter, PDF, Word file or pasted text turned into
chapters of exercises a learner fills in. **Phases 1-3 (2026-11-19) are in:** tables, access rules, create page,
workbook page, management, AI generation, the interactive chapters with quizzes, private autosaved progress and resets,
and voice (read aloud, "Explain this to me", English/Hindi dictation). XP/gamification, the companion and personalization
come next (plan: memory `ai-workbooks-decisions`). Validated end to end with a real model (DeepSeek) on a real 13,600-word
book PDF: 16 chapters, ~10-30 s each.

- **Tables:** `lms_workbooks` (the shared template: details, `source_text`, `instructions`, `content_json`, `visibility`
  `private|class`, `status` `draft|published|archived`, `template_version`) and `lms_workbook_progress` (one row per
  workbook and learner: `state_json`, `summary_json`, `version`; only ever read with `user_id = <caller>`). Deleting a class
  or a workbook deletes everyone's progress in it.
- **Who sees what** (`workbooks.py` <-> `fe-apis/lms/workbooks.ts`, same texts and codes; change both):
  - private: its owner only. Any signed-in user can create one, in any class.
  - class: everyone who opens the class once published; editors (`ai_lms:edit`, role or per-user grant) also see drafts and
    archived copies and can edit them. Only an editor can share a workbook with the class or publish/archive a shared one.
  - not visible = 404, never 403. Learners never receive `source_text` or `instructions`. Nobody, admins included, can read
    another person's answers.
- **Endpoints:** `GET|POST /api/lms/classes/{c}/workbooks`, `GET|PATCH|DELETE /api/lms/workbooks/{id}`. They are in the
  non-editor allowlist (`_NON_EDIT_WRITES` / `NON_EDIT_WRITES`) because the module checks every rule itself, and in
  `_NO_SYNC_POST` (not class-folder files). Next.js handlers: `fe-apis/lms/workbookHandlers.ts` (Neon read/sync wrapped).
- **Pages:** `/ai-lms/classes/<c>/workbooks/new` (create), `/ai-lms/classes/<c>/workbooks/<id>` (the workbook);
  `/ai-lms/classes/<c>/workbooks` redirects to the class page's `#workbooks` band. `workbooks` is a reserved subject slug.
  Code: `frontend/src/modules/ai-lms/workbooks/`; styles `src/styles/workbook.css` (`.wb-accent`, the one LMS area with its
  own accent, see VISUAL-GUIDELINES.md).
- **Generation, in pages** (`workbook_gen.py` <-> `fe-apis/lms/workbookGen.ts`: prompts byte-identical, normalizers give the
  same JSON; change both). The source is split into numbered parts (whole paragraphs, 1,200-4,000 characters, ~24 parts).
  `POST /api/lms/workbooks/{id}/generate/outline` plans the chapters (each a run of consecutive parts; the full text, or for a
  long book the opening of each part, up to 48,000 characters) and stores them all `pending`, moving `template_version` on.
  `POST .../generate/sections/{sid}` writes one chapter from its own parts only (up to 24,000 characters) and marks it
  `ready`. The browser (`ChaptersPanel.tsx`) walks the pending chapters one call at a time, so it can stop and resume and no
  answer is cut off. The AI's JSON is never stored as is: only the known block types (`reading`, `key_points`, `reflection`,
  `short_answer`, `checklist`, `planner`, `habit_tracker`, `scale`, `action`, `quiz` with `mcq`, `true_false`, `fill_blank`,
  `matching`, `scenario`) survive, every text is clipped, ids are stable (`s1-b3`, `s1-b9-q2`, `s1-b4-i1`). The content
  shape is documented at the top of `workbook_gen.py`.
- **Generation rules:** only someone who can edit the workbook may generate it (a learner may generate their own private
  one, with their own Config keys). A chapter written for an older outline is refused (409, the template version). A
  published workbook is locked: no re-plan or rewrite until it is moved back to draft. Publishing (or marking a private one
  ready) needs every chapter written (409 `Write every chapter before publishing.`). Authors get a read-only preview with the
  answers marked (`ChapterPreview.tsx`); learners never do.
- **Neon:** in nextjs-api mode the AI call runs outside `withNeonSync`; only the save is a synced write (replayed without a
  second AI call). The two route files set `maxDuration = 300`; the provider timeout is 240 s on both sides.
- **FastAPI note:** these endpoints are plain `def` (the AI call blocks, so they run in the threadpool). `router.py` needs
  Python 3.12+ to import (an existing f-string), so on a 3.9/3.10 machine only `workbooks.py` / `workbook_gen.py` are run
  directly (the test below does that).
- **Working through it:** `?chapter=<id>` on the workbook page opens one written chapter (`ChapterView.tsx`,
  `InteractiveBlock.tsx`, `QuizBlock.tsx`): readings and actions are marked done, reflections/answers/planners are typed,
  checklists ticked, trackers ticked per day, scales rated; quiz questions are checked one by one (wrong = try again or
  show the answer, with the explanation; typed answers ignore case and surrounding punctuation; matching choices are a
  stable shuffle) and the score counts first-try answers, with "Retake the quiz". What counts as done is
  `progress.ts` (`isBlockDone`), the only place it is decided.
- **Private progress** (`GET|PUT|DELETE /api/lms/workbooks/{id}/progress`, both twins): one JSON document per workbook
  and learner, always read and written with `user_id = <caller>`. The browser owns its shape (`answers`, `quiz`,
  `section`, `done`); the server only counts `done` entries that are real written blocks (floor percent) and caps the
  document at 400,000 characters (413). A save quotes the version it loaded: a stale one is a 409, and the page then says
  "Changed elsewhere" with Reload instead of overwriting. `useWorkbookProgress` saves 0.8 s after the last change, one
  save at a time, and on tab hide; remembering the last chapter opened is a quiet change that never saves on its own
  (otherwise opening a chapter in a second tab would make the first one stale).
- **Resets:** a learner resets their own progress (overview, confirm). Instructors of a class workbook get a learner
  list (`GET .../learners`: name, percent, done/total, started/last opened, never the document) and can reset one
  learner (`DELETE .../learners/{userId}/progress`, confirm); everyone else's progress is untouched. Both are 403 for
  non-instructors and only exist for `class` workbooks.
- **Voice** (`frontend/src/modules/ai-lms/workbooks/voice/`):
  - *Read aloud* (`useReadAloud`): the browser's own speech engine, one paragraph at a time, so the paragraph being read
    is highlighted; play/pause/resume/stop, speed 0.75-1.5x (remembered per device), a `hi-IN` voice for Devanagari
    text; one reader at a time; nothing leaves the device. On readings, key points and "Try this" blocks.
  - *Explain this to me* (`POST /api/lms/workbooks/{id}/explain`, both twins, prompt `build_explain_prompt` <->
    `buildExplainPrompt`, byte-identical): anyone who can see the workbook; `block_id` + optional `question` (max 500);
    a quiz block gives its questions, never its answers; nothing is saved. The answer can be read aloud.
  - *Dictation* (`DictateButton`, on reflections and short answers): English or हिन्दी, then a review box; only "Add to
    my answer" puts it in. Uses the shared `useVoiceInput` (now `{ lang }`) and `/api/voice/stt?language=en|hi` (both
    twins pass `language` to Deepgram nova-2; anything else = the old default). Hindi needs `language=hi`: without it
    Deepgram returns nothing for Hindi speech. No recording is kept; the mic is asked for only on press.
- **Upload:** reuses `POST /api/lms/upload-source`. Its Next.js twin's PDF branch used to save `[object Object]` per page
  (it joined page objects); it now joins the page texts, answers a broken PDF with 422 `Failed to read PDF: ...` and an
  empty one with Python's `No text content could be extracted from the file.` Its Next.js twin now reads `.docx` (`fe-apis/lms/docxText.ts`, node:zlib,
  no dependency); before, it returned the zip bytes as text. `.doc` is refused in the browser (save as .docx).
- **Check:** `cd backend && python3 tests/lms_workbooks_test.py` runs one scenario through both twins on DB copies (rules,
  generation with canned AI answers, prompts and normalizers, two-learner progress isolation and resets + a step-by-step
  diff; no FastAPI needed; Node 22.18+).

### Class membership, updates and practice reminders

- **Who is "in" a class:** `lms_class_members(class_id, user_id, status, joined_at)`. `enrolled` = the learner pressed
  **Join class**; `interested` = they turned on the class's practice reminders without joining. Both get the class's updates.
- **Updates (announcements):** an instructor, admin or superadmin (the `ai_lms:edit` gate) uses **Send update** on the class
  page to reach one class's people (`scope: 'class'`) or everyone in any class (`scope: 'ai-lms'`). Stored once in
  `lms_notifications`, fanned out at send time to `lms_notification_recipients` (its integer id is the browser's cursor).
  The sender is never a recipient; only approved accounts are. Limits: title 120, message 1000, link an in-app path
  (`/...`, not `//`), 30 sends per sender per hour (429).
- **Endpoints** (`/api/lms`, same paths, shapes, texts and codes in `backend/modules/ai_lms/updates.py` + `router.py` and
  `frontend/fe-apis/lms/updates.ts` + `index.ts`; change both): `GET|PUT|DELETE classes/{c}/membership` (a learner's own row,
  in the non-editor write allowlist), `POST classes/{c}/notifications` (editor+, NOT allowlisted), `GET classes/{c}/notifications`
  (sent list, editor+, checked in the handler), `GET notifications?after=&limit=` (the caller's own updates).
  Deleting a class removes its members and its own updates; a module-wide update sent from it stays.
- **Delivery:** `useLmsNotificationSync` (mounted by `NotificationHost`) polls the inbox every minute while the tab is visible
  and feeds the notification centre (source `ai-lms`, "Classes" filter). The Next.js layer also pushes to Web Push and FCM
  subscriptions at send time (`pushUpdate`); **the FastAPI backend never pushes** (`push` is always zero there).
- **Practice reminders:** per class, up to three times a day (daily, weekdays or chosen days). Each is an ordinary Scheduler
  reminder whose `source_text` is `lms-class:<slug>` (all marker logic in `src/lib/schedules/classReminders.ts`); its notification
  opens the class (`scheduleTargetHref`). They run on the device: in an open tab on the web, as native alarms in the Android app.
  **There is no server cron, so a closed browser tab fires nothing.** The Scheduler editor hides the marker.
- Checks: `backend/tests/lms_updates_test.py` (TestClient; not run on a machine without FastAPI) and the Python module
  runs without FastAPI against a DB copy.

## YouTube Exercise Generator (CV / DSA / System Design Labs)

Each of the three practice labs (CV, DSA, System Design) shares one "Generate Practice
Material" panel per topic, which has two modes:

- **Generate Questions** — the original mode; 5 AI-generated interview questions from
  the topic (+ optional context), saved to the shared Question Bank.
- **From YouTube Video** — paste a video URL and it fetches the transcript, combines it
  with any optional context notes, and asks the configured AI provider to produce a new
  **subtopic** (name + brief), a markdown mini-lab (theory recap + a few hands-on
  exercises), and 5 quiz questions. After reviewing the preview, "Add to Topic" persists
  the subtopic onto the current topic (so it appears in the sidebar and can be
  practiced like any other subtopic — same on-demand sections, same generator) and
  saves the questions to the Question Bank tagged under the new subtopic's name.

The video's transcript is always fetched via the unofficial `youtube-transcript-api`
library (no key required). An optional YouTube Data API key (set in Config) only adds
the video's title/description as extra prompt context — it cannot be used to fetch
transcripts for videos you don't own, since that's an API restriction, not a choice
made here. If auto-fetch fails (no captions available), the panel falls back to a
manual transcript-paste box.

**nextjs-api mode (the Vercel site and the Android app):** both routes have a twin,
`frontend/fe-apis/dailySession/labGenerate.ts` (+ `youtube.ts`), served by `src/app/api/lab/[...path]` (rewrite
`/lab/:path+`). Prompts, the lab -> domain map and error texts are byte-identical to `daily_session.py` (checked by running
the Python prompt builders and diffing them with what the twin sent to a mock provider). One deliberate difference: the
twin does not download captions (that library scrapes YouTube's internal API, and YouTube refuses most cloud IPs anyway), so
a video without a pasted transcript always gets the 422 that opens the paste box; the Data API title/description still work.

### Backend layout

| File | Responsibility |
|---|---|
| `backend/modules/common/youtube_client.py` | Video ID extraction, transcript fetch, optional Data API metadata fetch. |
| `backend/modules/daily_session/daily_session.py` | `POST /lab/generate-questions` (existing) and `POST /lab/generate-from-youtube` (new) — builds the prompt and calls the configured AI provider. |
| `backend/modules/{cv_lab,dsa_lab,system_design_lab}/router.py` | Each lab's `*SubtopicIn` model accepts optional `content`/`sourceUrl` so a generated subtopic's lab content and video link persist alongside its name/brief in the existing `subtopics_json` blob (no schema migration needed). |

### Frontend layout

| File | Responsibility |
|---|---|
| `frontend/src/modules/labs/common/GenerateQuestionsPanel.tsx` | Shared panel (used by all 3 labs) — tab UI, YouTube URL/context/manual-transcript inputs, preview, and the "Add to Topic & Save Questions" confirm action. |
| `frontend/src/modules/labs/common/MarkdownLite.tsx` | Minimal line-based markdown renderer used both for the generation preview and for displaying a saved subtopic's video-based lab content afterward. |
| `frontend/src/modules/labs/common/TopicLab.tsx` (CV, System Design and the topic labs) and `labs/dsa-lab/DSALabModule.tsx` | Each wires `onAddSubtopic` to persist the generated subtopic to its own topics endpoint and renders `content`/`sourceUrl` on the subtopic's detail view. |
| `frontend/src/modules/config/ConfigModule.tsx` | Optional "YouTube Data API Key" field, with instructions for obtaining one. |

## Labs Project (`/labs-project`)

A **project** is a named body of background (`context`: objectives, requirements, constraints, decisions) that the
three practice labs (CV, DSA, System Design) generate *for*. Pick a project in a lab and its sections and quiz are written
for that project; save the responses you like back into the project and they become **saved sections** that later
generations (in any lab) can build on. Everything is per user and login-required, like the lab sections themselves.

- **Data** (`lab_projects`, `lab_project_sections`; `backend/modules/lab_projects/schema.py`): a project has
  `name/description/context/status('active'|'archived')`; a section has `title/content/source_lab_id/source_lab_name/source_generation_id`
  (`'lab|topic|subtopic|section@generated-at'` of the lab page it was saved from). A saved section is a **copy**:
  regenerating or editing the lab page, or editing the project context, never changes it.
- **Delete policy**: deleting a project deletes its context and every section saved to it (the UI says how many and
  suggests Archive, which keeps everything but hides the project from the labs and refuses new sections, 409). Lab pages that
  were generated for the project keep their text.
- **API** (`/lab-projects`, `backend/modules/lab_projects/router.py`, twin `frontend/fe-apis/labProjects/`, route
  `src/app/api/lab-projects/[[...path]]`, rewrite in `next.config.mjs`): `GET/POST /`, `GET/PATCH/DELETE /{id}`,
  `GET/POST /{id}/sections` (`?q=` searches title + content, `?lab=` filters), `GET/PATCH/DELETE /{id}/sections/{sid}`. Someone
  else's project or section is a **404**, never a 403. Every query is scoped by `user_id`, and every section query also by its project.
- **Generation**: `POST /lab-sections/generate` and `/lab-sections/quiz/generate` take an optional `project_id`. The server loads the
  project (never trusts text from the request): 404 if it isn't the user's, 409 if archived. `lab_projects/knowledge.py` builds the
  prompt parts: the project block, the saved knowledge, and rules that make the answer *apply the lab's content to the project*
  (examples from the project's domain, a closing "Applying this to <project>" list, no invented requirements, explicit assumptions,
  and how to resolve conflicts: project context first, then the newer section, contradictions are mentioned, not hidden).
  With no `project_id` every prompt is byte-for-byte what it was before.
- **Retrieval** (`knowledge.py`): the core context is always sent; saved sections are *retrieved*: BM25 over the project's sections
  (title weighted x3, plural folding), matched against the page, section and the learner's words; a relevance cut-off, at most 4
  sections / 6,000 characters, long sections excerpted around the matching passages, exact duplicates collapsed, and the section
  copied from the very page being regenerated left out. Ties go to the newer section. No embeddings are used, so nothing extra is
  sent to a provider and results are deterministic.
- **Isolation**: `lab_section_content.project_id` and `lab_quiz_questions.project_id` record which project text was written for. An
  *update* of a stored body written for another project (or for none, when the request has a project) is turned into a fresh write, and a
  quiz only shows the model earlier questions from no project or the same project. Deleting a project leaves its id on those rows
  on purpose (ids are never reused), so that text is never picked up by anything else.
- **Prompts are twinned.** `lab_projects/knowledge.py` ↔ `fe-apis/labProjects/knowledge.ts` (with `text.ts` for Python's `len`/`strip`
  semantics) and `lab_sections/{router,quiz}.py` ↔ `fe-apis/labSections/{handlers,quiz}.ts` must stay byte-identical: change both and diff the
  prompts both backends send to a mock provider.
- **Frontend**: `src/modules/labs/project/` (page `/labs-project`: Projects list, Project Context, Project Sections, section detail;
  screens live in the URL: `?project=&tab=context|sections&section=&status=`; **New project is its own page, `/labs-project/new`**
  (`ProjectForm.tsx`), and the old `/labs-project?new=1` redirects there from the server page), `src/modules/labs/common/project/` (shared store +
  `useLabProjects`, `ProjectSelector` in each lab's header, `SectionProjectBar` under each generated section with **Save to Project**,
  `SaveToProjectDialog`), `src/lib/services/labProjectsService.ts`. The selection is shared by all labs and kept in localStorage per user.
  `useLabSections`/`useLabQuiz` read it at click time (`resolveSelectedProject`); with a project selected even the labs' template
  sections go through the AI.
- **Context from a document**: on `/labs-project/new` the Context field has **Add from a document** (PDF, DOCX, TXT or Markdown, 20 MB).
  The text is read **in the browser** (`src/lib/documents/`: `documentText.ts` is the dispatcher, `docx.ts` a dependency-free .docx reader over
  `DecompressionStream`, PDFs reuse `extractPdfTextBestEffort` from the Swipe PDF Reader), so it works the same in FastAPI and Next.js mode and
  nothing is uploaded until Create. The text is *added after* what is already in the box (nothing typed is lost), cut at a paragraph break to
  the 12,000-character context limit with a visible warning, and a blank name is filled from the file name. Scanned PDFs (no text layer), `.doc`
  and password-protected files give a readable error. This is the browser-side counterpart of Daily Session's resume upload
  (`POST /sessions/upload-resume`, FastAPI-only); only the New project form uses it so far (the project's Context editor does not).
- **Example projects**: `src/modules/labs/project/projectTemplates.json` (+ `projectTemplates.ts`) holds three enterprise-scale examples (a
  multi-tenant SaaS platform, a payments and fraud platform, an enterprise RAG assistant), each with a worked-out context (goal, scale,
  requirements, decisions made, hard problems, what to ask of each lab). `/labs-project/new?example=<id>` fills the form from one and nothing
  is created until Create is pressed; the empty projects list links to them. The numbers are illustrative. A user can also be given them
  directly: insert the same three rows into `lab_projects` for that `user_id` (name, description and context come from the JSON).
- **Tests**: `cd backend && uv run python tests/lab_projects_test.py` (copy of the DB, fake model call): CRUD, isolation between users and projects,
  persistence, deletion, retrieval, project context in the prompts, the no-project prompt, update/regenerate behaviour, quiz scoping.
- **Not covered yet**: the "Generate Questions" / YouTube panel (feeds the global Question Bank, no `fe-apis` twin), the other
  modules (LinkedIn, Career, LMS), the static quizzes in the CV and System Design labs (there is nothing AI-written to adapt), and guests (the labs
  need a login anyway).

## DSA Week Plan, Organizer and Auto Organizer (`/dsa-lab?view=myplan`)

The DSA lab's **By week** view lays questions out week by week, in blocks of four weeks. A learner can keep several named
**plans** (Plan 1, Plan 2 ... the same questions can sit in different weeks in each), open the **Week organizer** to drag
questions between weeks and a question queue, and let an **AI auto organizer** draft a plan from their answers. Everything is
per user and login-required (the lab itself needs a login). A week holds at most **7** questions; a plan has 1-24 weeks.

- **Screens (URL per screen):** `?view=myplan` opens My Plan (existing `?view=week` links still work); `?view=myplan&organize=1` is the organizer (a full-screen layer with its
  own Back). The plan menu, the wizard and the dialogs are not screens, so they have no URL.
- **Week view** (`src/modules/labs/dsa-lab/WeekPlanView.tsx`): weeks in blocks of four with a progress line each, a "Jump to week"
  select, the plan menu, Auto organize and Organize buttons, and on every question the original per-question week `<select>` (full
  weeks are disabled, "Not in a week" takes it out).
- **Organizer** (`src/modules/labs/dsa-lab/organizer/`): question queue on the left (search, pattern, difficulty, hide done, sort
  including a recommended order), weeks on the right. Drag with @dnd-kit (pointer, touch via the grip, keyboard with Space and
  arrows); a drop into a full week is refused with a message, a drop on a card inside a full week swaps the two. Each week has a menu
  (rename focus, fill with suggestions, clear, move earlier/later, insert after, remove), an editable focus label, a capacity bar and
  suggested questions. An **Insights** strip points out empty weeks, uneven load, a prerequisite pattern placed after the pattern that
  needs it, and patterns not planned yet. Undo/redo (Ctrl/Cmd+Z), and on phones a Queue | Weeks toggle.
- **Plan profiles** (`PlanProfileMenu.tsx`): save as new plan, rename, duplicate, delete, switch. At most 20 per user, names are
  unique per user (case-insensitive, 409 otherwise). "Suggested plan" is the built-in plan (it deactivates the saved ones, nothing is
  deleted). The first edit of the suggested plan creates "My plan".
- **Auto organizer** (`AutoOrganizerWizard.tsx`): five steps (timeline or interview date, level and goal, patterns to emphasise and
  find hard, difficulty and style, review). **Plan with AI** saves the result immediately as an inactive "AI plan" so nothing is lost,
  then offers to switch to it; **Quick plan (no AI)** builds a deterministic plan in the browser (`localOrganize` in `weekPlan.ts`).
- **Sprint mode** (offered on the wizard's Timeline step when the timeline is a poor fit, `timelineFit` in `weekPlan.ts`): *short* when
  less than half the questions fit (weeks × per week), *wide* when the weeks are at least 1.5× and 2 more than the questions need, or
  the interview is more than 24 weeks away. The learner picks 1- or 2-week sprints and the plan is **sized to the work**
  (`sprintPlanWeeks`): the weeks the questions need, rounded up to whole sprints, never more than the time they have (a short timeline
  keeps every week; what doesn't fit stays in the queue, which the week view calls the Backlog). The plan carries
  `sprintWeeks: 1 | 2`: the week view, the organizer, Jump to week and the preview group weeks by sprint ("Sprint 2 · Weeks 3–4")
  instead of by four. The organizer's **Sprints** control (a select; on phones in the More menu) turns grouping on, off or to the
  other length at any time (undoable). The auto route takes `answers.sprintWeeks` (0, 1 or 2; the client already sized `weeks`), adds
  one profile line and rule 9 to the prompt (nothing changes when it is 0) and tags the returned plan.
- **API** (`backend/modules/dsa_lab/router.py`, twin `frontend/fe-apis/dsaLab/`, route `src/app/api/dsa/[...path]` which must export
  GET/POST/PUT/PATCH/DELETE, rewrite `/dsa/week-plan/:path*` in `next.config.mjs`): `GET/PUT/DELETE /dsa/week-plan` (the active plan),
  `GET/POST /dsa/week-plan/profiles`, `GET/PATCH/DELETE /dsa/week-plan/profiles/{id}`, `POST .../{id}/activate`, and
  `POST /dsa/week-plan/auto`. A plan is `{ weeks, assignments: {topicId: week}, order: [topicId], labels: {"<week>": "<focus>"} }`,
  plus `sprintWeeks` (1 or 2) only in sprint mode: it is validated last ("Field 'sprintWeeks' must be 1 or 2."), stored, and left
  out of a plain plan, so plain plans keep exactly four keys.
  Someone else's plan is a **404**. Storage: `dsa_week_plan_profiles` (one row per plan, one active per user); the older one-row-per-user
  `dsa_week_plans` is migrated into a "My plan" profile the first time the user touches any week-plan route.
- **The auto route** takes the user's AI settings in the body like every AI endpoint, plus `answers` and the lab's `topics` (id, name,
  pattern, difficulty, done), builds the prompt in `auto_plan.py` (twin `fe-apis/dsaLab/autoPlan.ts`), and **normalises whatever
  the model answers**: unknown or repeated ids are dropped, weeks outside the timeline are dropped, and no week gets more than the
  per-week limit (at most 7). It does not save anything; the client saves the plan as a profile.
- **Twin rules:** routes, status codes, error texts, the prompt and the normalisation are identical in both backends; change both and
  diff them against a mock provider (see CLAUDE.md). `backend/tests/dsa_week_plan_test.py` covers the Python side.
- **Saved plans use topic ids.** In `fastapi` mode topics come from the database (`ps-subarray-sum-k`); in `nextjs-api` mode the lab
  falls back to its built-in list (`dsa-1` ... `dsa-80`), so a plan saved in one mode does not show its questions in the other.
- **Type and look:** the DSA lab uses Poppins Medium for headings and Montserrat for text (the scoped `.dsa-type` class), and subtle glass
  (`.dsa-glass`, `.dsa-glass-bar`) only on floating or sticky surfaces: the organizer's top bar and block headers, the card being dragged
  (and its swap hint), and the week view's sticky toolbar. The queue panel, the week columns and the wizard panel are plain
  `border bg-card` surfaces. Colours, borders and spacing follow the "Lab visual system" below.

## Lab code layout (`frontend/src/modules/labs/`)

Every lab lives under one folder: shared code in `common/`, and one folder per lab that holds only what is specific to it.

```
modules/labs/
  common/             shared by every lab: TopicLab.tsx (the lab page), topicLabTypes.ts, WikiParts, LabSidebarParts,
                      LabTags, LabProgressUi, LabMobile, labNavigation, OnDemandSection, QuizCarousel, LabCopilot,
                      GenerateQuestionsPanel, Lab settings/guide dialogs, useLabSections/useLabQuiz/useLabSettings,
                      labCatalog.ts, labSectionDefaults.ts, project/ (Labs Project picker + save-to-project)
  cv-lab/             labConfig.ts, sectionDefs.ts, sectionContent.ts, prerequisites.ts, topics.ts, types.ts, CVLabModule.tsx
  system-design-lab/  same files as cv-lab
  communication-lab/  labConfig.ts + an 8-line module
  finance-lab/        labConfig.ts + an 8-line module
  python-lab/         labConfig.ts + an 8-line module
  genai-lab/          labConfig.ts + an 8-line module
  dsa-lab/            its own page (see below)
  guided/             Guided Practice for DSA and CV (see "Guided Practice"): the page, the game rules, the Python runner
  home/               /labs        project/   /labs-project
```

**One page for six labs.** CV, System Design, Communication, Finance, Python and GenAI & AI are all rendered by `common/TopicLab.tsx`; each
lab's module is `<TopicLab config={X_LAB} />` and everything that differs is its `TopicLabConfig` (`common/topicLabTypes.ts`) in
`<lab>/labConfig.ts`. A lab extends the page through the config, it never copies it:

| Config field | What it changes | Used by |
|---|---|---|
| `sectionDefs` | the sections, in page order, each with its default AI prompt (`guidance`) | all |
| `defaultContent(sectionId, topic)` | template text of a plain Generate (no AI); without it Prerequisites comes from `prereqBaseline` and the other sections are AI-written (`aiGenerated`) | CV, System Design |
| `fallbackTopics` | built-in topics shown at once and kept when the server fails or is empty; without them the page has loading and error states | CV, System Design |
| `customTopic` | the fields a topic added from the sidebar is saved with | all |
| `topicTags`, `wikiMetrics`, `subtopicLabel` | extra topic fields on the sidebar row, wiki card and header, extra hero numbers, the subtopic chip | System Design (`scale`, LLD, "Deep Dive") |

A lab whose topics carry extra fields passes its own type (`TopicLabConfig<SDTopic>`). The page derives the hyphenated key the copilot and
Generate Practice use (`system-design`) from the stored key (`system_design`).

**Prompts have one source.** A lab's sections and their default prompts live in its own folder (`sectionDefs.ts` for CV and System
Design, `labConfig.ts` for the others) and `common/labSectionDefaults.ts` imports them for the Config page's prompt editor. Before the
unification CV and System Design kept a second copy there whose texts had drifted from what the lab pages sent to the AI; the pages'
texts were kept, so the AI input did not change and Settings now shows the prompts that are really used. `sectionDefs.ts` is data only:
the Config page bundles it, so it must not import topic lists or templates.

**DSA keeps its own page** (`dsa-lab/DSALabModule.tsx`), on purpose. Its week plan, organizer and auto organizer, approach tabs, LeetCode
tags and pattern-wise wiki don't fit the topic-lab layout, and pushing them into `TopicLab` would make the shared page carry DSA-only
state. It still uses the shared parts from `common/` (sidebar, wiki parts, tags, progress, sections, AI quiz, copilot, Generate Practice,
settings), and its data and templates are split the same way (`sectionContent.ts`, `DSAWikiIndex.tsx`, `types.ts`). Don't fold it into
`TopicLab`; share a piece through `common/` when a second lab needs it.

**Adding a lab** (a config-driven topic lab; the GenAI & AI Lab was added this way, use it as the model). Everything specific to the
lab lives in two folders, the rest is one-line registrations:

- *The lab itself:* `frontend/src/modules/labs/<lab>/labConfig.ts` (section prompts + `TopicLabConfig`, data only) and an 8-line
  `<Lab>Module.tsx`; `frontend/src/app/<lab>/page.tsx`; `backend/modules/<lab>_lab/{__init__,router,schema}.py` + `topics.json` (ASCII only).
- *Frontend registrations:* `common/labCatalog.ts` (the one list behind `/labs`, the sidebar, the phone sheet), `labSectionDefaults.ts`
  (`LABS_CONFIG` + `getSectionDefsForLab`), `labGuideData.ts` + `LabGuideModal.tsx` (guide), `LabSettingsManager.tsx` (lab list),
  `LabCopilot.tsx`, the `LabName` union (`lib/services/labSectionsService.ts`) and `TopicLabName` (`topicLabTypes.ts`),
  `common/project/sectionProject.ts`, the To-Do lab plan (`modules/ai-todo/labs/labContent.ts`, `LabPlanView.tsx`), the sidebar tile colour
  (`modules/common/Sidebar.tsx`), the identity hue + `.lab-shell[data-lab]` rule in `styles/tailwind.css`, and the lab's two folders in
  `scripts/check-tailwind-traps.mjs`. `npx tsc --noEmit` lists the exhaustive `Record<LabName, ...>` maps you still have to fill.
- *Backend registrations:* `main.py` (router), `modules/common/db.py` (the schema `register` and the `lab_sections` category seeding
  list), `lab_sections/router.py` (`LabName`, `_DOMAINS`, `_AUDIENCE`, `_COPILOT_GOAL`), `lab_sections/quiz.py` (domain + profile),
  `daily_session/daily_session.py` (`_LAB_DOMAINS`, `_QUESTION_STYLES`), and `backend/tests/topic_labs_test.py`.
- *Next.js twin:* `fe-apis/labs/index.ts` (`LABS`, table list, routes), `fe-apis/labSections/{handlers,quiz}.ts` and
  `fe-apis/dailySession/labGenerate.ts` (same texts as the Python side), `src/app/api/<lab>/[...path]/route.ts`, and in `next.config.mjs` the
  `/<lab>/:path+` rewrite and the `outputFileTracingIncludes` entry (database + `topics.json`).

## Lab management (`<lab path>/manage`, every lab)

All seven labs (DSA, System Design, CV, Communication, Finance, Python, GenAI & AI) have a management page with its own addresses, built
from shared parts in `frontend/src/modules/labs/common/management/`. A lab is described once, in `labManagement.ts` (`LAB_MANAGEMENT`, a
`LabManagementConfig`: name, icon, lab path, API base, what to call a group of topics, what its backend can do in `can`), and gets two tabs:

- **Lab management** (`?` and `?view=catalog`): *Sections and prompts* is `LabSettingsManager` (the whole lab's add-on and standing context,
  then one row per section) and *Patterns and topics* (*Categories and topics* outside DSA) is `LabCatalogPanel`: every group with its topics,
  move, remove, add or remove a group. A section's settings are their own page, `?section=<id>` (`SectionPromptEditor`, `variant="page"`);
  the same editor is the quick dialog a lab page opens (`SectionPromptModal`, `variant="modal"`, with "Generate now"). The Settings page's
  "Lab prompts" section uses the same manager (a chip row picks the lab; a section opens in the dialog there).
- **Topic management** (`?tab=topic&topic=<id>`): `TopicManagementPanel` for one topic: its group, who sees it (Only you / Everyone; an admin
  can share a person's topic; "Reset to the shared version" drops a person's changes to a shared one), the **context for this topic** and
  removing it. `topic` / `sub` are the same params as the lab's own page, so one link moves between the two.
- **Pages**: `app/<lab>/manage/page.tsx` is six lines (`labManagementConfig('<lab>')` + `LabManageRoute`, a server component with the header,
  the login gate and the Suspense boundary). **Adding a lab**: an entry in `LAB_MANAGEMENT`, that page file, and the lab's gears pointing at
  `manageHref(config, ...)` (TopicLab.tsx does this for the six topic labs, DSALabModule.tsx for DSA).
- **Gears on a lab page**: the topic page's gear opens Topic management, the sidebar gear and the wiki hero's gear open Lab management. The
  old per-lab "Lab Settings" dialog is gone.
- **Topic add-on and context** need no table: they are a `lab_section_settings` row with the section id `topic:<topic id>` (`addon` and
  `context` are used, `topicSettingsId` in `useLabSettings.ts`). `composeInstructions` puts the lab-wide add-on and context first, then the
  topic's, then the section's, and a topic with either makes its sections go through the AI like a customised lab does. The generate payload
  limits are 6,500 characters for `standing_context` and 13,000 for `section_guidance` on both backends (three of each, 2,000 apiece, plus
  the built-in text). The section editor's preview (`SectionPromptEditor`, `topicSettings`) includes the topic's, so it matches what is sent.
- **Sidebar search** (`common/LabSidebarSearch.tsx`, every lab): type to find a group, topic or subtopic (Enter opens the first match); text
  nothing is named like can be added as a topic in a group (the open topic's by default) or as a new group. A lab passes its topics and its
  save callbacks (they answer whether the save worked; the lab shows a topic or group only once it is saved). DSA's sidebar and `TopicLab.tsx`
  (the six other labs) both use it; it replaced DSA's "Add pattern" row and the other labs' "Add category" row.
- **Who sees a topic (all seven labs, both backends)**: `<lab>_topics.owner_id` is NULL for shared topics (the seed topics, anything an admin
  shared) and the creator's user id otherwise; a person's changes to a *shared* topic (moving it, adding subtopics) go to
  `<lab>_topic_overrides (user_id, topic_id, ...)` and the topic list returns their version in its place (`isModified`; `isShared` marks the
  shared ones). `POST /<lab>/topics` takes `shared: true` (admin only), `DELETE /<lab>/topics?topic_id=` removes an own topic (an admin: any
  custom one; for a changed seed topic it resets it) and `DELETE /<lab>/sections?name=` removes a category the person added. One
  implementation per backend: Python `backend/modules/common/owned_topics.py` (used by `common/topic_lab.py`'s `build_router`, which serves
  CV, System Design, Communication, Finance, Python and GenAI, and by `dsa_lab/router.py`); Next.js `fe-apis/labs/index.ts` (`fetchOwned`,
  `saveOwned`, `deleteOwned`; the six lab route files under `src/app/api/<lab>/[...path]/route.ts` export DELETE too). A lab with its own topic
  columns (System Design: `scale`, `is_lld`) passes its `TopicShape`. Change both twins; the two return byte-identical topic and section lists.
  Tests: `cd backend && uv run python tests/owned_topics_test.py` (every lab, a DB copy, no `main` import) and `tests/topic_labs_test.py`.
- **Videos on lab pages** can be added for everyone by an admin (`lab_page_videos.user_id = 0`; `lab_sections/videos.py` ↔
  `fe-apis/labSections/videos.ts`): everyone sees them, only an admin removes them, `shared` on the POST body is admin only.

## Guided Path (formerly Guided Practice) (`/dsa-lab/guided-practice`, `/cv-lab/guided-practice`)

**Guided Path (2026-11-23).** The visible name is now *Guided Path*; URLs (`/<lab>-lab/guided-practice`), API paths
(`/guided-practice/*`), the table and the saved document are unchanged, so every saved path, answer and XP loads as before.
- **Nothing is locked.** Every phase and the boss can be opened at any time (`phaseStatus` is `active` / `available` /
  `completed`, never `locked`; `isUnlocked` is true for every question). Completion still pays XP, phase rewards, streaks
  and achievements exactly as before; it only records what was done.
- **One request starts a path:** `POST /outline` with `first_phase_questions: 5` returns five phase outlines (title + one-
  sentence goal) and the boss, with questions for phase 1 only (`parseStart`). Phases 2-5 are saved empty (`pending`).
- **On demand only:** opening a phase, a reload, a tab switch or reopening a path never generates. A question restored from
  the URL shows *Write this lesson*; only a question the learner clicks writes its lesson by itself.
- **Generate questions** (an empty phase, any phase, count 3/5/8) = `POST /phase` with `question_count`; **Add questions**
  appends to a written phase (`existing_titles`, `appendToPhase`: order and ids kept, a title the path has is never added
  twice); **Add phase** plans 1-3 more empty phases (`/outline` with `existing_phases` + `add_count`, `addPlannedPhases`).
  Requests send the phases around the target (`outline` window + `outline_start`) and the titles to avoid. Each action has
  its own busy flag, error and Retry; a failure saves nothing, so a retry cannot duplicate. Up to `MAX_GENERATED_PHASES` = 20.
- **Prompts:** phases follow learning order (problem, constraints, tiny examples, prerequisites, tracing, small exercises,
  baseline, bottleneck, alternatives, optimized code, tests; DSA `steps`), one task per question, prerequisites first, mixed
  kinds, no solution in titles or objectives (`question_rules`). The tutor stays on one question and moves on only on "next".
  Verbal STAR answers are concise with labelled hypotheticals; coding answers (labs dsa, cv, python, genai) go tiny example →
  baseline → bottleneck → rejected alternatives → optimized code → dry run → complexity → edge cases, as do lesson solution
  explanations and *Show code implementation*. Twins byte-identical: 7,323 prompt cases.


A dedicated page behind the **Guided Practice** card that every DSA and CV topic and subtopic page shows under "Generate practice
material" (the brief also calls it SolvePath). One AI-written path per learner and topic: five phases of questions in learning
order, a final boss, and for any question Breakdown, Dive Deeper, an AI Tutor and a STAR answer, with XP, levels, a coding
streak and achievements. Code: `frontend/src/modules/labs/guided/`; twins `frontend/fe-apis/guidedPractice/` ↔
`backend/modules/guided_practice/` (`/guided-practice/*`, one set of endpoints for every lab, `lab` = `dsa` | `cv`).

- **Pages.** `/<lab>-lab/guided-practice?topic=<id>[&sub=<id>][&q=<question>]` (`view=myplan` is carried so Back returns to the week
  plan). The open question is in the URL, so on a phone the list and the workspace are two screens and the system Back goes from one
  to the other; a desktop shows both, with the path sticky beside the workspace. The card is `GuidedPracticeCard` (it also shows the
  saved progress); DSA puts it in `DSALabModule.tsx`, the TopicLab labs through `guidedPractice: 'cv'` in their `TopicLabConfig`.
- **Storage.** One JSON document per (user, lab, topic, subtopic) in `guided_practice_state` (`state_json`, a small `summary_json` for
  the card, a `version`). The browser owns the document (`useGuidedStore`): it saves at once after a generation or a completion, after
  700 ms for small changes, on tab hide and on leaving; a save quotes the loaded version and a stale one is a **409** (another tab or
  device saved first: the page stops and offers Reload instead of overwriting). Over 1.5M characters is a 413. A document that cannot
  be read is never overwritten (`unreadable`). Nothing is regenerated by a page load: the outline is written once, a lesson the first
  time its question opens, children when Breakdown / Dive Deeper is pressed, a tutor turn or STAR version when asked.
- **AI.** The endpoints (`/curriculum`, `/question`, `/breakdown`, `/deeper`, `/tutor`, `/star`) only build a prompt and return the model's
  raw text; `parse.ts` reads it for both backends (tolerant JSON, strict shape; a Breakdown or Dive Deeper question that repeats a
  title anywhere in the path is dropped). The prompts are `prompts.ts` ↔ `prompts.py`, **byte-identical** (`PROFILES` holds the few
  words that differ per lab; the DSA texts are the originals). Context sent (`context.ts`): the topic and subtopic, the learner's level
  and progress and their latest completed titles, the question with its phase and its chain of parent questions, the other titles in
  its phase and its siblings (so the model avoids repeats), and for the tutor the thread, the learner's code and last test report.
- **The path is written in pages, not in one answer.** One answer for a whole path (5 phases x 4 questions + a boss) was cut off at
  its token budget on slow or verbose models ("The AI's answer could not be read (it may have been cut off)"). So *Generate my path*
  makes two small calls: `POST /outline` (the plan: phase titles and goals, and the boss) and `POST /phase` for phase 1 (five full
  questions, `PHASE_QUESTIONS`). The other phases are saved as `pending` (`Phase.pending`, a plan with no questions yet) and show as
  "not written yet" with **Generate more**, so the learner studies phase 1 while the next one is written. A pending phase never counts
  as done (the boss stays locked until every planned phase is written and finished, and the progress bar counts a pending phase as a
  page of questions to come). **Regenerate phase** is the same `/phase` call: `applyPhase` (tree.ts) replaces only the questions nobody
  worked on and keeps the others (their titles go to the prompt as `kept_titles`), so XP and answers are never thrown away and a regenerate
  cannot farm XP. After the last planned phase **Generate more** asks for one more phase whose title the AI chooses (up to
  `MAX_GENERATED_PHASES`). **Regenerate path** (the ... menu above the path) writes a new plan and first page over the old path and
  replaces the progress, like Start over, after a confirmation. Each call is saved at once like any other change. A failure shows inside
  the phase it happened in, with Retry, and the plan of a path whose first page failed is kept so a retry does not plan again.
  `POST /curriculum` (the one-shot path) is still served but the page no longer uses it. The prompts (`build_outline_prompt`,
  `build_phase_prompt`) tell the AI not to assume the basics: the first time an idea appears it asks a plain "What is ...?" question,
  and the questions mix what it is, why it is used here instead of the alternatives, how it works, and when it fails (limits, edge
  cases, trade-offs). They are twinned and byte-identical (`guided_practice_prompts_test.py`: 6,179 cases).
- **Show code implementation** (a button of the *Answer in STAR* panel, Python only). It sits in the answer's action row (and beside
  *Write the answer* while no answer exists, and in the header while the answer is hidden) and writes the question as ONE complete
  Python program: imports, helpers, a docstring with the complexity on every function, an `if __name__ == "__main__":` block with
  two or three examples. It is `POST /star` with `variant: "code"` (`buildStarCodePrompt` ↔ `build_star_code_prompt`, byte-identical;
  budget as the STAR answer): it follows the approach of the learner's STAR answer when `existing_answer` is sent (the original
  answer, not a rewrite) and works without one, unlike `simplify` / `example`, which refuse a request with no answer. The prompt
  forbids every other language and every package outside the standard library; `extractPython` (parse.ts) enforces it on the reply:
  the `python` block wins over an "output" block, a reply with no fence is taken as the code, a reply whose only code is another
  language is refused ("The AI answered in a language other than Python"). The code is kept apart from the answer's versions
  (`progress.star.code = { text, at, hidden }`, no fences; `fencedPython` draws it, with more backticks than the code holds), so
  Simplify / Another example never replace it (`starWithVersion` keeps it) and Hide / Show writes nothing. Like the answer, seeing
  it before completing marks the question not independent (`starViewed`) and never completes it, never pays XP. A lab offers it with
  `codeImplementation` in `labs.ts` (every lab but Communication). Another request ("Write it again") replaces the code.
- **Write your own and shared questions** (`WriteQuestionForm.tsx`). *Write your own* under each written phase adds a typed question
  (no AI) to the learner's own document (`addOwnQuestion`, `source: 'own'`). An admin also gets *Add for everyone*: the question is
  stored in `guided_practice_shared_questions` (per lab, topic and subtopic, max 40) through `GET/POST /guided-practice/shared-questions`
  and `DELETE /guided-practice/shared-questions/{id}` (writes admin/superadmin only, 403 otherwise; `router.py`/`store.py` <->
  `fe-apis/guidedPractice/handlers.ts`/`db.ts`, same texts and codes). Each learner's browser merges the list into its own document
  (`mergeSharedQuestions`): a phase `shared` ("Added for everyone") at the top of the path, never added twice (`sharedId`); a question the
  admin removes leaves the path unless the learner worked on it. A failed list request merges nothing, so it never removes anything.
- **Import a path from JSON** (the *Import from JSON* button on the start screen, and *Add questions from JSON* in the ... menu above a
  path; no AI call, so it also works with no key or no network). `importPath.ts` reads a pasted or opened `.json` into the same
  `ParsedCurriculum` the AI's answer becomes, through the same `parseCurriculum` (kinds and difficulties checked, duplicates dropped, at
  most `MAX_PHASES` x `MAX_QUESTIONS_PER_PHASE` = 8 x 6, which a note reports when anything is left out). Accepted: the AI's own
  `{"phases":[...],"boss":{...}}`, a list of phases, or a flat list of questions (grouped into "Part N" phases of six); a question may be
  a plain string. The **info icon** beside the button (`JsonFormatHelp.tsx`) shows the format and what happens to it. On the start
  screen the JSON becomes the path. Inside an existing path the person chooses (`ImportPathPanel`, `importPath(path, focus, mode)`):
  **Add them to my path** (default: `prependPhases` puts the new phases at the top, below the shared phase if any, and renumbers the rest; nothing already done changes) or **Replace my
  path** (asks first; progress and XP are replaced). "Copy a prompt for another AI" hands over a prompt whose answer can be pasted back.
- **Exercises run in the browser.** Python via Pyodide, loaded once from jsDelivr inside `public/runner/python-worker.js`; after it
  starts the worker drops `fetch`/`XMLHttpRequest`/`WebSocket` and the Python `js` bridge. An endless loop is ended by terminating the
  worker (8 s). The AI writes tests and a reference solution together, so the first run of an exercise runs the reference solution
  against the tests and drops every test it disagrees with (`verifyExercise`); with fewer than two left the exercise is shown but not
  graded. CV exercises are plain Python on lists (no numpy): an image is rows of numbers, a box is `[x1, y1, x2, y2]`.
- **The game** (`xp.ts`, `constants.ts`, all pure and unit-tested). XP per question by difficulty, +10 for passing every test of an
  exercise, +5 exploration on a Dive Deeper question, +40 per phase, +120 for the boss, +5 on a day that continues a coding streak
  (from the second day). XP is paid through a ledger keyed by what earned
  it, so un-completing and completing again, or regenerating children, never pays twice (a regenerate keeps every child that was
  started). A parent that was broken down completes once its steps are done or once the learner shows they understand it (its tests
  pass, or the tutor's verdict is *understood*). Achievements: First Step, Code Runner, Three-Day Streak, Phase Cleared, Path Complete,
  Boss Slayer, **Curiosity Explorer** (five Dive Deeper questions completed), **Concept Decomposer** (five breakdowns whose questions
  are all complete, nested ones count), **Curious Learner** (five tutor sessions that ended in *understood*), **Concept Master** (ten answers that passed their
  tests or earned the tutor's *understood* with no hint, no solution and no STAR answer). Reading an answer or talking to the tutor
  never completes a question or pays XP.
- **Toggles** (`prefs.ts`, localStorage `gp.prefs.v1`; progress is tracked either way): Game mode, Celebrations, Sound and haptics,
  daily goal, compact rows, hide completed, focus mode, editor line numbers and text size. Keyboard: `J`/`K`, `T`, `S`, `B`, `D`, `R`,
  `F`, `?`, Ctrl/Cmd+Enter in the editor.
- **Look.** The one page with its own accent, purple `#9172EC` (see VISUAL-GUIDELINES.md): `.gp-accent` re-points the tokens, the
  `.gp-*` classes are in `styles/guided-practice.css`. Cards are solid grouped surfaces with hairlines; material (blur) is only the title
  bar, the reward banners and the sheets, which are the app's `Modal` (bottom sheets on phones). Signature: the route line through the
  phases; the moment: the three activity rings.
- **Adding a lab.** An entry in `guided/labs.ts`, the same lab in `GUIDED_LABS` and `PROFILES` on the server (`prompts.ts` and
  `prompts.py`) and in the Python router's `lab` type, a `/<lab>-lab/guided-practice` route (copy `app/cv-lab/guided-practice` and
  `guided/CvGuidedPage.tsx`), and `guidedPractice: '<lab>'` in the lab's config.
- **Checks.** `backend/tests/guided_practice_test.py` (the Python router: state, versions, validation, AI error mapping; 508 checks,
  needs `LABNINJA_TEST_DB_PATH`, a copy of the DB); `backend/tests/guided_practice_prompts_test.py` (every prompt through the Python
  and the TypeScript builders, 6,179 inputs, compared character by character; needs Node 22.18+; no database); the same-requests
  twin diff described in CLAUDE.md for the endpoints; `npm run test:guided` (from `frontend/`, 30 checks on the pure rules in
  `parse.ts`, `tree.ts`, `xp.ts` and `labs.ts`: it compiles them with the repo's `tsc` into a temp folder and asserts in Node, no
  runner needed). In the browser: scratch DB copy + a mock OpenAI-compatible provider (`customBaseUrl`) + Playwright, as CLAUDE.md
  describes.
- **Known limits.** FastAPI's provider timeouts are 45 to 60 s while the Next.js twin allows 240 s, so a long lesson from a slow model
  can time out in `fastapi` mode. The first run of an exercise needs the network once (Pyodide). A generated test the reference
  solution also gets wrong still passes verification. The state document grows with tutor threads and STAR versions (1.5M cap).
  Twin differences that were measured and left alone (everything else matched: status, body and prompt): a whole-number float
  such as `4.0` is accepted by Next.js and refused by FastAPI, and a stored `1.0` reads back as `1` from Next.js;
  string limits count UTF-16 units on Next.js and characters on FastAPI; a repeated query parameter (`?lab=cv&lab=dsa`) takes the first
  value on Next.js and the last on FastAPI; FastAPI words its own 422 texts and its provider errors differently. The app sends none
  of these. Twin check: the same 576 requests (every endpoint, the boundaries, both labs) to the real router and the real handlers on
  two DB copies and a mock provider, plus 6,179 prompt cases through both builders (every builder, branch and lab, odd lab values
  included), compared character by character.

## Labs home and the Learning Labs (Communication, Finance, Python, GenAI & AI)

**Labs home (`/labs`, public).** A card per lab, in two groups, then Labs Project. The groups come from one list,
`frontend/src/modules/labs/common/labCatalog.ts`, which also drives the sidebar's Labs menu (All labs, *Interview Labs*: DSA, System
Design, CV; *Learning Labs*: Communication, Finance, Python, GenAI & AI; Labs Project), the phone Labs sheet (`MobileTabBar.tsx`) and the Labs
Project empty state. The header bar has one **Labs** link (active on any lab page) instead of one link per lab. Sidebar menu groups
start closed; the group of the page you are on opens itself. Add a new lab to `labCatalog.ts`, not to each menu.

**The four Learning Labs** (`/communication-lab`, `/finance-lab`, `/python-lab`, `/genai-lab`) are one component, not four copies:

- **Frontend:** `modules/labs/common/TopicLab.tsx` renders the lab layout (topic tree, wiki index, on-demand sections, copilot)
  from a `TopicLabConfig` (`topicLabTypes.ts`); CV and System Design use the same page (see "Lab code layout" above). Each
  lab is a config file, `modules/labs/<lab>-lab/labConfig.ts`: its section list with
  each section's guidance (the AI prompt the lab settings show), the Prerequisites template groups per category, nouns and texts. Every
  section except Prerequisites (an instant template) is AI-written (`aiGenerated: true`), and the Quiz is the AI quiz
  (`useLabQuiz`, like DSA). Topics come from the server only (loading and error states, no built-in fallback list); sidebar categories
  start collapsed and the open lesson's category expands itself. Emoji prompt add-ons and the lab metadata live in
  `labSectionDefaults.ts` (`LABS_CONFIG`); guide content in `labGuideData.ts`.
- **Backend:** `backend/modules/common/topic_lab.py` holds the shared table schema (CV's `cv_topics` columns), seeding, reads/writes and
  a router factory; `communication_lab/`, `finance_lab/`, `python_lab/`, `genai_lab/` are thin wrappers (`/communication`, `/finance`,
  `/python`, `/genai` + `/topics`, `/sections`, login required). **Seed topics live in `backend/modules/<lab>_lab/topics.json`** (ASCII only), read by
  `init_db()` on every start (INSERT OR IGNORE by id, so a topic added to the file later appears and edited rows are kept) and by the
  Next.js twin. Saving a topic is an upsert, not CV's INSERT OR REPLACE, so a lesson that gets a subtopic keeps its place in the path.
- **Next.js twin:** `fe-apis/labs/index.ts` serves the same routes and seeds the same `topics.json` files once per process
  (`seedTopicLabs`), so nextjs-api mode works on a database FastAPI never started on; each route's `outputFileTracingIncludes` ships
  its JSON file. Rewrites: `/communication/:path+`, `/finance/:path+`, `/python/:path+`, `/genai/:path+`.
- **Prompts:** `lab_sections` accepts `communication`, `finance`, `python`, `genai`. They get their own audience line (section + copilot) and
  quiz profile (`_AUDIENCE`, `_COPILOT_GOAL` in `lab_sections/router.py`; `_PROFILES` in `quiz.py`; same texts in
  `fe-apis/labSections/handlers.ts` and `quiz.ts`); DSA/CV/System Design prompts are byte-identical to before. The Generate Questions
  panel's prompt (`daily_session.py`, twin `fe-apis/dailySession/labGenerate.ts`) has its own interviewer/question types for Communication, Finance and GenAI & AI.
- **Identity hues** (hero glow + icon tile only): `--lab-communication`, `--lab-finance`, `--lab-python`, `--lab-genai` in `tailwind.css`,
  `.lab-shell[data-lab=...]`.
- **Checks:** `backend/tests/topic_labs_test.py` (seeding, routes, per-user sections, ordering, prompts; runs on a DB copy). Twin
  parity was verified the CLAUDE.md way (mock provider, same requests to both backends, statuses, bodies, stored rows and prompts
  diffed).

## Lab visual system (DSA, CV, System Design, Daily Session, Labs Project, Config)

The three practice labs and the pages around them (Daily Session, Labs Project, Config) share one visual language: calm surfaces, one
hairline border, and the **Settings accent as the only interactive colour**. It lives in the "Lab visual system" block of
`frontend/src/styles/tailwind.css` plus a few shared parts in `frontend/src/modules/labs/common/`, so a change there restyles every lab.

- **Tokens.** `--lab-accent` is `--color-primary` (so `applyAccent()` and the inline script in `app/layout.tsx` drive it live, in
  light and dark, with no reload). `--lab-accent-soft` is a 12% tint of it, `--lab-accent-ink` is the accent mixed with the text colour
  (55% in light, 60% in dark): use it for small accent **text**, because the raw accent fails 4.5:1 for several presets (it is guaranteed
  for the seven presets, not for an arbitrary custom hex). `--lab-identity` is the hue of the hero glow and the icon tile only: the
  accent for DSA and every page, teal (`--lab-cv`) on `.lab-shell[data-lab="cv"]`, amber (`--lab-system`) on
  `[data-lab="system-design"]`. `--lab-dsa*`, `--lab-cv-soft`, `--lab-system-soft` and `--wiki-*-hover` are kept as aliases of the accent
  so a class that is missed can never leak teal or amber into a button, row or link.
- **Classes.** `.lab-shell` (the root of a lab: with `.lab-sidebar`, `.lab-main`, `.lab-copilot`, `.lab-container`) and `.lab-page` (the
  frame of a module that is not a lab shell: Daily Session, Labs Project, Config, and the panel of every lab dialog or popover, which
  portal to `<body>`; the DSA organizer's portals use `.dsa-type`). `.lab-hero` and `.lab-glow` are the signature wash (a 26% radial and
  a 10% linear gradient of `--hero-tint`; put children in a `relative` wrapper). `.lab-tile` is the icon tile, `.lab-row` (+ `-tall`,
  `-muted`) a sidebar row (`aria-current="page"` or `data-active="true"` marks the active one; add `<span className="todo-rail" />` for
  the rail), `.lab-caption` the 11px uppercase group label. Utilities `lab-ink` and `lab-tint` (with `hover:` and `group-hover:`) are the
  accent text and the soft accent fill.
- **One hairline.** Inside `.lab-shell`, `.lab-page` and `.dsa-type`, `--color-border` is redefined to the text colour at 17% (22% in dark: 13% vanished on a dimmed screen), text weight
  is 500, light-mode muted text is `#655d53` and radii are 8 (controls), 12 (cards), 16 (floating). Write a bare `border`; `shadow-lg` is only
  for dialogs and overlays. The labs' card-like surfaces are the exception below: they carry the soft glow edge. The selected-segment ink rule (`html :is(.lab-shell, ...)
  :is(.todo-segmented-accent .todo-segment[aria-pressed='true'], ...)`) only wins because it comes after the shared
  `html:not(.dark)` patch in the file: keep the order.
- **Soft glow edge (`.lab-edge`, added 2026-11-18).** What tells a lab's surfaces apart from the page and from each other: a hairline
  tinted with `--lab-identity` (`--edge-line`), a 3px halo ring (`--edge-halo`), a wide faint outer glow (`--edge-glow`) and a corner wash
  on the surface itself (`--edge-wash`, `--edge-wash-2`: the hero's recipe at about half strength, a `background-image` over `bg-card`).
  The tokens are in `:root` and `.dark` (dark lifts them: a glow only reads on a dark ground). Put `lab-edge` on a hero, card, panel or
  list shell, never on chips, rows, inputs or dialogs, and drop `border-border` from the element (a utility beats the component rule).
  `lab-edge-link` is for a surface that opens something: on hover, focus-visible and focus-within the edge turns to `--lab-accent`
  (the wash stays in the lab hue so it does not jump). `.lab-card` and `.reading-card` inside `.lab-shell` / `.lab-page` and `.lab-hero`
  get it from CSS; `.lab-card-muted` deliberately stays a flat soft group (the quiet tier); `.lab-sidebar` / `.lab-copilot` get the tinted
  border plus an inset glow from their dividing edge (inset, because `.lab-main` paints after the sidebar, and a z-index would move the
  phone sheets). Guided Practice's `.gp-card` is the same edge in `--gp-accent`; a locked phase has none. The edge is static (no pulse).
  Tuned against measured contrast and against "too much glow", in that order: on a dimmed screen the **line** carries the card (dark /
  light: edge line vs page 8.1 / 2.7:1, index tile hairline vs its gap 2.5 / 1.9:1, 17/22% lab hairline), while the outer glow is kept
  subtle on purpose (about a 16px blur at 20-24%; 6 px outside the edge it is only 1.06 / 1.04:1 against the page). If something needs to
  be more visible, raise the line or the separators, not the aura, and re-measure on a dimmed screen before lowering any `--edge-*` token.
  On hover `lab-edge-link` grows the glow, fades the wash up (`--wash-a/-b` are registered `<percentage>`s so the gradient can fade) and
  lifts the card in z-order so its wide glow is not cut by the next card.
- **Moving rim (`.lab-rim`, hero only).** A bright arc that travels round the edge: on every `.lab-hero` (wiki hero, Labs home hero) and on
  the headers that name the open topic / week plan / project (`lab-rim`); not on cards or panels. A conic gradient on `::after`, masked to a
  2.5px ring just inside the border, whose angle is the registered property `--rim-angle`; the host owns the animation (7s) and adds a
  shadow that orbits with the arc (`sin()`/`cos()`, behind `@supports`). It is **paused at rest** (held at 90deg, top right) and
  **runs on hover / focus-within**, stopping where it is on leave; `prefers-reduced-motion` holds it still. The arc, and the shadow that
  orbits with it, are **silver, not the lab hue** (`--rim-silver-tail`, `--rim-silver`, `--rim-silver-tip`: steel greys in light so it shows
  on a white card, bright silver up to a near-white tip in dark). The old conic `.glow-card-rim` is unused.
- **Hero palette.** A lab has three hues: `--lab-identity` and its companions `--lab-identity-2` / `-3` (`:root` default = the theme's cyan
  and amber; each `.lab-shell[data-lab]` picks two other lab hues). The hero uses them in the three-corner wash (`.lab-hero::before`), the
  duo icon tile (`.lab-tile-duo`), the progress fill (accent into hue 2), and the stat numbers + key dots (`lab-hue-1..3`,
  `lab-hue-ink`, `lab-hue-dot`; `WikiHero` cycles non-difficulty metrics through them, a difficulty keeps its red/amber/green dot). Hue
  only: never on a control. Write `lab-hue-N` as whole literals (a class built in a template string is purged by Tailwind's scanner).
- **Shared parts** (`src/modules/labs/common/`): `WikiParts.tsx` (`WikiHero`, `WikiIndexNav`, `WikiSectionHeading`, `WIKI_CARD`,
  `WIKI_CHIP`, `LAB_CHIP`, `LAB_CHIP_ACCENT`; test hooks `data-wiki-hero|metrics|progress|index|index-list`), `LabSidebarParts.tsx`
  (`LabSidebarHeader`, `LabAddRow`, `LabInlineAdd`, `LabRecentList`, `LAB_REVEAL`), `LabTags.tsx` (`DifficultyTag`,
  `difficultyDotClass`; `dsa-lab/ui.tsx` re-exports them), `LabProgressUi.tsx` (`LabProgressSummary` is the one-line progress row inside
  the hero), `LabMobile.tsx` (`useLabSheets`: the phone sheets; `useLabPanes`: below 1280px the Copilot starts as its 48px rail, below
  1024px the sidebar too and only one side pane is open at a time) and `modules/labs/common/LabCopilot.tsx` (`LabCopilot`,
  `LabCopilotRail`).
- **Host contract for a lab:** a `lab-shell` root (`data-lab` for CV and System Design), `useLabSheets` + `useLabPanes`, a sidebar
  `<aside aria-label="Topics">` built on the sidebar parts, `<aside aria-label="AI Copilot">` with the Copilot **always mounted**
  (`hidden` while collapsed, so the conversation survives) and `LabCopilotRail` when collapsed, and `GenerateQuestionsPanel
  accentVar="--lab-accent"`. The three labs must stay identical here.
- **Semantic colour stays semantic.** Difficulty tones (`DifficultyTag`; "Mixed" is slate so it never reads as an accent chip), the green
  "done" check and the hint rails keep their hues and carry `data-semantic="difficulty|done|hint"`, which the accent-leak scan skips.
  Other fixed hues are deliberate: Daily Session's gamified skin (the PracticeMode category chips, the mascot, the emerald CTAs, the
  `isSwapnilxi` skin; `data-accent-exempt`), the brand-logo gradient in the Header and Sidebar, and Config's accent swatches.
- **Text.** Names, captions and labels wrap (`break-words leading-snug`) and are never cut with an ellipsis; only chips and one-line UI
  labels may truncate. Text is at least 12px (11px only on an uppercase caption), weights are 500 body and 600 labels and titles
  (700 only for a big number), secondary text is `mix-text-foreground/[0.74]` or stronger. On the hero's wash use that mix, not
  `text-muted-foreground` (it fails contrast there). No emoji as icons: use `Icon`.
- **Enforcement.** `npm run check:tailwind` (from `frontend/`) covers these folders (`TODO_ROOTS` in
  `scripts/check-tailwind-traps.mjs`) with these rules: `dead-opacity` (a /NN modifier on a theme colour, a `--lab-*` token or any
  `var()` colour compiles to nothing), `pixel` (the keys 6, 12, 18, ... are pixels), `palette-alpha` (a palette colour with an alpha that
  is not a step of the scale), `invalid-keys` (`shadow-xs`, `py-0.2`), `mix-unknown` (`mix-bg-amber-500/15`: `mix-*` only knows the theme
  tokens in `tailwind/mix-colors.js`), `tiny-text` and `emoji`. `daily-session` skips the last two (that is the gamified feature) and
  `labSectionDefaults.ts` is exempt from `emoji` (its emoji are the preset add-on labels users read and save). When a rule hits, decide:
  use the live equivalent, delete the class, or (for a dead text alpha, which renders at full colour today) use `text-muted-foreground`
  or the foreground mix, never a faint alpha.
- **Known limits.** The CV and System Design identity hue (teal, amber) shows beside any accent; set `--lab-identity` to
  `var(--color-primary)` in `tailwind.css` if that ever reads as two accents. `.lab-hero` is global (the LinkedIn page uses it too).
  Panes collapse after hydration, so on a narrow window they animate shut once.

## To-Do Module (AI To-Do)

A full task-management feature lives alongside the interview-coach modules, reachable
at `/ai-todo` in the frontend (the old `/todo` page URL redirects there; `/todo/*` is the API). It has three tabs — **Quick Daily** (a day-list: new tasks start *Unsorted*, then you sort them into Eisenhower quadrants by dragging, the quadrant chip, or the optional *Prioritise* matrix view),
**Smart Todo** (infinitely-nestable task tree), and **Plan & Project** (multi-project
node trees with AI roadmaps) — plus a Copilot sidebar, a cross-tab "80/20" Pareto
analysis, and a floating Distraction Inbox for capturing off-task thoughts.

### Today, voice capture and reminders

`/ai-todo` opens on **Today** (`?tab=today`, `modules/ai-todo/today/TodayView.tsx`): a capture card, then the
Smart To-Do tasks grouped Overdue · Today · Tomorrow · Next 7 days · Anytime (sub-steps without a date are left out of
Anytime). The other tabs are unchanged; a floating mic (`.vc-fab`) opens the same capture in a sheet from any tab.

- **Capture** (`modules/ai-todo/capture/`): typing is read on the device by `src/lib/reminders/smartParse.ts`
  (TickTick-style: "call mom tomorrow at 5pm" → title, due date, local reminder, priority; chips with × to undo a
  reading). Speaking goes through `useVoiceNote` (browser speech recognition with live words, or Deepgram when enabled
  and logged in) and then, when logged in, `POST /todo/ai/voice-capture` — an AI split into tasks with `due_date` and a
  LOCAL `remind_at` ("YYYY-MM-DDTHH:MM", the client sends its local `now`). Guests and AI failures fall back to
  `splitNote` + `smartParse`. The endpoint exists in `tasks/router.py` and `fe-apis/todo/tasks/handlersPlanning.ts`
  with byte-identical prompts — change both.
- **Reminders**: tasks have a `remind_at` column (UTC ISO 8601, nullable, PATCH-clearable; both backends' schema
  migrations and the guest IndexedDB adapter). A recurring task's next copy gets the reminder shifted by the same number
  of days (`_shift_reminder` / `shiftReminder`, same output format). `src/lib/reminders/reminderEngine.ts`, started by
  `NotificationHost` on every page, fires each reminder at its minute (in-app `ReminderAlerts` card with Done/Snooze/
  Open, a notification-centre entry, and a device notification via the service worker when the tab is not focused);
  more than 15 minutes late counts as "missed". `todoService` dispatches `todo:tasks-changed` after a create/update/
  delete so a new reminder is scheduled at once.
- **Device delivery**: `showDeviceNotification` (`src/lib/ui/notifications.ts`) uses the active service worker
  (`public/sw.js`, which also handles notification taps and a ready-made `push` handler), falling back to the page
  Notification API on desktop. `src/app/manifest.ts` + `public/icons/` make the app installable, which iOS requires
  for web notifications. Nothing fires while no tab is open — server push (VAPID + a scheduled sweep) is still to do.
  The user-facing setup guide and the done/pending list live in `frontend/public/notification-setup.html`
  (served at `/notification-setup.html`, linked from the app).

### Routines and pinned tasks

`/ai-todo?tab=routines` (`modules/ai-todo/routines/`) holds **routine groups**: lists you tick off each day. Every user
has **Dailies** (`kind='dailies'`, on every day, can be renamed but not deleted, made on the first read). Other groups
are on their weekdays (`days`, 0 = Sunday … 6 = Saturday, e.g. Weekdays or Weekend) and/or on one date the user
switched them on for (`active_on`, e.g. the day before a deployment). A tick is the local date in `done_on`, so a
routine is fresh again tomorrow without a reset job. Today shows the groups that are on today in a collapsible
"Routine" section (`TodayRoutine.tsx`).

- **Dailies start over at 8 am, every other group at midnight.** `tickDay(group, now)` in `routines/routineDays.ts`
  is the date a tick belongs to: for Dailies it is yesterday's date until 8:00 on the device's clock
  (`DAILIES_RESET_HOUR`), so a tick made at 7:59 is gone at 8:00. `done_on` is written with it and compared with it
  (`isDoneToday(item, group, now)`); nothing is reset on a server, and there is no backend change (both twins just
  store the date). Both screens re-check once a minute, so the reset shows without a reload.

- **Moves are real moves** (the source row is deleted, like the other To-Do moves): an item to another group
  (`PATCH group_id`, lands at the end), out to the To-Do as a task due on the browser's today or to Quick Daily
  (`POST /todo/routines/items/{id}/move-out`), and a task or quick task in (`POST /todo/tasks/{id}/move-to-routine`,
  `POST /todo/quick-tasks/{id}/move-to-routine`, from the menus on Today, Smart To-Do and Quick Daily). A task's
  subtasks are deleted with it, so the UI asks first.
- **Twins:** `backend/modules/ai_todo/routines/` (`router.py`, `db.py`) ↔ `frontend/fe-apis/todo/routines/`
  (`handlers.ts`, `db.ts`); tables `routine_groups` / `routine_items` in both schema files. Limits (60-char names,
  200-char items, 30 groups, 100 items per group), error texts and status codes are identical; lengths count code
  points on both sides. In nextjs-api mode a GET skips the Neon push, so the routines GET pushes once itself when it
  has just made the user's Dailies.
- **Pinned tasks:** `tasks.pinned` (both twins, PATCH `{pinned: true|false}`, a repeating task's next copy keeps the pin).
  Today lists open pinned tasks first, whatever their date, highest priority first and then the soonest date; a pinned
  task is not repeated in its date group.

### Assistant and Scheduler (chat, reports, reminders and AI jobs on a schedule)

`/ai-todo?tab=schedule` is the **Assistant** tab (`modules/ai-todo/schedule/assistant/`): a chat, like ChatGPT with
tasks, beside the list of what's scheduled (below 1100px a Chat / Scheduled switch shows one at a time).

- **Chat:** `POST /todo/agent/chat` (`backend/modules/ai_todo/agent/router.py` ↔ `frontend/fe-apis/todo/agent/handlers.ts`,
  prompts byte-identical). Each turn reads a fresh snapshot of your To-Do workspace (counts, open tasks, what you finished
  in the last 14 days, today's Quick list, projects, goals: `agent/context.py` ↔ `context.ts`) and your schedules. The
  model may ask for **one web search** (`agent/web_step.py` ↔ `webStep.ts`, through the SSRF-guarded research module)
  and may propose **actions**: create, change, pause/resume, run or delete a schedule, add tasks, complete a task. The
  endpoint only validates them (ids must be yours, rules go through `normalize_rule`) and never writes; the browser
  carries them out through the ordinary endpoints (`lib/services/agentService.ts`), so each one re-syncs the alarms and
  can be undone from its card. A delete waits for a tap.
- **The conversation** is kept in this browser (localStorage, per account, last 80 messages; "New chat" clears it).
  Results of scheduled AI jobs come from `GET /todo/schedules/activity` and appear in the conversation; the last two
  days of them are sent with each message, so "what did my report say?" works.
- **Voice** (`assistant/voice.ts`, `useVoiceConversation.ts`): the mic dictates into the box (a dictated message is
  answered aloud when that setting is on); **voice mode** listens until you stop talking, answers out loud and listens
  again (tap to finish or interrupt; it pauses after silence, an error, or a delete that needs confirming). Hearing uses
  the browser's recognizer, or the mic + `/api/voice/stt` when Deepgram is on. Speaking uses the device voice or the
  server voice (`/api/voice/tts`): "Auto" picks the server voice when Deepgram is on, and a device without voices (the
  Android WebView) falls back to it. Each reply carries a short `speech` version for this. Settings are per browser.
- The To-Do route's `maxDuration` is 180 s: a web-search turn is two AI calls with page fetches in between.

A schedule is either a **reminder** (a notification with your text) or an **AI job** (at each run the AI follows your
instructions and its answer becomes the notification). An AI job reads nothing, your open tasks, or **everything**
(`agent_context` `none | tasks | workspace`, the same snapshot as the chat), may **search the web** once per run
(`use_web`) and may **write a full report** (`write_report`: the run keeps `report` and the `sources` it read; `output`
stays the short notification text, which is all the Android plugin reads). A job without these options gets exactly
the prompt it always did. It can also add the tasks it suggests. You can ask the Assistant for one, or set it up with
options (Scheduled → New):

- **Describe it.** The Assistant creates it (above). `POST /todo/schedules/parse` (a sentence → a draft, no longer used by
  the page) still exists in both twins. The **options** cover once, every N minutes/hours/days (at least
  15 min), daily, weekdays, weekly on chosen days, monthly on a day, or a custom 5-field cron, plus an optional end date.
- **Rules** (`src/lib/schedules/scheduleRules.ts`) are always read in the device's local time.
  - `normalizeRule` validates a rule and gives it a canonical shape. The server stores it with that shape. Its Python
    copy is `backend/modules/ai_todo/schedules/rules.py`, with identical error texts and stored JSON, so change both.
  - The run times (`occurrencesBetween` and the helpers built on it) are worked out only on the device.
- **Storage:** tables `todo_schedules` and `todo_schedule_runs`. There is one run row per
  `(schedule_id, scheduled_for)`, and `POST /todo/schedules/{id}/run` claims it.
  - So a phone and an open tab that both reach the same run make only **one** AI call. The other caller gets
    `duplicate: true` and the same run.
  - A failed run, or one stuck in "running" for over 3 minutes, can be retried.
  - A one-time schedule switches itself off after it runs, except after a manual "Run now".
  - The endpoints live in `schedules/router.py` and `fe-apis/todo/schedules/handlers.ts`, with byte-identical prompts.
- **Where it runs:**
  - Website: `src/lib/schedules/scheduleEngine.ts`, started by `NotificationHost`. It runs in any open tab and shows
    in-app cards in the reminder stack, notification-centre entries and device notifications.
    - There is deliberately no server cron, so a closed tab runs nothing.
    - On return, only the latest missed occurrence counts. A reminder more than 15 minutes late is shown as missed. An AI
      job up to 6 hours late still runs and is marked late; older ones are reported as missed.
  - Android app: `src/lib/schedules/nativeScheduler.ts` hands the next 21 days of runs (at most 300) to the native
    plugin. With the app closed, the plugin fires them and runs AI jobs itself (see "Android app").
- **Guests** keep reminder schedules in IndexedDB (`localScheduleAdapter`, guest DB v5). AI jobs and the parse are
  login-only. Guest schedules are not copied to an account when you sign in.

### Backend layout (`backend/modules/ai-todo/`)

| File | Responsibility |
|---|---|
| `router.py` | Smart Todo: task CRUD, AI breakdown (dive/chunk/regenerate/DoD), notes, daily plan kickstart/save/end, brain-dump, inbox, stats, Eisenhower/weekly-plan, NLP task parsing, cross-module moves. Mounted at `/todo`. |
| `quick_router.py` | Quick Daily: quick-task CRUD, brain-dump image/handwriting upload, bulk create, AI day plan, Eisenhower auto-sort, end-of-day. Mounted at `/todo/quick-tasks`. |
| `projects_router.py` | Plan & Project: project CRUD, project-node tree CRUD, AI dive/chunk on nodes, AI roadmap generation, cross-module moves. Mounted at `/todo`. |
| `projects/plan_router.py`, `projects/plan_db.py` | The project's **AI Planner** (see below): saved workspace (`project_plans`), clarifying questions, timeline check, plan generation, chat refinement, add-to-project. Mounted at `/todo`. Twin: `fe-apis/todo/projects/planHandlers.ts` + `planDb.ts`. |
| `pareto_router.py` | 80/20 scoring shared across all three tabs (`analyze`, `top20`, `reanalyze`). Mounted at `/pareto` (note: **not** under `/todo`). `analyze` sizes the AI's output budget to the item count (the shared 2,048-token default cuts a ~35+ item reply off mid-array), keeps the whole objects of a cut-off reply (`extract_json_items`), re-asks for the unscored rest (≤3 calls), and answers `partial: true` + `message` when some items still have no score. Ported to `fe-apis/todo/pareto/handlers.ts` — keep the two in step. |
| `db.py`, `quick_db.py`, `projects_db.py` | Raw SQLite access for `tasks`, `quick_tasks`/`quick_tasks_archive`, `projects`/`project_nodes` respectively. |
| `schema.py` | Shared Pydantic request models (`TaskCreate`/`TaskUpdate`/AI request shapes). |

### Project screens and the AI Planner

Every project has its own address (`/ai-todo?tab=plan&project=<id>`; the Back link returns to the list), and
`&section=planner` opens its **AI Planner** (`&step=brief|questions|timeline|plan` is the step). All addresses are
built in `modules/ai-todo/projects/projectUrls.ts`; the Roadmap view takes the same `project=` param.

The planner is a guided conversation, saved per project in the `project_plans` table (one JSON blob; the client
owns its shape and runs everything the AI returns through the normalizers in `projectPlannerService.ts`):

1. **Brief** — requirements typed in, plus plain-text documents (`.txt .md .csv .json`; PDF/Word text has to be pasted). The AI reads the first 60,000 characters (notes first, then documents in order).
2. **Questions** — the AI asks what it still needs; answers (or one-click suggestions) feed every later prompt; "ask follow-up questions" runs another round.
3. **Timeline** — start and end date, or start and a duration in weeks/months. The server works out the day count so the model never does date maths. "Is this timeline realistic?" returns a verdict (realistic / tight / unrealistic / generous), concerns, recommendations and, when it isn't realistic, a suggested duration you can apply in one click.
4. **Plan** — phases with dates (forced inside the chosen timeline), objectives, tasks, deliverables, milestones, risks, plus assumptions and success metrics, a timeline chart, and a **Plan with AI** chat that answers questions or edits the plan. The plan can be copied as Markdown or added to the project's Explorer tree (`/plan/apply`: phases as `phase` nodes with due date + context, tasks as `action` children).

**Sprint mode.** When the timeline check says *tight* / *unrealistic* (too little time) or *generous* (far more than the work needs), a panel offers **1- or 2-week sprints** (`SprintModePanel.tsx`; it stays while sprint mode is on, and on the Plan step picking another style writes a new plan). The workspace keeps `plan_style` / `sprint_weeks`; `generate` then takes `plan_style: "sprints"` + `sprint_weeks` and uses its own prompt that lists the sprint slots with fixed dates (back to back from the start, the last cut short at the end, at most 12: `_sprint_slots` ↔ `sprintSlots` in `plannerDates.ts`) and asks for only as many sprints as the work needs, the most important work first, plus a `backlog` of what doesn't fit. The plan is stored as `{style: "sprints", sprint_weeks, phases: [one per sprint], backlog}`: the client dates each sprint by its slot (whatever the AI wrote) and moves sprints past the last slot into the backlog. **Organise** (`SprintBoard.tsx` + pure `sprintPlan.ts`) moves tasks up/down or to another sprint or the backlog, and moves, removes (its tasks go to the backlog) or adds sprints; each change is saved like typing, with Undo on the latest one. Refine and the timeline check get a sprint note in their prompts. "Add to project tasks" adds `Sprint N: …` phase nodes plus a `Backlog` node.

AI results are saved the moment they arrive; typing is saved ~1 s after you stop. The planner is login-only, like every AI feature: guests keep their projects and Explorer but see a sign-in prompt in the planner. It is mirrored in `fe-apis/todo/projects/plan*.ts` (prompts, limits and error texts are copied verbatim, so change both).

### Lab plan and "From lab"

**Lab plan** (`/ai-todo?tab=plan&view=labs&lab=<lab>`, the fourth Plan view) turns lab content into a project: pick
topics from any lab (a selection can mix labs), open a topic to choose its lessons, then **Add to project** (a new
project, or an existing one). Inside a project, the Explorer's **From lab** button opens the same picker for that
project. Both live in `frontend/src/modules/ai-todo/labs/` and are frontend-only: they read `GET /<lab>/topics`
(login required; the `fe-apis/labs` twin serves the same rows) and create nodes with the existing project-node
endpoints, so neither backend changed.

- A topic becomes a node (`topic` when lessons come with it, else `action`); each picked lesson becomes an `action`
  child. DSA "subtopics" are page sections (Python, Real-World, Edge), so a DSA problem is always one task.
- Each node's context ends with `From <Lab name>: /<lab>-lab?topic=<id>[&sub=<id>]`. `labLinkFromContext` reads that
  line back: it drives the row's "Open in lab" chip and tells the pickers what a project already has
  (`linkedLabNodes`), so a topic is never added twice and new lessons go under the existing topic node. Editing that
  line away in Details just makes the node an ordinary one.

Frontend service clients live in `frontend/src/lib/services/{todoService,quickTaskService,projectService,projectPlannerService,paretoService}.ts`,
and components in `frontend/src/modules/ai-todo/`.

### Known gaps / tech debt

An end-to-end audit (2026-08-02) fixed a set of concrete bugs (creating a task used
to silently drop its recurrence/intention/DoD fields, `generate-dod` crashed on its
main success path, an AI-parsed Eisenhower sweep could 500 on a slightly malformed
LLM response, Copilot could silently drop active subtasks whose parent was marked
done, the attachment "✕" chip in Add Task submitted the form instead of removing the
file, etc. — see git history for the full list). The following are lower-priority
items that were identified but intentionally left as-is or only partially addressed;
worth picking up in a follow-up pass:

- **Blocking SQLite in async handlers.** Every route handler is `async def`, but all
  DB access is a fresh synchronous `sqlite3.connect()` call with no pooling and no
  `PRAGMA busy_timeout`. Fine at current load; under concurrent AI-streaming +
  write traffic this can serialize requests or throw `database is locked`.
- **Orphaned AI features with no UI entry point** (endpoints work, nothing calls
  them): `POST /todo/ai/smart-schedule` (energy-aware day schedule) and
  `POST /todo/tasks/{id}/suggest-intention` (AI intention/DoD suggestion for an
  *existing* task — only the pre-creation variant in Add Task is wired up).
- **`quick_tasks_archive` drops some fields on end-of-day** (`context`, `due_date`,
  `time_estimate`, export/pareto-reason fields aren't copied over), so archived
  quick tasks have less detail than they did live.
- **Three near-duplicate "detail modal" components** (`TaskDetailModal`,
  `QuickTaskDetailModal`, `ProjectNodeDetailModal`) hand-roll the same
  title/context/due-date/time-estimate/file-upload UI per entity type instead of
  one generic component — works correctly today, just a maintenance cost.
- **`WeeklyPlan` is preview-only** — the AI-generated Mon–Fri plan isn't persisted
  anywhere, so refreshing the Smart Todo tab loses it. May be intentional, but
  there's no UI indication that it's ephemeral.
- **Plan & Project "progress" is a proxy metric**, not real task completion —
  `project_nodes` has no done/status field, so the project card's progress ring
  shows the share of nodes already exported into actionable tasks (Smart
  Todo/Quick Daily), not how much work is actually finished.
- **CRUD error handling** — AI-action service calls throw and get surfaced to the
  user. Plain CRUD calls (`updateTask`, `deleteTask`, etc.) still return `null`/`false`
  instead of throwing, but as of 2026-10-14 a failed *logged-in* request now shows a
  toast with the real reason (`reportFailure()` in `lib/services/mutationFeedback.ts`;
  the To-Do page mounts `ToastHost`), and optimistic edits roll back. Still open:
  failures from the guest IndexedDB adapters are only logged to the console.
  Dialogs/menus in this area use `components/ui/Modal` and `components/ui/Popover`
  (portals) — never render an overlay inside a hover-lifted `.todo-lit` card.

## Career Studio Module (`/career`)

A self-contained "AI Career Studio" reachable at `/career` (menu + submenu in the sidebar). The
landing page is a **tabbed shell** (`CareerStudioTabs.tsx`) — **Profiles · Generate · Resumes ·
Portfolios · Template Designer**.

**Master Profiles → live views.** A user keeps one or more **Master Profiles** (`is_profile=1` rows
in `resume_master`) — the single place they fill their real data (personal info, experience,
projects, skills, plus metadata like role/seniority/target industry/companies/tags). A resume or
portfolio is a **view** (`career_views` table): it stores *no content*, only the profile it reads, a
template/theme, and a section config (order + per-section hidden). Rendering pulls the profile's
current content, so **editing a profile updates every view built from it**. There is no standalone
resume/portfolio flow anymore — the pre-profile `/career/resume`, `/career/portfolio` routes and
`ResumeBuilder.tsx`/`PortfolioBuilder.tsx` were unreachable from any nav link and have been removed
outright; profiles + views are the only model now.

- **Profile Selector** (`ProfileSelector.tsx`) — an IDE-workspace-style dropdown mounted on every
  page that operates on a profile (Generate, the profile editor, the view editor); rename/
  duplicate/archive/delete happen inline, no page nav needed. `activeProfileStore.ts` (localStorage)
  remembers the last-used profile across pages.
- **Profile Editor** — `ProfileEditor.tsx`, hosted as a full-screen modal (`ProfileEditorModal.tsx` +
  `profileEditorStore.ts`) rather than a route, so opening it never unmounts the host page. Reuses
  the resume section editor/preview/store; toolbar has Import, Enrich, Version history, Undo/Redo,
  Copilot. A collapsible **Profile Details** panel (`ProfileMetadataPanel.tsx`) edits the metadata
  fields above and autosaves via `PATCH /career/profiles/{id}/metadata`.
- **Profile import** (`ProfileImportDialog.tsx`) — from an existing resume/profile, pasted JSON (with
  per-section shape validation + human-readable mapping notes shown before saving), or freeform text
  the AI structures. Can create a new profile or import into an existing one (replace or append).
- **Profile enrichment** (`ProfileEnrichDialog.tsx`) — merges one *additional* document into an
  existing profile (distinct from import's replace/append): classifies each piece of new content as
  an addition, a duplicate (skipped), or a conflict (needs a decision) before writing anything, and
  snapshots the profile first so a bad merge is always recoverable.
- **Guided "+ Create New Profile" wizard** (`CreateProfileWizard.tsx`) — 5 methods (Manual / from a
  Resume / Describe-yourself / JSON / **From a job posting**, `POST /career/profiles/from-job`); the
  job-posting method builds a skills-seeded skeleton with empty experience/education fields — it
  never fabricates a candidate's background. The resume/JSON/text methods hand off to
  `ProfileImportDialog` rather than reimplementing import.
- **Generate tab** — pick a profile and a job (link, pasted description, freeform context, or JSON),
  optionally set a **target role/company** (pre-filled from the profile's metadata) to steer wording
  independently of the posting's own title/company, and get back a **new** tailored profile + resume
  — the source profile is untouched. Comes with a gap-analysis panel (fit score, matched/missing
  skills, ATS keywords, experience gap, recommendations) and, when the job implies something the
  profile genuinely lacks (e.g. Certifications), a **new proposed section** — under a strict
  no-fabrication rule (real content or an empty placeholder, never invented credentials).
  `POST /career/jobs/extract` separately pulls a structured breakdown (company, role, location,
  employment type, skills, responsibilities, benefits, salary, certs) out of a posting for preview +
  confirm before it's saved as a reusable job description.

Each view editor (`/career/view/{id}`) has the profile dropdown (switch data source) with an edit
pencil (opens the Profile Editor modal in place), a **template picker**, per-section show/hide +
reorder, a **live iframe preview** (the backend-rendered HTML, byte-identical to the export), and
export actions (HTML, PDF, DOCX, Markdown, public share link).

## Swipe Reader Module (`/swipe-reader`)

A reader first: open a PDF, Word (.docx), HTML, Markdown or text file and read it **rendered** (not as source), then
swipe through it as cards or turn it into an interactive workbook, with AI help while reading. Code:
`frontend/src/modules/swipe-pdf-reader/` (folder name kept from the PDF-only days). The old `/swipe-pdf-reader` and
`/swipepdfreader` addresses redirect here (`next.config.mjs`, query kept).

- **Screens live in the URL** (`SwipePdfReaderModule.tsx`): the library (no params; `?shelf=pdf|html` filters),
  `?add=paste` (paste a note, a page), `?doc=<id>` one document with `&mode=read` (default) | `swipe` (`&card=`) |
  `workbook` (`&wb=new|<id>`, `&chapter=`, `&from=&to=` to prefill a page range).
- **Library** (`components/library/`): every document on this device (IndexedDB `labninja-swipe-pdf`) merged with the
  caller's cloud library, newest-opened first, shelved Today / Yesterday / This week / This month / by month; grid or
  list (localStorage `swipe-reader.view`). Shelves: *PDF reader* = pdf + docx, *HTML reader* = html + md + txt + pasted
  notes (`utils/formats.ts`, `shelfOf`). *Files on this computer* (`LocalFolder.tsx`) lists the readable files of a
  folder the person picks (File System Access API: Chrome/Edge desktop only; hidden elsewhere), remembered in IndexedDB.
- **Opening a file** (`utils/fileImport.ts`) happens on the device for every format: pdf.js (pdf), mammoth (docx →
  HTML), `DOMParser` (html), a small Markdown section parser (md). Each gives text chunks (swipe deck, AI) plus the
  rendered source kept as the document's blob, so reading works offline. "This device | Cloud" decides whether a copy is
  also saved to the cloud library; a device-only document has *Save to cloud* later.
- **Read view** (`components/read/`): PDF = real pages drawn by pdf.js, lazily, with its text layer so text can be
  selected (`PdfPages.tsx`, CSS in `src/styles/swipe-reader.css`); html/docx = a sandboxed iframe (`SandboxedHtml.tsx`:
  `sandbox` without `allow-scripts` + a CSP meta, links open in a new tab; never relax this); md = react-markdown +
  remark-gfm (raw HTML ignored); txt = pre-wrapped text. Without a rendered source (a cloud PDF on another device, old
  documents) it shows the extracted text by page/section.
- **AI reading help** (`ReaderAiPanel.tsx`): explain / simplify / summarize / key points / ask, on the selection, the PDF
  page in view or the whole document. `POST /api/pdf/ai/assist`.
- **Interactive workbook** (`components/workbook/`): pick the whole document, one page/part or a range, add your own
  instructions; ONE call plans the outline (`/api/pdf/ai/workbook/outline`, every chapter pending) and each chapter is
  written only when opened (`/workbook/section`, one call, never a loop). Reuses the AI LMS workbook prompts
  (`workbookGen.ts` / `workbook_gen.py`) and chapter components (`ChapterView` etc. take an optional `explain`).
  Workbooks and answers are kept on the device (IndexedDB `labninja-swipe-reader`, `utils/readerStore.ts`).
- **Server twins** (stateless AI + the cloud library): `backend/modules/swipe_pdf_reader/` (`reader_ai.py`,
  `cloud_import.py`, `router.py`, `db.py`) ↔ `frontend/fe-apis/pdf/` (`readerAi.ts`, `importDoc.ts`, `aiHandlers.ts`,
  `schema.ts`). Prompts, limits and error texts byte-identical: `python3 backend/tests/reader_ai_test.py` diffs both.
  `POST /api/pdf/import` stores a document the browser already read (any format; `format`, `raw_content` columns).
  **Cloud documents are per user** since 2026-12-06 (`owner_id`; rows from before stay visible to everyone).
- Card deck (unchanged): swipe navigation, bookmarks, progress, search, storage manager.

## SwipeLearn Module (`/swipe-learn`)

A swipeable micro-learning feed (Python, CV, Finance, AI, Interview Prep, Quiz, plus user-added topics). Cards and
progress live in the browser; the only backend piece is the optional "write cards with the Config model" endpoint
below, which has a twin in both modes.

- **Screens live in the URL**: `?topic=<id>` (`mixed` = every topic), `?tab=scroll` (the same cards as a vertical
  feed), `?tab=saved`. The old `?tab=mixed` is rewritten to `?tab=scroll&topic=mixed`.
- **Generation on demand** (`services/geminiService.ts`): one AI call returns a batch of 1-10 cards (type, count,
  level and a free-text focus from the Generate sheet; "Quiz me on this" writes questions about one card). Which AI
  (`resolveGemini`): (1) SwipeLearn's own Gemini key (its Settings sheet) -> the browser calls Gemini directly;
  (2) logged in -> `POST /swipe-learn/generate` runs the model chosen in **Config** (any provider, or the server's
  `.env` default) through the shared AI layer; (3) a guest with a Gemini key on the Config page -> direct Gemini;
  otherwise the UI offers "Log in" / "Add a key in Config" / "Add a Gemini key" (`components/NoAiKeyActions.tsx`).
- **Endpoint twins**: `backend/modules/swipe_learn/` (router + `prompt.py`) <-> `frontend/fe-apis/swipeLearn/` +
  `src/app/api/swipe-learn/generate`. The prompt is `services/cardPrompt.ts` (pure, shared by the browser path and
  fe-apis) <-> `prompt.py`: normalization and every prompt string are byte-identical, so change both. The server only
  builds the prompt and returns the raw answer (`{text, model}`); the browser parses it with the same code for every
  path. No key -> 400 with "No API key configured..." (the client turns it into an "Add a key in Config" prompt).
- **No repeats**: each batch gets random "angles" (`CARD_ANGLES`) and a seed picked by the client (sent in the request
  so both prompt builders stay deterministic), up to 150 deck titles (newest first) as "already covered", and a
  near-duplicate title check (`TitleIndex`: word-set overlap); dropped repeats are replaced in up to two more rounds.
  Errors are typed (`no-key`, `no-config-key`, `auth`, `quota`, `model`, ...) and shown with a Config/Settings/Retry
  action; there is no offline filler card.
- **State** (IndexedDB `labninja-swipe-learn`, `swipeLearnDb.ts`): generated cards, saved ids, custom topics, and
  `feedState.seenIds` (cards already swiped, any topic). A deck is "this topic's cards not in seenIds", so new cards
  can be inserted anywhere without shifting anyone's place. Generated cards lead their deck, newest batch first.
- Styles: the module's own `swipe-learn.css` (plain CSS on the theme tokens); `check:tailwind` covers the folder.

## AI memory and web research

Two small shared services any module can use. Both need a login and both exist in FastAPI mode
(`backend/modules/{memory,research}/`) and nextjs-api mode (`frontend/fe-apis/{memory,research}/`, routes under
`src/app/api/{memory,research}`).

- **AI memory** (`/memory`): short facts about how a person learns, stored per user in `ai_memory` (`module`, `topic`,
  `kind` = interest / struggle / mastered / preference, `fact`, `weight`, `hits`). Seeing a fact again strengthens it;
  weights fade with a 30-day half-life and the weakest are dropped past 200 per module. `POST /memory/events` records,
  `GET /memory[?module=]` lists, `GET /memory/lines` gives prompt-ready lines (for AI calls the browser makes itself),
  `DELETE /memory/{id}` and `DELETE /memory[?module=]` forget. Rows belong to one user; another user gets 404/empty.
  Viewable and deletable in **Config → AI memory**. Never holds API keys.
  - *Writes*: SwipeLearn (card saved = interest, quiz answered wrong = struggle, "Quiz me" = interest) via
    `memoryService.remember()`; Daily Session (a 1-2 star rating = struggle, 4-5 = mastered) on the server in
    `PATCH /questions/{id}/performance`.
  - *Reads*: the SwipeLearn generate endpoint and the Daily Session question generator add a "What you know about this
    learner" block. The browser's direct-to-Gemini SwipeLearn path fetches the lines with `GET /memory/lines`.
- **Web research** (`POST /research/search {query, fetch?}`): read-only. Searches DuckDuckGo's HTML endpoint (no key;
  retried once and cached for 15 minutes because it throttles bursts), fetches the top pages and returns
  `{title, url, snippet, text}`. It never logs in, submits forms or runs scripts. Because it fetches URLs for users,
  every request is SSRF-guarded: http(s) only, no credentials, the host must resolve to public addresses only (IPv4
  private/loopback/link-local/CGNAT, IPv6 non-global, mapped, 6to4 and Teredo are refused), each redirect re-checked,
  8 s and 400 KB caps. A page that fails keeps its search snippet.
  - *Used by*: SwipeLearn "What's new" batches. The server researches the deck's topic, puts the pages in the prompt as
    untrusted sources, and each card's `source` must be a URL it actually fetched (shown as "Source: host" on the card).
- Known limits: the search endpoint is an unofficial HTML page and can change or block; DNS is resolved once for the
  check and again by the fetch (a rebinding window, mitigated by the read-only, login-only, capped design).

## Data sync across devices (SQLite <-> Neon)

Every server keeps the same data: Vercel (what the phone app and the browser load), `next dev` on a laptop, and the
FastAPI backend. Each one works on its own SQLite file; **Neon holds the current copy** of each file, one row per
database in `sqlite_snapshots` (`lab_ninja`, `career_studio`). Code: `frontend/src/lib/server/neonSync.ts` and its
Python twin `backend/modules/common/neon_sync.py` (same table, same rules).

| When | What a server does |
| --- | --- |
| Read (`withNeonRead`, FastAPI: any GET) | Pulls Neon's copy first if another server pushed since (checked at most every 1.5 s). |
| Write (`withNeonSync`, FastAPI: any non-GET) | Pulls, runs the request, pushes with a compare-and-set on `updated_at`. If another server pushed in between, it takes that copy and runs the request again (up to 6 times, with jittered backoff); if it still loses, the request is queued, never dropped. |
| Neon unreachable | The write is applied to the local file and its request (method, URL, headers, body) is queued in the state file. Once Neon answers: if nobody pushed meanwhile, the file goes up as is; otherwise the server takes Neon's copy and re-sends the queued requests on top, in order. A laptop retries every 15 s while idle; a Vercel instance on its next request. |
| File changed outside the app (git pull/checkout of the tracked DB, sqlite3 CLI) | Detected by size + mtime. The file is copied to `backend/data/backups/`, then Neon's copy replaces it (it is never pushed over newer data). |
| Two servers on one file (next dev + FastAPI locally) | A lock directory next to the DB (`<db>.sqlite3.lock.d`, owner pid; a dead owner's lock is broken) is held for every pull and every write + push, so one server never pulls over another's unpushed write. Writes made by this process's own running requests are never taken for an outside change. |
| Nothing new | A push is skipped when the file's bytes equal what Neon holds (sha1 in the state file), and a pull that would write identical bytes writes nothing, so idle servers don't move Neon's version. |

**Turning it on.** It runs wherever `DATABASE_URL` (the Neon connection string, the same one Vercel uses) is set:
Vercel, and now local dev too. Put it in `frontend/.env.local` (nextjs-api mode) and/or `backend/.env` (FastAPI). The
**first** sync on a machine takes Neon's copy: the local file is backed up to `backend/data/backups/<db>-<time>-first-sync.sqlite3`
first. If that local file had data Neon lacks and you want the local copy to win instead, push it once by hand
(`uv run python scripts/db_backup.py push`, or Admin > DB > Push) before turning sync on.
It stays off for test copies (`LABNINJA_DB_DIR` / `LABNINJA_TEST_DB_PATH` / `CAREER_STUDIO_DB_PATH` without
`LABNINJA_SYNC_REMOTE_DIR`) and everywhere with `LABNINJA_NEON_SYNC=off`.

**Inspecting it.** `cd frontend && npm run sync:status` shows, per database and per server kind, the Neon version
held, the last sync, the last error, and the queue (`-- --details` lists each queued or refused request;
`-- --requeue-failed` puts refused ones back on the queue). State files: `backend/data/<db>.sqlite3.sync.json`
(Next.js) and `.sync-py.json` (FastAPI); gitignored, they hold the login tokens of queued requests. A queued request
the server refuses on replay (4xx, e.g. an expired login after 30 days, or a record deleted meanwhile) moves to
"refused" and is not retried on its own.

**Tests:** `backend/tests/neon_sync_e2e.sh` (two `next dev` servers + the Python middleware on a folder remote:
visibility both ways, 20 and 80 simultaneous writes, offline queue and replay, an external edit, Python/Next.js
convergence) and `backend/tests/lms_question_topics_e2e.sh` (FastAPI and a Next.js server sharing one file, a second
Next.js server as the phone). Both need a Python with the backend's deps (`PYTHON=...`, default `uv run python`).

**Testing it without Neon.** `LABNINJA_SYNC_REMOTE_DIR=<folder>` replaces Neon with a folder (`<db>.sqlite3` +
`<db>.version`); an `OFFLINE` file in it (or `OFFLINE-<LABNINJA_SYNC_TAG>`, per server) simulates a lost connection.
Run two `next dev` servers (and/or the FastAPI app) with their own `LABNINJA_DB_DIR` copies and the same folder. Checked
2026-11-23: two Next.js servers and the Python middleware, 20/80/30 simultaneous writes (none lost or doubled), offline
writes on either side replayed exactly once, external edits backed up and not pushed.

**Limits.** The unit is the whole file, so two servers' writes never merge row by row: they are serialized through
Neon. A write queued while offline is re-applied *after* edits that reached Neon meanwhile, so if both changed the same
field, the offline one lands last. `GET /api/push/sweep` (unused) is not wrapped: a replay would re-send notifications.

### Turso as the shared SQLite store

Set server-only `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` to use a Turso **libSQL** database as the shared snapshot store. With these settings, both API modes use Turso in place of Neon. Next.js uses `@libsql/client` and FastAPI uses Turso's SQL-over-HTTP API. SQLite stays local to each server, with compressed copies and compare-and-set versions stored in Turso.

1. Drain the existing sync queues and pause writes while taking the latest SQLite backups for `lab_ninja` and `career_studio`.
2. From `frontend/`, with the Turso variables exported, run `node scripts/seed-turso.mjs lab_ninja /path/to/lab_ninja.sqlite3` and `node scripts/seed-turso.mjs career_studio /path/to/career_studio.sqlite3`. Each command only creates a missing snapshot.
3. Set the same Turso variables and `LABNINJA_JWT_SECRET` on the servers that share these accounts, then restart them together. Use fresh databases and credentials when testing a separate environment.

With Turso enabled, sign-up, sign-in, approval and password changes require a confirmed shared database. If Turso is unavailable, these operations return an error so the user can retry. Other areas keep their existing sync behavior. The store transfers whole SQLite files, so larger databases will take longer to read and write.

### Reconciling an older Neon snapshot with Turso and local SQLite

LabNinja production runs Next.js on Vercel. The Vercel server processes requests against SQLite in `/tmp`, and Turso stores the versioned shared snapshots for `lab_ninja` and `career_studio`. Check `/api/health` on the production domain for the active backend. Neon holds the older snapshots used as a recovery source during the Turso migration.

The Python commands target Neon's `sqlite_snapshots` table using `NEON_DATABASE_URL` or `DATABASE_URL`. From `backend/`, with the connection string set in the shell:

```bash
# Export and record the Neon version
uv run python scripts/neon-to-sqlite.py --db lab_ninja --out data/backups/neon-source.sqlite3

# Stage a candidate with missing rows added to a copy of local SQLite
uv run python scripts/neon-to-sqlite.py --db lab_ninja \
  --merge-into data/lab_ninja.sqlite3 --out data/backups/merge-candidate.sqlite3

# After review, publish the candidate back to Neon
uv run python scripts/sqlite-to-neon.py --db lab_ninja \
  --file data/backups/merge-candidate.sqlite3 --if-version 'VERSION FROM EXPORT'
```

Both commands also accept `--db career_studio`. To create a missing Neon snapshot, use `--if-missing` in place of `--if-version`. The upload backs up the previous Neon snapshot and checks the version again when it writes. To apply an additive merge with account rows that have already been reviewed, use the reconciliation script described below.

1. Export the Neon `sqlite_snapshots` rows and the Turso `labninja_snapshots` database. Decode each relevant row into a standalone SQLite file. Turso's `data` is gzip-compressed. Save the Turso version and back up the local file before changing it.
2. Stage a separate candidate for each destination. Use `python3 backend/scripts/reconcile_sqlite.py NEON.sqlite3 DESTINATION.sqlite3 CANDIDATE.sqlite3`. Review the per-table counts. The script inserts missing rows into a copy, retains existing destination values, and reports ambiguous identity, schema, and uniqueness conflicts.
3. Resolve identities before moving dependent rows. Match accounts by normalized email and assign fresh IDs when the same integer belongs to a different account. Apply the mapping to their profile and progress rows. Stage recovered signups as pending. Use `--include-reviewed-auth` after reviewing those account changes. For certificates, match the company and serial number and review any disagreement in holder or issue details before replacing anything.
4. Check SQLite integrity and foreign keys. Compare row counts and verify that the candidate still contains every original destination row. Keep the original files and the conflict evidence in the ignored `backend/data/backups/` directory.
5. Publish the production candidate to Turso only if its stored version still matches the exported version. If another write advanced it, export again and rebuild the candidate. Download the committed snapshot and verify its version and contents. With local writers stopped, install the verified local candidate after checking that the local input still matches its backup.

## Vercel Deployment & Backend Modes

The application can be deployed freely on Vercel as a self-contained Next.js application or run connected to the FastAPI backend:

- **Nextjs-api mode (`NEXT_PUBLIC_BACKEND_MODE=Nextjs-api`)**:
  - Automatically routes API calls to Next.js serverless route handlers under `src/app/api/...` and relative URLs (`/api/...`).
  - Allows hosting the frontend freely on Vercel with zero external server dependencies.
- **FastAPI mode (`NEXT_PUBLIC_API_URL=http://localhost:8082`)**:
  - Connects to the FastAPI Python server running on port 8082.
- **Vercel Monorepo Settings**:
  - Includes root `package.json` with Node 20/22 engine declaration and root `vercel.json` / `frontend/vercel.json` routing.

The LaTeX to CV editor is available in **Career Studio → Resumes**. It accepts LaTeX, structured JSON, or form input and can save the CV contents as a Career Studio profile. In local Next.js development, run FastAPI alongside Next.js for conversion and use the same `LABNINJA_JWT_SECRET` in both processes. On Vercel, the hosted converter uses the project's `LABNINJA_JWT_SECRET`.

### Agent Guide: Building and Deploying to Vercel

> [!IMPORTANT]
> **Vercel Project Setup:**
> - **Project Name:** `labs-ninja`
> - **Production URL:** `https://labs-ninja.vercel.app`
> - **Vercel Production Branch:** `deployments`
> - **Vercel Root Directory:** Configured to `frontend` in Vercel project settings.

#### 1. Local Build Verification
Before deploying, always verify that the Next.js frontend builds without errors:
```bash
cd frontend
npm run build
cd ..
```
*Tip: If there are TypeScript or Webpack errors, fix them before attempting any deployment.*

#### 2. How to Deploy to Production (Recommended: Git Push)
Because Vercel is connected to GitHub and monitors the `deployments` branch for production (with **Root Directory** set to `frontend`, using `frontend/vercel.json`):
```bash
# 1. Push development and merge into main
git push origin development
git checkout main
git pull origin main
git merge development --no-edit
git push origin main

# 2. Switch to deployments branch, merge main, and push to trigger Vercel prod deploy
git checkout deployments
git pull origin deployments
git merge main --no-edit
git push origin deployments

# 3. Switch back immediately to your working branch (e.g., development)
git checkout development
```
*Vercel will automatically trigger a production build from GitHub and update `https://labs-ninja.vercel.app`.*

#### 3. Why `vercel --prod` CLI Fails (Do Not Use CLI Directly)
> [!WARNING]
> Do **not** run `npx vercel --prod` from either `frontend/` or the monorepo root:
> - Running from `frontend/` uploads `frontend/` as the root, and Vercel's **Root Directory = `frontend`** setting then looks for `frontend/frontend` and fails (`The specified Root Directory "frontend" does not exist`).
> - Running from the monorepo root uses root `vercel.json` (`installCommand: "npm install && cd frontend && npm install"`), which fails after Vercel has already entered `frontend/`.
> Always deploy by pushing to the `deployments` branch on GitHub (or trigger a redeploy in the Vercel dashboard).

#### 4. Critical Serverless & Vercel Runtime Rules
- **Filesystem is Read-Only:** Vercel functions cannot write to project directories. Use `/tmp/` for temporary files, uploaded PDFs (`/tmp/pdf_uploads`), and SQLite DB copies (`/tmp/lab_ninja.sqlite3`).
- **No DOM Workers in Serverless:** When running libraries like `pdfjs-dist` in serverless route handlers (`/api/pdf/upload`), do not instantiate browser Web Workers. Use in-memory worker loading (`import('pdfjs-dist/legacy/build/pdf.worker.mjs')`) so `pdf.js` operates inline without missing file errors.
- **Preserve Working Trees for Multi-Agent Work:** Other autonomous agents may be actively coding on other branches (such as `AI-to-do`). Never commit, stash, or reset unstaged changes in unrelated modules (`modules/ai_todo/`, etc.). Always return the repository to the user's active branch when finishing a deployment task.


Resume views additionally get an **AI Analyze** panel (ATS + dimension scores + fixes,
optional job-description input) and a **Tailor to a Job** drawer (`ViewTailorPanel.tsx`): previews a
per-section before/after diff against a saved job description, applied either **in place** (with an
automatic safety checkpoint) or as a **new tailored profile + view** (original untouched).

**Template Designer** (`TemplateDesigner.tsx`) — a visual-knob editor (font, accent, header/heading
style, density for resumes; background pattern for portfolios) with a live iframe preview
(`templatePreview.ts` mirrors `render.py` client-side) over user-owned, CRUD-able templates
(`templates_router.py` / `templates_db.py`). Built-in presets (`template_presets.py`) seed each
user's library on first visit — so they're editable/deletable like any custom template — and stay as
a code fallback so rendering never breaks when a template is missing.

**Portfolio Maker** in Career Studio turns a reusable profile into a professional website.
The flagship **Modern3D** template is a live Three.js world: scrolling flies a camera through
the sections that contain content, while project images appear on 3D objects and in an
inspectable gallery. GSAP animates the hero entrance; visitors can also explore the scene
with orbit controls. Creators choose a scene environment (Nebula, Cybergrid, or Studio),
accent, content order, and visibility in `/career/view/{viewId}`. The choice is saved in the
view and carried into the published snapshot. The **Visionary** template is a second live
Three.js experience. Eight CSS-based templates cover simpler portfolio needs.

`PortfolioWidgetsView.tsx` renders the same live template in the editor preview and the public
`/p/{slug}` page. The portfolio draws hero, about, skills, projects, experience, and contact
content from the linked profile. The editor includes AI analysis, publishing, history, and
testimonial moderation. Published pages support recommendations and a print layout. Server
HTML/PDF export is a static, print-safe rendition of the portfolio; WebGL and GSAP run only
in the live browser experience. See the [Career Studio module guide](frontend/src/modules/career-studio/README.md)
for the data flow and template paths.

It owns a **separate SQLite database** (`backend/data/career_studio.sqlite3`, raw
`sqlite3` — no ORM) so the module is lift-and-shift portable; see
`backend/modules/career_studio/ARCHITECTURE_NOTES.md` for the extraction guide and the full
"spec-vs-repo" translation table. It's **login-required** (mirrors the `todo` module's auth +
per-user scoping via `Depends(get_current_user_id)`); there's no guest/local-IndexedDB mode yet.

### Spec vs. reality (what we changed from the original spec)

The module was specced against a generic stack; we translated its intent to this repo's real
conventions. Full backend-focused version in `career_studio/ARCHITECTURE_NOTES.md`.

| # | Original spec assumed | Reality of this app | What we built |
|---|---|---|---|
| 1 | React Router, `routes.tsx`, `RouteObject[]` | Next.js 15 App Router (file-based) | Pages under `src/app/career/**/page.tsx` |
| 2 | SQLAlchemy ORM + repositories | Raw `sqlite3`, `schema.register(cursor)` + hand CRUD | Raw sqlite3 in `db.py`/`versions.py`/`analysis_db.py` |
| 3 | Separate `career_studio.db` (new engine) | Single shared `lab_ninja.sqlite3` | Kept it separate — `career_studio.sqlite3`, own `init_career_db()` |
| 4 | `/api/v1/career/` global prefix | No global prefix; each module owns its path | Router `prefix="/career"` |
| 5 | Zustand/Redux + React Query everywhere | Plain `useState`/`useEffect`, no store | Added Zustand (new dep) for builder state only |
| 6 | shadcn / MUI kit | Custom Tailwind tokens + Heroicons | Reused `bg-card`/`text-foreground`/`AppIcon` |
| 7 | `registerConfigSection()` registry | Monolithic Config page, no registry | Reuse `settingsService` values directly |
| 8 | New `<CopilotSidebar>` + `useCopilot()` | `LabCopilot` shell; `TodoCopilot` is the wired one | `CareerCopilot` reuses the shell → `/career/copilot/ask` |
| 9 | `{ data, meta }` envelope | Raw JSON objects | Raw JSON (`{"resume":…}`, bare arrays) |
| 10 | Provider registry reading keys from DB | Keys ride per-request via `AISettings`, never stored | Request models subclass `AISettings` |
| 11 | `get_current_user` + admin roles | JWT `get_current_user_id` | Mirrored `todo` (user_id scoping). App-wide admin roles exist now (see the Admin portal section above), but they're a separate concern — Career Studio data has no role-based access of its own; every resource is still strictly owner-only. |
| 12 | Autosave every 1.5s → new immutable version | Mutable rows are the idiom | Mutable draft autosave; immutable checkpoints on demand |
| 13 | Own axios client with `/career` prefix | Shared `apiFetch`/`apiJson` (auto-attaches JWT) | Reused `apiFetch` — no new HTTP client |
| 14 | `bleach` / `DOMPurify` for HTML | Not installed | Renderer + public page escape all user content (`html.escape` server-side, React text nodes client-side); no raw-HTML injection, so a sanitizer isn't needed yet |
| 15 | PDF export (WeasyPrint/headless Chrome) | Neither installed | Shipped via **xhtml2pdf** (pure-python, no system deps) for server PDFs, plus browser print + HTML download — user picks per-export |
| 16 | Build all 10 phases at once | — | Scoped to the resume vertical slice; rest is a roadmap |

### Backend layout (`backend/modules/career_studio/`)

| File | Responsibility |
|---|---|
| `router.py` | `/career` resume CRUD, sections, versioning (snapshot/clone/branch/restore), template selection, import, and **resume export** (`/export?format=html\|pdf`). |
| `portfolio_router.py` | `/career/portfolios` CRUD, widgets, versioning, **publish/unpublish + export**, and the **unauthenticated `public_router`** (`/career/public/portfolios/{slug}`). Portfolio analyzer lives in `analysis_router.py`. |
| `tailor_router.py` | Saved job descriptions CRUD (`/career/jobs`) + JD-driven resume **tailoring** (`/tailor` preview, `/tailor/apply` in-place or new-copy). |
| `views_router.py` / `views_db.py` | **Master Profiles** (`/career/profiles`: CRUD, duplicate/archive/unarchive, metadata, import/import-preview, enrich/enrich-preview, `from-job`) + live **views** (`/career/views`: CRUD, export, publish, analyze, tailor/tailor-apply) + **Generate** (`/career/generate/resume`) + job extraction (`/career/jobs/extract`). Live section reconciliation against the profile; `resolved_to_widgets()` maps profile sections → portfolio widgets. |
| `templates_router.py` / `templates_db.py` / `template_presets.py` | `/career/templates` CRUD (+ duplicate) over user-owned Template Designer specs; `template_presets.py` seeds the built-in presets into each user's library on first visit and doubles as a code fallback. |
| `analysis_router.py` | `/career` AI resume + portfolio analyzers, streamed section rewrite, and copilot ask. |
| `render.py` | Standalone HTML renderer for resume templates + portfolio layouts, shared by browser-print / HTML-download / server-PDF; `html_to_pdf()` via xhtml2pdf. |
| `db.py` / `versions.py` / `portfolio_db.py` / `portfolio_versions.py` / `analysis_db.py` / `jobs_db.py` / `publish_db.py` | Raw-sqlite CRUD against the separate DB (resume + portfolio + jobs + published snapshots); immutable version snapshots; analysis + `ai_runs` audit log. |
| `schema.py` | `register(cursor)` DDL (called by `db.init_career_db()`, **not** `common/db.py`). Now also creates `job_descriptions` + `portfolio_published` and adds the `template_key` columns. |
| `prompt_builder.py` / `llm.py` / `ai_runs.py` | Pure prompts (analyze / rewrite / copilot / import / **tailor**); thin wrapper over `common.ai_client`; per-call audit timer. |

Frontend service is `frontend/src/lib/services/careerService.ts` (reuses `apiFetch` + the AI-settings
helpers), Zustand store `frontend/src/modules/career/store/resumeStore.ts`, components under
`frontend/src/modules/career/`, pages under `frontend/src/app/career/`. See that module's `README.md`.

### Integration points (only existing files touched, all tagged `CAREER STUDIO INTEGRATION`)
A few lines in `backend/main.py` (include the seven routers — resume, analysis, portfolio, the
unauthenticated portfolio `public_router`, `tailor_router`, `views_router`, and `templates_router` —
plus `init_career_db()` in the lifespan) and one collapsible menu/submenu in
`frontend/src/modules/common/Sidebar.tsx`. The public share page lives at
`frontend/src/app/p/[slug]/page.tsx`. Everything else is new files. Backend gains one dependency:
**`xhtml2pdf`** (pure-python HTML→PDF).

### Recently added (2026-08-05)
Two batches landed on the same day: a profile-driven rebuild, then a follow-up pass that made
profiles the primary workflow rather than an editor accessory.

- **Profile-driven rebuild:** one or more **Master Profiles** hold reusable data; resumes and
  portfolios are **live, template-driven views** over a chosen profile (edit the profile → every
  view updates). New tabbed `/career` shell, a profile dropdown + edit-pencil and section
  show/hide/reorder per view, and an iframe live preview that is byte-identical to the export.
  Backend: `career_views` table, `is_profile` flag, `views_router.py` / `views_db.py`. The earlier
  unified dashboard (`CareerDashboard.tsx`) was superseded by the tabs, and the pre-profile
  standalone resume/portfolio builders were later removed once nothing linked to them.
- **Profile Selector, wizard, import, and enrichment**: `ProfileSelector.tsx` (inline rename/
  duplicate/archive/delete, no nav) plus a guided 5-method **create-profile wizard**
  (`CreateProfileWizard.tsx`, including a skills-only skeleton from a job posting), a hardened
  **import** dialog (resume/JSON/AI-structured text, with per-section validation + mapping notes),
  and a separate **enrichment** flow (`ProfileEnrichDialog.tsx`) that classifies incoming content as
  addition/duplicate/conflict before merging, with an automatic snapshot first.
- **Profile metadata** (`origin`, `primary_role`, `experience_level`, `target_industry`,
  `target_roles`/`target_companies`/`tags`, `confidence_score`, `last_used_at`) — editable via a
  collapsible **Profile Details** panel, and used to pre-fill and steer the Generate tab.
- **Generate tab**: one-step "tailor my profile to this job" (link/description/context/JSON) →
  a new tailored profile + resume, a gap-analysis panel (fit score, matched/missing skills, ATS
  keywords, recommendations), and JD-driven **new-section proposals** under a strict
  no-fabrication rule. Structured job extraction (`POST /career/jobs/extract`) previews a parsed
  breakdown of a posting before it's saved.
- **Unsaved-changes guard**: switching profiles or navigating away mid-autosave-debounce now prompts
  Save/Discard/Cancel; covers the Profile Editor's own controls and browser-level unload, not
  arbitrary Header/Sidebar nav clicks.
- **Template Designer**: a visual-knob editor over user-owned, CRUD-able resume/portfolio templates
  with a live preview and built-in presets that seed each user's library.
- **Job-Description tailoring** (view-scoped): `job_descriptions` entity, `/career/jobs` CRUD, and
  `/career/views/{id}/tailor` (preview) + `/tailor/apply` (in-place with auto-checkpoint, or a new
  tailored profile + view).
- **Resume templates + export** (HTML / browser-PDF / server-PDF) via a shared `render.py`.
- **Portfolio publishing** to a public `/p/{slug}` page (frozen snapshot, view counter, unpublish) +
  HTML/PDF export + layout templates + **4 visual style templates** (Minimal, Isometric 3D-pattern,
  Aurora, Blueprint).
- **Bug fixes**: streamed section rewrite now works for **all** providers (not just Gemini/Vertex/
  Ollama — `stream_ai_text` falls back to a blocking call); the analyzer UI finally has a
  **job-description input**; undo/redo no longer desyncs after add/delete/restore (history clears on
  structural changes); a `gap_analysis` field missing from the LLM's response no longer crashes the
  Generate tab (defaults added); plus small cleanups (dead `useState` initializer, reorder guard).

**Explicitly excluded per user instruction:** AI Interview mode. **Deferred, not built:**
multi-document import + enrichment across more than one extra document at a time (today's
enrichment flow merges one document at a time), a real automated test suite for this module (or the
repo generally — see "Working style" in this file's header), wiring the create-profile wizard into
`ProfileSelector`'s own quick-create shortcut (kept as a fast blank-create path), and role/tag badges
on `ProfileSelector` rows (skipped over layout risk).

### Roadmap (not built yet)
Cover letters, GitHub/LinkedIn sync, per-user public username hosting (`/u/{username}`), comments,
analytics dashboards, a template marketplace (sharing/browsing other users' designed templates —
today's Template Designer library is per-user only), richer resume templates (two-column), and
finer-grained multi-document profile enrichment (dedup + conflict resolution across more than one
document per merge). HTML sanitization (`bleach`/DOMPurify) is still worth adding **before** any
feature that renders raw user-authored HTML — today all rendered content is escaped/text-only.


## Android app (Capacitor shell: closed-app reminders + FCM push)

Everything native lives in **`app/`**: the Android project (`app/android/`), `app/capacitor.config.ts`
(`server.url`; `CAP_SERVER_URL` overrides it), `app/native-shell/`, its own `package.json` (Capacitor CLI, Android and the
three plugins) and **`app/install_app.sh`**. The app is a thin WebView around the deployed site, so the web code stays the
single source of truth. See `app/README.md` for the day-to-day commands.

- **Install / update from a Mac:** `./app/install_app.sh` checks the toolchain (Homebrew, Node, JDK 17+, adb, Android SDK),
  finds the phone over adb, compares a fingerprint of the app files + site URL with the last install and only rebuilds when
  something changed, then installs, grants the notification and exact-alarm permissions and launches it. Flags: `--local`
  (app loads the Mac's dev server), `--url`, `--check` (report only), `--force`, `--clean`, `--yes`, `--no-launch`.
- **Install app (Settings → Install app, `?section=install`; also a row in the phone menu):** `src/modules/config/InstallSection.tsx`
  + `src/lib/pwa/installApp.ts`. It reads the device: Android gets the APK first, a computer gets the web app first (plus the
  APK with a copy-link button), an iPhone only gets Add to Home Screen, and inside the Android app it just says so (a WebView
  can't download, so updates go through Chrome). The APK is served from `frontend/public/downloads/labninja.apk`, written by
  `./app/install_app.sh --publish` (builds for the production URL without a phone, with `labninja-apk.json` beside it); a
  missing JSON shows "not published yet". `NEXT_PUBLIC_ANDROID_APK_URL` points the button elsewhere (a release page or
  bucket) if the 6 MB binary should stay out of git. The web-app Install button uses the browser's `beforeinstallprompt`,
  which the root layout's inline script keeps (`window.__labninjaInstallPrompt`) in case it fires before React loads; the
  event is not cancelled, so the browser's own install UI is unchanged.
- **The web half stays in `frontend/src/lib/reminders/`** (`nativeReminders.ts`, `nativePush.ts`, `reminderEngine.ts`) because
  Next/Vercel bundle it; it imports `@capacitor/core` + the two plugins, which therefore remain `frontend/` dependencies.
  Do not move it into `app/`: the Vercel root is `frontend/`.
- **Reminders with the app closed, no server/cron:** `nativeReminders.ts` registers every task's `remind_at` as an exact OS
  alarm (`@capacitor/local-notifications`) and mirrors the task list; `reminderEngine.ts` calls it on every task change.
  `sendNativeTestNotification` backs the two test buttons in the Alerts sheet ("Test app notification" = in-app card + a phone
  notification 5 s later; "Test alert (browser)" = web paths only). Android 12+ needs "Alarms & reminders" (the script allows it).
  **Since scheduler v2 (2026-11-28) the app's own plugin takes task reminders** (`LabNinjaScheduler.syncTasks`, keys
  `task:<id>@<remind_at>`, same store as the Scheduler's jobs; `status().version >= 2` tells the web side, older APKs keep the
  local-notifications path and the first v2 sync cancels those alarms). Why: reminders were late. Every alarm is now
  `setAlarmClock` (Doze and makers' battery savers hold back `setExactAndAllowWhileIdle`, never an alarm clock), the manifest
  has `USE_EXACT_ALARM` (granted at install on 13+, Android 14 denies `SCHEDULE_EXACT_ALARM` by default), and `TaskRefresh.java`
  re-fetches `/todo/tasks/tree` with the stored token about every 20 minutes (an allow-while-idle alarm), so a reminder set on
  another device rings without opening the app. Its rule must match `buildTaskJobs` in `nativeReminders.ts`. The Reminders card
  shows "Allow in background" while battery optimisation is on (`requestBatteryExemption`); the install script turns it off.
- **FCM push (app closed):** `nativePush.ts` registers the device token (`POST /api/push/fcm-token`, login required, table
  `fcm_tokens`); `src/lib/server/fcm.ts` sends with `firebase-admin` (`POST /api/push/fcm-test`). Needs
  `app/android/app/google-services.json` (Firebase console, Android app id `com.labsninja.app`) **and** the server env
  `FIREBASE_SERVICE_ACCOUNT` (service-account JSON on one line). Without `google-services.json` `MainActivity` leaves FCM off
  (it adds a `LabNinjaFcm` user-agent token only when Firebase is configured, and `nativePush.ts` checks it): calling
  `register()` without Firebase crashes the whole app natively.
- **Microphone (voice input in the WebView):** the manifest declares `RECORD_AUDIO` + `MODIFY_AUDIO_SETTINGS` and a
  `<queries>` entry for `android.speech.RecognitionService`. A page's `getUserMedia`/`SpeechRecognition` goes through
  Capacitor's `BridgeWebChromeClient.onPermissionRequest`, which asks Android at runtime; without the declaration Android
  refuses silently and Settings shows no Microphone switch. The install script pre-grants it. The voice hooks
  (`useVoiceNote`, `useVoiceInput`) end the session themselves after an error or a stop, because the WebView may never send
  the recognizer's `end`. Their texts come from `components/voice/micPermission.ts` (in the app they point to Android
  Settings, not browser site settings).
- **To-Do Scheduler with the app closed:** the native `LabNinjaScheduler` plugin lives in
  `app/android/.../scheduler/`.
  - `sync()` takes the runs the web side computed, plus the login token, the AI settings and the API base. It keeps
    them in SharedPreferences, which are excluded from backups (`res/xml/backup_rules.xml`,
    `data_extraction_rules.xml`), and sets one exact alarm per run.
  - A reminder alarm shows a notification. An AI-job alarm POSTs `/todo/schedules/{id}/run` from the phone (`goAsync`,
    at most about 50 s) and shows the AI's answer.
    - On failure, offline, or with no token, the notification links to `…&run_now=<occurrence>`, which runs it in the
      app.
    - A 401 asks you to sign in again.
  - Tapping a notification opens `origin + href` (MainActivity, extra `labninja_href`; only paths starting with `/`).
  - Alarms are re-armed after a reboot or app update, and when exact-alarm permission is granted.
  - Limits:
    - The phone only knows the runs it was last given, so open the app at least every three weeks.
    - Login tokens expire after 30 days.
    - When an alarm fires in Doze, Android allows only about 10 s of network, so a slow AI call can end in the
      "tap to run it now" fallback.
- In a normal browser all of this is a no-op; the web-push (VAPID) path in `notifications.ts` is unchanged.
- Safe areas: the WebView is edge-to-edge, so `.app-header` and `body` offset by `env(safe-area-inset-top)` (`tailwind.css`).
