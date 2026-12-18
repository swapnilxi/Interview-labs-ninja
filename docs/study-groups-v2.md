# Study Groups 2.0

Open **Study Groups** in the launcher or **Study groups** in DSA Lab. Both addresses use the same membership records and group IDs. Existing invitations continue to open the group through the DSA Lab address. The launcher places Study Groups beside AI LMS and Video Gen at the end.

## Storage and migration

The v2 API at `/dsa/study-groups/v2` runs on the Next.js backend and uses the same shared SQLite snapshot as the existing DSA API. Vercel confirms a snapshot version and commits changes with compare-and-set. If storage cannot confirm a write, the API returns a retryable error. The two-worker test uses the repository's filesystem snapshot adapter to exercise that protocol with isolated data.

The first authorized v2 read or write applies the additive migration in `frontend/fe-apis/studyGroups/schema.ts` in a transaction. It inserts one subject with a deterministic ID per existing group. The unique legacy-subject index makes the migration safe to rerun. The DSA tab projects shared DSA questions and explicitly shared member questions from the existing tables. Membership, invitation IDs, active plans, completion dates and weekly history stay in their original tables. The migration copies no learning records.

V2 stores imported Lab and AI LMS resources by canonical ID. Users retain their canonical completion when a resource appears in multiple groups or subjects. Custom items store group-specific completion. Archive and restore change subject visibility and the dashboard denominator while keeping historical records. Group-specific plans, resources, comments and progress remain in the snapshot after a code rollback.

### Before rollout

1. Configure a Preview-only Turso or Neon snapshot containing two synthetic groups, approved members, DSA completions and an active saved plan. Set a separate Preview JWT signing secret and use synthetic accounts. The application expects the snapshot row to exist before it accepts writes.
2. Record the group IDs and aggregate counts for membership, shared questions, completion history and plans before opening the preview. Open each pre-migration invitation, open the new launcher page, and compare the counts and progress after refreshing from two sessions.
3. Review the preview and data-preservation results before merging. Keep the production snapshot's pre-release version or a backup using the existing snapshot tooling.
4. To roll back, roll back the deployment. The legacy API continues to read its original tables. Keep the additive tables and snapshot history available for recovery. Restore a pre-release snapshot only as an incident recovery operation after accounting for writes made since that snapshot.

## Access and progress

- Group hosts, admins and superadmins manage tabs and requests. Approved members can contribute, track their own progress and send individual nudges. Hosts and admins also have group reminder audiences and analytics.
- Lab imports discover sources from the Lab registry, include shared topics, and support whole sources or selected category sections. Importing a DSA plan shares only its linked public questions. Personal plans and private questions stay private unless shared through the existing DSA workflow.
- LMS links point to canonical lessons. Ownerless classes are eligible for signed-in users. Owned classes require the class owner, an enrolled learner, or an app administrator for the Study Groups integration. Group membership never creates a class enrollment. Personal revisions, workbook answers and private notes stay outside imports.
- Instructors and administrators see the class request queue, can request revisions and can link an accessible class after approval. They create classes through the existing AI LMS workflow. Linking posts a notification to approved group members. Group hosts review subject and resource proposals.
- Activity uses IST calendar dates, matching DSA. Percentages use eligible member-item pairs. Subject-balanced mode gives each eligible subject equal weight. Item-weighted mode gives each eligible pair equal weight. Archived subjects, inaccessible classes and items assigned to somebody else contribute no denominator for a member.
- The LMS uses its existing completion flag and last-viewed timestamp. Consequently, revisiting a completed lesson can move its activity date. The dashboard shows initials because the current account record has no profile image field.

## Reminders

The API accepts quick nudges and personal messages of 1–79 words, using the same word counter as the UI. Reminder targets must be approved and eligible for the selected subject or item. Requests have stable IDs, a sender-recipient cooldown and an hourly sender limit. Configure the cooldown with `STUDY_GROUP_NUDGE_COOLDOWN_MINUTES`, which defaults to 15 minutes.

Reminders reuse the AI LMS inbox and its recipient rows, with a Study Groups label in the notification centre. The transaction persists the notification before attempting Web Push and Android FCM. Quiet hours use the recipient's selected time zone and suppress the push and toast. The message still appears in the centre. Mute suppresses accountability reminders for that group. Request status notifications use the same inbox. Real delivery needs configured gateways and subscriptions.

## Verification

- `node --test frontend/fe-apis/studyGroups/metrics.test.mjs`
- `cd backend && uv run python -m unittest discover -s tests -p study_groups_test.py`
- `npm --prefix frontend run type-check`
- `npm --prefix frontend run lint -- --dir src/modules/study-groups --dir src/app/study-groups --dir fe-apis/studyGroups`
- Build with Node 22, `NEXT_PUBLIC_BACKEND_MODE=Nextjs-api` and `npm --prefix frontend run build`. Then run `node --test tests/e2e/study-groups/api.test.mjs`. Set `STUDY_GROUPS_PLAYWRIGHT` to Playwright's `index.mjs` to include the 390px dark and 1440px light browser flow.
- The FastAPI mode retains its existing DSA study group workflow. The v2 service and device push dispatch currently run on Next.js. Physical Android and configured push delivery require a separate device pass.

Tracks [accountability issue #25](https://github.com/swapnilxi/Interview-labs-ninja/issues/25).
