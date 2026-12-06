# AI LMS classes and workbook generation audit

Audited `/ai-lms?tab=classes` on 6 December 2026. This handoff covers creating a class, generating its first lesson, and creating, generating, publishing, and using a workbook. Each ticket names the existing code to change and how to verify the result. Implement one ticket per PR where practical.

## Evidence and scope

- **Browser.** Opened the Classes page, the New Class form, a class detail, and the New Workbook route in desktop Edge. Escape left the class form open. The direct workbook route showed a blank viewport before eventually rendering the form. The cause of that delay is unverified. The workbook creation screen displayed copy saying the workbook was shared even though the form defaults to private.
- **Automated.** `python3 backend/tests/lms_workbooks_test.py` passed all 173 checks on temporary SQLite copies. The script compares the Python and TypeScript workbook implementations with fixture model responses. Two additional Python checks on a temporary copy reproduced the stale outline and inherited completion defects documented below.
- **Coverage limits.** Live provider calls, class creation, workbook saves, and publication were reviewed in code or exercised with fixtures. The browser review used existing data and did not submit changes. Mobile layout and real-provider output quality remain to be verified.
- **Repo contracts.** Keep FastAPI and Next.js API behavior and messages aligned. Browser requests can use either implementation. Use isolated databases for write tests and follow the test database notes in [CLAUDE.md](../../../../CLAUDE.md). Use the existing LMS components and [visual guidelines](../../../../VISUAL-GUIDELINES.md) for UI work.

## Workbook implementation follow-up

- The class toolbar now links to Workbooks, and the empty section has one create action. Setup saves a draft, explains its visibility and provider use, and shows a preview of extracted material. The draft opens on chapter planning. Writing, previewing and finishing the workbook sit beside the chapter list.
- Both APIs now refuse stale generation results and assign fresh exercise IDs when chapters are replaced. Progress is recalculated against the current exercises, and saves from a stale reader are refused. Previous answer data remains stored privately. There is no interface for browsing earlier exercise versions.
- Fixture tests cover stale source, duplicate chapter responses, preservation of untouched progress, and matching class-list summaries. A real-provider run, persistent generation after navigation, and the extraction limits and retry work in ticket 06 are still open.

## Current flows

| Journey | Current behavior |
| --- | --- |
| Create a class | Classes → New Class → save name, description, AI guidance, icon and accent → reload class list. Class creation stores metadata. Lesson generation lives on the class and subject pages. |
| Generate a lesson | Class → Generate Lesson → choose a target and provide a topic, pasted text or upload → synchronous AI generation → save HTML lesson → navigate to reader. Class and subject guidance feed the lesson prompt. |
| Generate project modules | Class → Subjects & Projects → open a project → generate a module outline from the saved README or project context → generate lessons individually or in a batch. |
| Create a workbook | Class → Workbooks → Create workbook → upload PDF, DOCX, TXT or MD, paste text, or combine both → save draft → workbook detail. |
| Generate and publish a workbook | Workbook detail → generate outline → automatically write chapters sequentially. Each successful chapter is saved. Authors can resume pending chapters and preview ready ones. Once all chapters are ready, an author can mark a private workbook ready, or an instructor can publish a class workbook. |
| Use a workbook | Open a chapter → complete blocks → progress autosaves per learner. Instructors see aggregate progress and may reset a learner's progress. Existing tests verify answer isolation. |

## P0 · Keep learner progress attached to the content it belongs to

### 01 · Preserve progress across workbook revisions

**Evidence.** On a temporary SQLite copy, a learner completed the sole block in a published workbook. After the author moved it back to draft, generated different content in the same position, and republished it, the learner still appeared 100% complete. Both generators assign positional IDs such as `s1-b1`. The progress lookup matches those IDs against the current content. It does not compare the revision that produced the answer.

**Files.** `frontend/fe-apis/lms/workbookGen.ts:333,506`, `frontend/fe-apis/lms/workbooks.ts:665,720,747,782`, `backend/modules/ai_lms/workbooks.py:515,570,583,608`, `frontend/src/modules/ai-lms/workbooks/useWorkbookProgress.ts:39`, `frontend/src/modules/ai-lms/workbooks/progress.ts:102`.

**Implement.** Give regenerated content new block and question IDs, and preserve IDs for chapters that were left alone. Bind active progress reads and writes to the content revision. Keep previous answers recoverable, including pre-existing records. Use the existing version conflict path for a save from a tab displaying superseded content and give that learner a reload action. If versioning old progress cannot ship in the same PR, temporarily block regeneration of any workbook with learner progress and explain how to create a new draft.

**Accept.** Unpublish → rewrite one chapter → republish. Completed and unanswered blocks in untouched chapters retain their state. Rewritten blocks start without earlier answers or completion. A stale tab cannot save against the new content. An instructor sees the same count the learner sees, and neither another learner nor an instructor can read the learner's answers.

## P1 · Make creation and generation reliable

### 02 · Version generation inputs and reject stale results

**Evidence.** On a temporary copy, an outline prepared from source A saved successfully after source B replaced it with the same part count. Outline requests carry no expected revision into the save. Chapter saves already check `template_version` for replans, but editing source or instructions does not increment it, and the range-check cannot detect a same-size replacement. Concurrent requests for the same chapter can both target the same revision.

**Files.** `frontend/fe-apis/lms/workbooks.ts:427,558,574,607,648`, `frontend/fe-apis/lms/workbookHandlers.ts:185,218,232`, `backend/modules/ai_lms/workbooks.py:365,450,463,515`, `backend/modules/ai_lms/router.py:2988`.

**Implement.** Capture a generation-input revision and the relevant outline/chapter revision when constructing the prompt. Recheck permissions, draft status, and expected revisions on save. Use an atomic conditional write and return a typed `409` when inputs changed. A change to source or generation guidance after planning should mark the current plan out of date and require an explicit replan. Preserve existing chapters until a replacement successfully saves. Keep AI calls outside the database write transaction.

**Accept.** A response drafted against old source or instructions cannot replace current content. Of two simultaneous rewrites of the same chapter, at most one applies to the expected revision. Two successful writes to different current chapters both survive. Publishing during an in-flight rewrite prevents an outdated response from changing published content. Exercise the same cases in both backend modes.

### 03 · Fix the first lesson path from a newly created class

**Evidence.** Class detail shows Generate Lesson to a class owner, but the form requires a subject for every class except Other, so a fresh empty class cannot submit. FastAPI and Next.js also disagree on omitted and invalid subjects. The API guards use different permission inputs, and the Next.js generator has no class-owner check at the handler. Apply the existing ownership rule deliberately rather than relying on a broad route match.

**Files.** `frontend/src/modules/ai-lms/ClassDetailModule.tsx:41,230,352,409`, `frontend/src/modules/ai-lms/components/GenerateLessonForm.tsx:83,171`, `frontend/fe-apis/lms/index.ts:91,1767`, `backend/modules/ai_lms/router.py:103,1436,1956`.

**Implement.** Reuse the manual lesson ownership policy for generation in both backends. Resolve the class and authorize the target before calling the provider. Validate an explicit subject against that class. Offer a clear “Class lesson” destination for direct lessons and “New subject” inline for authors who want structure. Send explicit placement from the form, retain existing omitted-subject behavior for legacy callers until covered by a parity check, and ignore out-of-date subject-list responses after changing classes. Surface the exact placement before generation.

**Accept.** An approved owner can create a class and generate a first direct lesson. An editor can explicitly target an existing subject. A non-owner without the applicable permission gets a consistent denial. Invalid or stale subject selection creates no lesson and triggers no provider call. Generated lessons open via the correct direct or subject URL.

### 04 · Recover from failed or interrupted workbook generation

**Evidence.** The chapter loop lives in the browser, stops on the first error, and holds its active chapter and stop request in React state. The first click automatically starts all chapters after the outline. On a lost response the UI may still show a pending chapter that the server already saved. The run status offers Stop only when there is more than one chapter left in the active run.

**Files.** `frontend/src/modules/ai-lms/workbooks/ChaptersPanel.tsx:39,59,71,248`, `frontend/src/modules/ai-lms/workbooks/WorkbookModule.tsx:45`, `frontend/src/modules/ai-lms/workbooks/workbookService.ts:38`, `frontend/src/lib/http/apiClient.ts:54,89`.

**Implement.** Expose `Plan chapters` first, then use the existing chapter list to review goals and choose `Write this chapter` or `Write remaining chapters`. When a request fails or the page remounts, reload the canonical workbook before retrying and show the failed stage/chapter beside the retry action. Use typed failure codes for missing provider config, conflicts, timeouts, and unusable model output. Keep a stable request ID per logical write and reuse its result if the first response was lost. Preserve “stop after this chapter” semantics. Add persisted run state only if generation needs to continue after the author leaves the page.

**Accept.** Inject a failure after chapter 2 and reload. Ready chapters remain available and retry starts at the first unwritten chapter. Simulate a response lost after commit and confirm reload shows the ready chapter without another provider call. An author can pause after the active chapter with no further chapter started. A missing API configuration links to Config and leaves the draft available.

### 05 · Validate class creation and give the user a next step

**Evidence.** The class modal accepts lengths FastAPI later rejects, the Next.js handler validates only that name exists and is a string, and the two class slug helpers differ for punctuation-only and non-Latin names. Successful creation ignores the returned class and reloads the list. Each repeat POST can make a second record with a suffixed slug.

**Files.** `frontend/src/modules/ai-lms/components/CreateClassModal.tsx:41,100`, `frontend/src/modules/ai-lms/LmsHomeModule.tsx:55,306`, `frontend/fe-apis/lms/index.ts:137`, `frontend/fe-apis/lms/db.ts:44,317`, `backend/modules/ai_lms/router.py:189,381`, `backend/modules/ai_lms/db.py:24,580`.

**Implement.** Match the FastAPI limits in both servers and the form (name 120, description 1,000, guidance 3,000). Trim before required-field checks. Agree on a class-specific slug fallback for inputs that cannot form a safe slug and preserve stored URLs. Return structured field errors. Guard submission while pending, use a stable creation request ID across retries, and route using the returned slug. On first open show plain next actions such as Add subject, Generate lesson and Create workbook, with one visually primary action.

**Accept.** Whitespace-only names, invalid field types and over-limit values receive consistent validation. Unicode names and intentional duplicate names create valid, distinct routes. Retrying the same submission after a lost response returns the original record. On success, the class opens directly and presents a way to add its first content.

### 06 · Keep source upload and draft save recoverable

**Evidence.** The creation form has a per-file browser size limit. The extraction handlers read the full file without the same limit and handle unsupported extensions differently. The upload queue tracks pending work by filename. A partial upload can leave enough material to enable save while failed inputs are easy to miss. The form currently keeps unsaved authoring text in component state. The privacy notice always describes a shared workbook.

**Files.** `frontend/src/modules/ai-lms/workbooks/CreateWorkbookModule.tsx:14,65,74,124,248,345,379`, `frontend/src/modules/ai-lms/workbooks/PrivacyNotice.tsx`, `frontend/fe-apis/lms/index.ts:1548`, `backend/modules/ai_lms/router.py:1687`.

**Implement.** Agree on extraction limits and supported types across both handlers, preserving formats used by other upload callers. Enforce a byte limit before parsing and return actionable errors for unreadable, oversized and scanned files. Give each file a stable queue ID, preserve selection order, and support retry or removal. Show an extracted-text preview, whether paste and uploads will be combined, and which files are excluded before save. Keep the form intact on server failure and warn on navigating away from unsaved changes. Show the actual visibility and explain when the configured AI provider receives the source.

**Accept.** Test a text PDF, scanned PDF, DOCX, TXT, MD, oversized file, and same-name files. Mixed success identifies missing files and preserves good extractions. An author can retry one failed file, remove it, or deliberately save the remaining material. An uncommitted private draft is described as private. Browser reload and repeated submission have a clear recovery path.

### 12 · Put module generation in the project roadmap

**Evidence.** The project page puts “Add question or topic” and an always-open “Quick add & generate” composer before “Implementation Modules.” The two outline and lesson creation actions sit together below that composer, and the destructive replan action uses the strongest visual treatment. When the README is missing, the disabled action tells the author to add context “above,” although it lives on the separate Edit Project screen. The count includes flattened rows that bulk generation skips, and the batch meter labels attempts as generated progress.

**Files.** `frontend/src/modules/ai-lms/SubjectDetailModule.tsx:139,176,189,206`, `frontend/src/modules/ai-lms/components/ProjectDetailModule.tsx:348,371,527,581,908,1108,1154,1274`, `frontend/src/modules/ai-lms/components/CreateProjectModal.tsx:61,151`, `frontend/src/modules/ai-lms/ClassDetailModule.tsx:457`.

**Placement.** Put the roadmap immediately below the project title and description. On desktop, keep its heading and progress on the left and the current primary action on the right. On phones, stack the heading, status and action above the first row. Use the app's neutral surfaces and single accent. Keep **Edit project** in the project header, and remove the duplicate module count there once the roadmap shows it.

```text
Project name                                   Edit project
Project description

Implementation roadmap                         Generate 4 remaining lessons
3 of 7 lessons ready                           Add to roadmap   Add question or topic   More
Generation status or error, when present

01  Module title                               Open lesson      More
02  Module title                               Generate lesson  More
    Sublesson title                            Generate lesson
```

| Roadmap state | Primary action and location |
| --- | --- |
| No outline and no saved context | **Add project context** in the roadmap empty state. Open the existing Edit Project view at the README field. After saving, provide a **Back to roadmap** link. |
| No outline and saved context | **Generate module outline** in the same empty state. Explain that this creates the module list. Replace the empty state with the reviewable outline once planning completes. |
| Outline with unfinished lessons | **Generate N remaining lessons** in the roadmap header. Keep **Generate lesson** on individual eligible rows. |
| All eligible lessons ready | Show the completion count and **Open lesson** on ready rows. Put **Replace outline** in the roadmap's More menu. |
| Planning or generating | Keep the roadmap in place. Show “Planning module outline…” or the current lesson name beneath the header and prevent competing plan or batch actions while the run is active. Distinguish the number attempted from the number ready. |
| Learner view | Show the roadmap and accessible lesson links. When empty, use a short message that the roadmap is being prepared. |

**Implement.**

1. Move the existing roadmap heading, action group and status above the add tools. Reuse the existing planning and lesson-generation handlers. Keep **Replace outline** secondary whenever an outline exists and retain its confirmation, including what will be deleted and which question topics will be kept.
2. Turn the always-open composer into a compact **Add to roadmap** action that opens the existing placement form beneath the toolbar. Keep the contextual insert controls between rows. Keep **Add question or topic** as a separate, quiet action with its existing `?ask=1` behavior. Show one composer at a time and return focus to its trigger on close.
3. Define one shared set of eligible lesson rows for the progress denominator, remaining count, and batch targets. Exclude question groups and question rows. For a module split into sublessons, count the sublessons as the generate targets. Show failures on the relevant row with **Retry lesson**, and use an accessible status message for the active run.
4. If a newly created project returns a valid slug, open its roadmap directly using the returned class and project identifiers. If it has no context, the empty state takes the author straight to that prerequisite. Preserve existing project, lesson and edit deep links.

**Accept.** Open a project created with context and see **Generate module outline** above any add tools. Open one without context and reach the README field in one click. In a project with modules, sublessons and question topics, confirm that the remaining count matches the actual batch targets. Simulate one failure and check that ready lessons open and the failed row can be retried. Check that replacing an outline still requires confirmation, that the keyboard can reach and dismiss each secondary action, and that the roadmap appears before either composer at 390 px and 1440 px.

## P2 · Improve author review, access, and feedback

### 07 · Make source coverage and chapter quality reviewable

**Evidence.** The outline uses excerpts beyond the outline budget. A chapter above 24,000 source characters receives only the prefix of its assigned material. Normalization accepts a single usable block, even though the prompt requests a reading, exercises and a quiz. The publish check counts ready chapters without exposing these quality gaps.

**Files.** `frontend/fe-apis/lms/workbookGen.ts:131,168,196,244,313,499`, `backend/modules/ai_lms/workbook_gen.py:144,176,203,241,311,515`, `frontend/src/modules/ai-lms/workbooks/{ChaptersPanel,ChapterPreview,WorkbookModule}.tsx`.

**Implement.** Start by displaying assigned source ranges and any skipped or excerpted material to authors. Offer to narrow or split oversized ranges before writing. Add a quality check after normalization for empty/invalid chapters, missing application exercises, and missing quizzes. A genuinely short source can yield a shorter chapter with an explicit review warning. Show a per-chapter preview or retry before shared publication. Store source range references alongside generated content so they can be inspected later.

**Accept.** Fixtures for a short note, an oversized chapter with distinct material at the end, and malformed output expose coverage and review status correctly. Authors can tell which material a chapter used. An unusable response leaves the last good chapter intact. A learner preview shows the same chapter sequence and exercises as the published version.

### 08 · Show distinct loading, retry, and empty states

**Evidence.** The workbook form eventually appeared after a blank direct navigation in Edge. Separately, class-list failures are logged without an error state, the create form drops the class-fetch error and keeps a generic “Class” breadcrumb, and workbook detail labels every fetch error “Workbook not found.” The class list, class detail and workbook routes need explicit initial and retry states.

**Files.** `frontend/src/app/ai-lms/classes/[classSlug]/workbooks/new/page.tsx:15`, `frontend/src/modules/auth/{AuthGate,RequireAuth}.tsx`, `frontend/src/modules/ai-lms/LmsHomeModule.tsx:55`, `frontend/src/modules/ai-lms/ClassDetailModule.tsx:62,160`, `frontend/src/modules/ai-lms/workbooks/CreateWorkbookModule.tsx:58`, `frontend/src/modules/ai-lms/workbooks/WorkbookModule.tsx:45,104`, `frontend/src/lib/http/apiClient.ts:89`.

**Implement.** Reproduce the direct-route delay with timing for first HTML, hydration, auth readiness and class fetch before changing shared auth. Render a route-level loading state during initial navigation and use a typed service error to distinguish missing or private resources from transient failures. Show a retry action for transient failures and an explicit empty state for a successful empty response. Validate the target class before accepting source material. Keep the existing neutral response for private or missing workbooks.

**Accept.** On a slow hard reload, the user sees a visible loading state until the form appears. Offline, timeout, empty, and missing cases read differently. Clicking retry works without losing the current form or selected class. Late responses cannot overwrite data for a different route.

### 09 · Make class and workbook authoring keyboard-accessible

**Evidence and locations.**

- `frontend/src/modules/ai-lms/components/CreateClassModal.tsx:68` — the overlay lacks dialog semantics and keyboard trapping. Escape left it open in Edge.
- `frontend/src/modules/ai-lms/components/CreateClassModal.tsx:85,102,117,137,165` — unnamed close and icon controls, and form labels without associations.
- `frontend/src/modules/ai-lms/components/ClassCard.tsx:42,92` — class navigation uses a synthetic button around separate controls. Reorder actions reveal on hover at desktop widths.
- `frontend/src/modules/ai-lms/workbooks/ClassWorkbooks.tsx:59,92` — the empty view repeats the same primary Create workbook action.
- `frontend/src/modules/ai-lms/workbooks/CreateWorkbookModule.tsx:176,189,408,420` — the current hero and form push the next step below the initial desktop viewport. The save label gives no indication that generation is the next step after saving.

**Implement.** Reuse `frontend/src/modules/ai-lms/ui/Modal.tsx` for the class form. Associate visible labels and error messages, name the icon choices and close control, and restore trigger focus. Use a real link in each class card and sibling buttons for editing and ordering. Show controls on keyboard focus and touch. Use one workbook create CTA, a compact form header, and a save label such as `Save draft` with a short note that the next step is planning chapters. Add a Workbooks anchor in class navigation for a direct route to the existing section.

**Accept.** Complete both forms with keyboard alone. Tab stays within the open class dialog, Escape closes it, and focus returns to New Class. Tab reveals reorder controls and opening a class supports a new tab. Check at 390 px and 1440 px in light and dark mode, including long names, actionable validation, and accessible status announcements. [Web Interface Guidelines](https://raw.githubusercontent.com/vercel-labs/web-interface-guidelines/main/command.md)

### 10 · Stop repeated workbook autosave failures

**Evidence.** The progress hook identifies conflicts by matching the English message and schedules another save 800 ms later even after a persistent failure. This can hold the UI in a loop between Saving and Error during an outage or an uncorrectable validation failure.

**Files.** `frontend/src/modules/ai-lms/workbooks/useWorkbookProgress.ts:59,83,135`, `frontend/src/modules/ai-lms/workbooks/SaveIndicator.tsx`, `frontend/src/modules/ai-lms/workbooks/workbookService.ts:59`.

**Implement.** Use typed status and error codes. Keep pending edits in memory, stop retrying permanent failures, and bound retries for temporary network failures. Provide a working manual Retry and retain local edits while the user resolves a version conflict. Serialize reset with pending saves so a late response cannot mark reset progress as saved.

**Accept.** An offline save does not send requests every 800 ms. Recovery saves the latest edit only once. A stale tab sees a conflict with a reload option. Reset during an active save ends with the same empty state on server and client.

## P3 · Optional authoring shortcut

### 11 · Plan a class with AI after the core paths are stable

This is a feature opportunity. New Class currently creates a curriculum container. Add an optional `Plan curriculum with AI` action on the class detail page after creation, with topic, audience and depth as inputs. Return a reviewable plan of subjects and proposed lesson titles. Create only the items the author approves and show which succeeded before any retry. Leave lesson and workbook generation behind their existing actions.

**Accept.** A failed plan leaves the class usable. Dismissing a preview creates no subjects. Confirming twice does not duplicate subjects. An author can still create a class and start from an empty curriculum.

## Implementation sequence and verification

1. Start with tickets **01 and 02**. Land the generation and progress regressions alongside the fixes. Any temporary regeneration lock belongs in both servers.
2. Fix the first-run path with **03 and 05**. Implement **12** as a separate project-roadmap UI change. Verify the owner → newly created class → first lesson journey and the class → project → outline → lessons journey separately.
3. Ship **04 and 06** for workbook generation and input recovery. Then use **07–10** to improve review, navigation and progress feedback.
4. Run `python3 backend/tests/lms_workbooks_test.py` and the role checks documented in `backend/tests/lms_roles_test.py`. Add fixture cases from each ticket to the appropriate suite. Use the same request/response cases in FastAPI and Next.js API modes.
5. In a disposable environment, run the complete browser flow with an owner, an instructor and a second learner. Create a class, generate its first lesson, save a workbook from pasted text, plan and write chapters, open a preview, publish it, then open it as the second learner and verify autosave after reload. Run one real-provider smoke check with synthetic source and record the provider, model, elapsed time and any skipped coverage. Repeat route and focus checks at the two viewport sizes above.
