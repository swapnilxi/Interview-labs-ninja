# To-do release validation

## Storage contract

- Signed-in Next.js To-do and Pareto routes on Vercel read the current shared Neon snapshot. A missing, unreachable, or uninitialized shared snapshot returns HTTP 503. A bundled database or a worker's temporary outbox is not a fallback.
- A successful database-changing response means the compare-and-set commit to the shared snapshot was confirmed. A transport failure during commit is ambiguous: refresh before retrying. Clear local drafts only after a confirmed save. An unsuccessful refresh is not an empty list.
- Ordinary task/routine CRUD can be retried server-side after a version conflict. Routes with possible AI or other external side effects are not automatically repeated. The snapshot design does not implement exactly-once AI execution.
- Local Next.js/FastAPI sync keeps its existing behavior (including offline queuing); guest data remains on that browser/device, not in the signed-in store. FastAPI is not a failover store for To-do requests.
- The patch does not migrate, seed, restore, delete, or change any production database. It does not recover entries that only existed on a recycled worker.

## Repeatable tests

Use Node 22 with the frontend dependencies installed. Both suites create synthetic databases and test workers; they must not use customer data or production credentials.

```sh
node --test frontend/scripts/todo-durable-sync.test.mjs
TODO_E2E_VERCEL=1 node --test backend/tests/todo_persistence_e2e.mjs
node --test backend/tests/todo_persistence_e2e.mjs
(cd frontend && npm run type-check && NEXT_PUBLIC_BACKEND_MODE=nextjs-api npm run build)
```

## Production release gates

1. Confirm the Vercel production To-do routes are in **Nextjs-api** mode and the **Production** environment is pointed at the intended, populated Neon snapshot with a production-only signing secret configured. Verify without printing credentials or reading account records. Take a private backup and verify restore in an isolated environment before any data or deployment switch.
2. Exercise a preview configured against an **isolated** test database, not production. Check Today capture/complete/undo, Quick Daily CRUD/archive/move, Routines group/item/tick and date boundaries, Smart To-do hierarchy/notes/reminders/recurrence, Plan & Project nodes/drafts, Goals hierarchy/export, and Scheduler rules/history. For each group verify after reload, sign-in on another browser, and a fresh worker; verify a failed refresh or save with test-side fault injection.
3. Test Android permissions and real device reminder delivery with the app closed, plus browser-open and browser-closed behavior. Website timers alone are not a closed-browser delivery guarantee. Test AI capture and scheduled AI runs only with an isolated service/mock first; do not send real messages as release tests.
4. Release only the To-do patch to the configured production branch (`deployments`), not unrelated `main` commits or any tracked database snapshot. Verify the new deployment and do a labeled smoke test with a disposable account. If saves cannot be confirmed or existing data suddenly looks empty, pause the rollout; do not bootstrap from Git or push an old snapshot.
