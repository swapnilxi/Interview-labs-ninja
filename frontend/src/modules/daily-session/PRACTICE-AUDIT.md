# Practice drill audit

## Browser playthrough

Played a mixed-topic, mixed-level drill in Microsoft Edge on December 5, 2026. The first Start attempt added `run` and `q=1` to the address while setup was still visible. After the navigation change, a fresh 10-question written drill opened at question 1 and reached question 10 and its completion summary.

- Submitted a sample answer to the AI grader on question 1. The check was still pending when I switched to self-grading. I entered sample answers and self-graded all 10 questions, exercising all three grade outcomes.
- Reloaded at question 4 with a draft. The run, question number, and draft came back.
- The summary showed 75 XP, a best combo of 3, a 1-day streak, all 10 results, and a retry option for 4 questions. One question was added to the review list.
- Reloaded the summary, used browser Back once to return to setup, and used Forward to restore the same summary with 75 XP. Recent drills was visible on setup.
- Opened the supplied `mxahc5q0` link after the playthrough. That run was unavailable in this browser's saved slot, so the address returned to the drill builder.

## Prioritized tasks

### P0 · Start, resume, and finish one drill · Implemented

- [x] Save the initial question set and run ID before publishing its address.
- [x] Keep question and completion updates on the same history entry. Start and resume get their own entry.
- [x] Restore the draft, grades, and position from browser storage after reload.
- [x] Verify 10 written answers, all grade states, the finish bonus, the summary, and browser Back/Forward.

`components/PracticeMode.tsx` now updates practice query parameters via client-side history and uses one initialization path for starting and restoring a run. Practice keeps the existing single saved-run slot in this browser.

### P1 · Recover from a slow AI check

- [ ] Give the pending check an actionable timeout with Retry and Grade myself alongside the status. The check stayed pending during the browser walkthrough. The dock's self-grade option let the drill continue.
- [ ] Keep the written answer or chat transcript available during recovery. Ignore late responses after a retry or self-grade so only one result awards XP.
- [ ] Verify a successful AI grade, a timeout, a retry, and a self-grade fallback through the final summary.

### P2 · Keep keyboard focus with the drill

- [ ] Move focus to the new question heading when Continue advances. Announce the completion heading after Finish. The headings in `components/PracticeMode.tsx` and `components/practice/RunSummary.tsx` currently have no focus handoff.
- [ ] Add arrow-key behavior to the Write / AI tutor selector or use a pressed-button group. Its current tab roles expose selection without the corresponding keyboard behavior.
- [ ] Verify the complete keyboard path and the dock at a narrow viewport, including long prompts.

### P2 · Explain what to retry

- [ ] Label the weighted self-grade percentage as a self-assessment and show the breakdown by grade. In `components/practice/RunSummary.tsx`, “Accuracy” gives partial credit for Almost.
- [ ] Explain that Retry includes both Almost and Needs review, while the review list adds Needs review results. In the played drill, those counts were 4 and 1.
- [ ] Verify that the retry action opens the expected subset and does not award the previous drill's XP again.

The interaction review used the [Vercel Web Interface Guidelines](https://raw.githubusercontent.com/vercel-labs/web-interface-guidelines/main/command.md).
