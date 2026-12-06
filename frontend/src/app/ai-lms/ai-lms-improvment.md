# AI LMS: open improvements

Remaining work from the 6 December 2026 audit of `/ai-lms?tab=classes` (classes, lessons, projects and workbooks). Finished tickets have been removed: progress across workbook revisions (01), stale generation results (02), the first lesson from a new class (03), workbook generation recovery (04), class creation (05) and the project roadmap (12). Their details are in git history. Ticket numbers are kept so they match earlier references. Implement one ticket per PR where practical.

## Repo contracts

- Keep FastAPI and Next.js API behaviour and messages aligned: browser requests can reach either implementation.
- Use isolated databases for write tests, as described in [CLAUDE.md](../../../../CLAUDE.md). Your own `next dev` in nextjs-api mode runs against the tracked database, and editing `fe-apis` schema code migrates that file on the next request.
- Use the existing LMS components and the [visual guidelines](../../../../VISUAL-GUIDELINES.md) for UI work. Reusable pieces from earlier tickets: `ui/Modal.tsx` (accessible dialog), `components/MoreMenu.tsx` (action menu on the shared Popover) and `components/ClassStartPanel.tsx`.
- Existing checks: `python3 backend/tests/lms_workbooks_test.py`, `python3 backend/tests/lms_class_create_test.py` and the role checks in `backend/tests/lms_roles_test.py`.

## Current flows

| Journey | Current behaviour |
| --- | --- |
| Create a class | Classes → New class (accessible dialog, server-matched validation, retry-safe) → the new class opens with "Start this class": Generate lesson, Add subject or Create workbook. |
| Generate a lesson | Class → Generate Lesson → choose a subject or "Class lesson (no subject)" → topic, pasted text or upload → saved lesson opens in the reader. |
| Generate project modules | Project → Implementation roadmap → Generate module outline (or Add project context first) → Generate N remaining lessons, or one lesson per row; failed rows offer Retry lesson. |
| Create a workbook | Class → Workbooks → Create workbook → upload PDF, DOCX, TXT or MD, paste text, or both → Save draft → workbook detail. |
| Generate and publish a workbook | Plan chapters → review → write one chapter or the remaining ones (Stop after this chapter). Each failure is named by kind on its chapter. When every chapter is written, the author marks it ready or an instructor publishes it to the class. |
| Use a workbook | Open a chapter → complete blocks → progress autosaves per learner. Instructors see completion counts only. |

## P1 · Make creation reliable

### 06 · Keep source upload and draft save recoverable

**Still open.** The browser checks a 25 MB per-file limit (`CreateWorkbookModule.tsx`, `MAX_FILE_BYTES`). The extraction endpoints read the whole file with no byte limit, and the two servers handle unsupported extensions differently. The upload queue tracks pending work by file name, so two files with the same name collide. If one upload fails while another succeeds, the draft can still be saved and the failure is easy to miss. Unsaved authoring text lives only in component state, and leaving the page gives no warning.

**Files.** `frontend/src/modules/ai-lms/workbooks/CreateWorkbookModule.tsx`, `frontend/fe-apis/lms/index.ts` (`upload-source`), `backend/modules/ai_lms/router.py` (`upload-source`).

**Implement.** Agree on extraction limits and supported types in both handlers, keeping the formats other upload callers use. Enforce a byte limit before parsing, and return clear errors for unreadable, oversized and scanned files. Give each file a stable queue id, keep the selection order, and let the author retry or remove a single file. Before saving, list the files that will be left out. Keep the form intact when the server fails, and warn before leaving with unsaved changes.

**Accept.** Test a text PDF, a scanned PDF, DOCX, TXT, MD, an oversized file and two files with the same name. When only some uploads succeed, the page names the missing files and keeps the good extractions. An author can retry one failed file, remove it, or save the remaining material on purpose. Reloading the page and submitting twice both have a clear way to recover.

## P2 · Improve author review, access and feedback

### 07 · Make source coverage and chapter quality reviewable

**Evidence.** The outline uses excerpts beyond its source budget. A chapter assigned more than 24,000 source characters receives only the start of its material. Normalization accepts a chapter with a single usable block, although the prompt asks for a reading, exercises and a quiz. The publish check counts written chapters and doesn't show these gaps.

**Files.** `frontend/fe-apis/lms/workbookGen.ts`, `backend/modules/ai_lms/workbook_gen.py` (keep prompts and normalizers byte-identical, as `lms_workbooks_test.py` checks), `frontend/src/modules/ai-lms/workbooks/{ChaptersPanel,ChapterPreview,WorkbookModule}.tsx`.

**Implement.** First, show authors each chapter's assigned source range and any material that was skipped or cut. Offer to narrow or split an oversized range before writing. After normalization, check for empty or invalid chapters, missing application exercises and missing quizzes. A genuinely short source can produce a shorter chapter, with a visible review warning. Store the source range alongside the generated content so it can be inspected later. The failure codes added in 04 (`ai_unusable` and the others) are the place to report an output that fails these checks.

**Accept.** Fixtures for a short note, an oversized chapter with distinct material at its end, and malformed output each show the correct coverage and review status. Authors can tell which material a chapter used. An unusable response leaves the last good chapter intact. The learner preview shows the same chapters and exercises as the published version.

### 08 · Show distinct loading, retry and empty states

**Evidence.** In Edge, navigating directly to the new-workbook route showed a blank page before the form appeared. The cause is unverified. A failure to load the class list is only logged, with no error state. The create form drops the class-fetch error and shows a generic "Class" breadcrumb. Workbook detail labels every fetch error "Workbook not found."

**Files.** `frontend/src/app/ai-lms/classes/[classSlug]/workbooks/new/page.tsx`, `frontend/src/modules/auth/{AuthGate,RequireAuth}.tsx`, `frontend/src/modules/ai-lms/LmsHomeModule.tsx`, `frontend/src/modules/ai-lms/ClassDetailModule.tsx`, `frontend/src/modules/ai-lms/workbooks/CreateWorkbookModule.tsx`, `frontend/src/modules/ai-lms/workbooks/WorkbookModule.tsx`, `frontend/src/lib/http/apiClient.ts`.

**Implement.** Before changing shared auth, reproduce the direct-route delay and time first HTML, hydration, auth readiness and the class fetch. Show a route-level loading state during the first navigation. Use a typed service error to tell missing or private resources from temporary failures. Give temporary failures a retry action, and give a successful empty response an explicit empty state. Check that the target class exists before accepting source material. Keep the existing neutral response for private or missing workbooks.

**Accept.** On a slow hard reload, a loading state stays visible until the form appears. Offline, timeout, empty and missing each read differently. Retry works without losing the current form or the selected class. A late response can't overwrite another route's data.

### 09 · Finish keyboard access for class and workbook authoring

**Still open.** The class dialog, the Workbooks link in the class toolbar and the "Save draft" label are done.

- `frontend/src/modules/ai-lms/components/ClassCard.tsx`: the card opens its class from a `div` given `role="button"` and wrapped around its other controls, so the class can't be opened in a new tab. The reorder controls appear only on hover at desktop widths (`sm:opacity-0 sm:group-hover:opacity-100`).
- `frontend/src/modules/ai-lms/workbooks/ClassWorkbooks.tsx`: the empty view repeats the main "Create workbook" button.
- `frontend/src/modules/ai-lms/workbooks/CreateWorkbookModule.tsx`: the header and form push the next step below the first desktop screen, and nothing near Save draft says that planning chapters comes next.

**Implement.** Open the class from a real link on each card, and make editing and reordering sibling buttons beside it. Show those controls on keyboard focus and on touch. Use one workbook create button, a compact form header, and a short note by Save draft that planning chapters comes next.

**Accept.** Both forms can be completed with the keyboard alone. Tab reveals the reorder controls, and a class card can be opened in a new tab. Check at 390 and 1440 px, in light and dark mode, with long names.

### 10 · Workbook autosave: reconnect and permanent failures

**Still open.** Conflicts are detected by status code, a failed save no longer retries on its own, and reset waits for any save in progress (`useWorkbookProgress.ts`). Two gaps remain. After a temporary network failure, nothing saves again until the learner edits or clicks Retry: there is no limited automatic retry when the connection returns. A failure that will never succeed (for example a validation error) looks the same as a temporary one.

**Implement.** Use typed error codes from the progress endpoints (on both servers) to tell permanent failures from temporary ones. Retry temporary failures a limited number of times, and again when the browser comes back `online`. Stop for permanent failures and explain them. Confirm the manual Retry in `SaveIndicator.tsx` saves the latest edit exactly once.

**Accept.** While offline, requests don't repeat. On reconnect, the latest edit is saved once. A permanent failure stops retrying and says why. A stale tab still sees the conflict with a reload option.

## P3 · Optional authoring shortcut

### 11 · Plan a class with AI

This is a feature opportunity. Add an optional "Plan curriculum with AI" action to an empty class, beside the existing "Start this class" panel. It takes topic, audience and depth as inputs and returns a reviewable plan of subjects with proposed lesson titles. Create only the items the author approves, and show which ones succeeded before any retry. Lesson and workbook generation stay behind their existing actions.

**Accept.** A failed plan leaves the class usable. Dismissing the preview creates no subjects. Confirming twice doesn't duplicate subjects. An author can still start from an empty class.

## Sequence and verification

1. Ship **06** (input recovery), then **07–10**, then the optional **11**.
2. For every ticket that touches an API, send the same requests to the FastAPI and Next.js implementations on database copies and compare the results. Add fixture cases to the matching test suite.
3. Still not done for the area as a whole: run the full browser flow in a disposable environment with an owner, an instructor and a second learner. Create a class, generate its first lesson, save a workbook from pasted text, plan and write chapters, preview, publish, then open it as the second learner and check autosave after a reload. Also run one real-provider smoke test with synthetic source, and record the provider, model, elapsed time and any coverage that was skipped. All checks so far used a mock provider.
