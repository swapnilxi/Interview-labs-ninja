/**
 * fe-apis/dsaLab/index.ts
 *
 * The DSA lab's Next.js backend (nextjs-api mode). Only the week plan has a twin so far -- /dsa/week-plan
 * (the active plan), /dsa/week-plan/profiles/* (saved plan profiles) and /dsa/week-plan/auto (the AI
 * organizer), all in ./weekPlan + ./autoPlan. The lab's topics and sections are served by fe-apis/labs through the
 * same catch-all route (src/app/api/dsa/[...path]/route.ts picks one or the other). next.config.mjs rewrites
 * /dsa/week-plan/:path* to /api/dsa/week-plan/:path* (served by src/app/api/dsa/[...path]/route.ts).
 * A change to the Python week-plan code must be mirrored here (see CLAUDE.md, "Dual deployment modes").
 * A malformed path id (`/profiles/%25zz`) is answered by the shared router (fe-apis/todo/router.ts) with the
 * handler's own 422, like FastAPI, not an uncaught URIError.
 */

import { reconcileSqlitePrimary, syncStatus, withSqlitePrimary } from '@/lib/server/neonSync';
import { compileRoutes, dispatch } from '../todo/router';
import { routes } from './weekPlan';

const ROUTES = compileRoutes(routes);
const localDsaLab = withSqlitePrimary(async (req: Request, segments: string[]) =>
  dispatch(ROUTES, req, segments)
);

export async function handleDsaLab(
  req: Request,
  segments: string[],
  scheduleSync?: (work: () => Promise<void>) => void
): Promise<Response> {
  // AI generation does not save a plan and should not hold the SQLite sync lock.
  const isAutoPlan = req.method === 'POST' && segments.join('/') === 'week-plan/auto';
  const response = await (isAutoPlan ? dispatch(ROUTES, req, segments) : localDsaLab(req, segments));
  response.headers.set('Cache-Control', 'no-store');
  if (process.env.VERCEL) {
    const status = syncStatus('lab_ninja');
    if (!status.enabled || !status.held || status.lastError || status.pending.length || status.failed.length) {
      response.headers.set('X-Dsa-Plan-Storage', 'sqlite-temporary');
    }
  }
  if (!isAutoPlan && response.ok) {
    scheduleSync?.(async () => {
      try { await reconcileSqlitePrimary(); }
      catch { console.warn('[dsa] SQLite cloud reconciliation will retry later'); }
    });
  }
  return response;
}
