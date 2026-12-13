# DSA study groups

Open DSA Lab → Study groups. A host creates a discoverable group. The invitation URL opens the same group card; it is not an access token. Signed-in, approved accounts request membership. Only the host or an app admin/superadmin can approve or decline. An admin who isn't a group member may manage requests but does not see members' progress. Group membership explicitly shares existing and future DSA topic completions (not notes, quizzes, or private topics).

The group screen lists shared Lab questions first, then questions explicitly contributed by approved members. Members can add a new private DSA question and share it, or pick one they already own. Unsharing never deletes the original question. Group completion writes the same lab_page_progress rows used by the Lab/My Plan; a completion counts across groups. Member-owned questions remain private in the Lab itself and can be practised from the group card. My questions means the active saved My Plan's assignments. Still undone means not finished by every approved member; Done by no one is a separate filter. Pending, declined, removed and suspended members are excluded from progress. Polls every 15 seconds while visible and refreshes on focus.

Both API modes implement the same /dsa/study-groups contract and lazily create additive SQLite tables; no bundled database changes. On Vercel/Turso, the group endpoint uses the confirmed shared-snapshot wrapper (returns an error rather than confirming an isolated worker's save). Existing Lab progress writes keep their original sync semantics.

The activity week starts Monday at midnight IST. A fire lights up on a date when the member has at least one completed group question recorded for that date. The member score divides their weekly completions by the current number of group questions. The group score divides all weekly completions by the current number of member-question pairs, and its daily grid counts members with at least one completion. Both weeks use the current approved roster and shared question set. Undoing a completion removes it from the tracker.

## Verification
- Synthetic backend: cd backend && uv run python -m unittest discover -s tests -p study_groups_test.py
- Before merge: type-check, Next build, Tailwind check, browser checks at 390px/1440px and both themes.
- Use at least three approved synthetic accounts: host, member, admin; confirm pending/declined/outsider data isolation, admin approval, share/unshare, same completion from Lab/Plan/group, remove/leave, and cross-worker Turso visibility.
- Do not test on the tracked database or production accounts.
