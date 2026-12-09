# DSA Lab My Plan: audit and release checks

## Findings and changes

| Priority | Finding | Change |
| --- | --- | --- |
| P0 | Vercel could acknowledge a new plan after saving only to one worker's temporary SQLite file. A later request to another worker could not find the ID. | Plan reads use the authoritative shared snapshot. On Vercel, creates, switches, renames, and deletes return success only after a confirmed shared save. A storage outage returns a retryable 503 instead of a misleading success. |
| P0 | The old duplicate-and-switch flow used two requests and could report a successful switch even when the second request failed. | Creating from a blank, suggested, or saved base activates the result in the same save. Opening a missing plan keeps the current plan visible and offers a list refresh. Account changes invalidate queued actions and stale responses. |
| P1 | Rename and delete were hidden behind a switcher and limited to the active plan. New, save-as, and duplicate looked like different workflows. | New plan has one starting-point chooser. Manage plans shows which plan is current and gives each saved plan its own Open, Rename, Use as starting point, and Delete actions. Delete confirms the named plan and does not remove question completion. |
| P1 | The main toolbar competed with AI, scheduling, and jump controls. Forms and list actions had small touch targets. | Prioritize New plan, Manage plans, and Organize. Keep AI and scheduling in a separate “More plan tools” disclosure. Use descriptive labels and 44px minimum hit targets for the main actions and management sheet. |
| P1 | Copy behavior and saved-progress errors were unclear. | Explain that a copy retains the layout but not device-local reminders; account-level question completion stays intact. Progress loading provides Retry and failed layout saves visibly restore the last confirmed state. |

Design references: [Apple Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons), [Apple Menus](https://developer.apple.com/design/human-interface-guidelines/menus), [Apple Alerts](https://developer.apple.com/design/human-interface-guidelines/alerts), and [Apple Feedback](https://developer.apple.com/design/human-interface-guidelines/feedback).

## Verification and launch

- Use synthetic users and an empty test database. Never run create/delete smoke tests with real users’ plans.
- The regression fixture exercises the real Next.js DSA routes across simulated workers. It checks a confirmed save and immediate visibility, a failed shared commit and retry, and user isolation.
- Browser checklist: create blank; rename an inactive plan; copy it while another plan is active; reload; cancel and confirm deletion of the source; simulate a missing target and verify the copy remains active; verify the layout at mobile and desktop widths.
- Before production: independently verify a populated, authoritative Labs Ninja Neon snapshot and an isolated preview datastore. Rerun the browser flow on that preview. Do not replace or seed production from a tracked SQLite file. A preview build passing does not verify the live database or prove what happened to a particular missing plan.
- No database snapshot is changed by this PR. This patch cannot restore an old creation that was never confirmed by shared storage. Account-level question-completion storage and Android reminder delivery are separate from plan-profile durability; do not infer their production health from these checks.
