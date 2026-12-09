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

import { withDurableVercelSnapshot, withNeonRead, withNeonSync } from '@/lib/server/neonSync';
import { compileRoutes, dispatch } from '../todo/router';
import { routes } from './weekPlan';

const ROUTES = compileRoutes(routes);

async function dispatchDsaLab(req: Request, segments: string[]): Promise<Response> {
  return dispatch(ROUTES, req, segments);
}

const writeDsaLab = withNeonSync(dispatchDsaLab);
const readDsaLab = withNeonRead(dispatchDsaLab);

function localDsaLab(req: Request, segments: string[]): Promise<Response> {
  return req.method === 'GET' ? readDsaLab(req, segments) : writeDsaLab(req, segments);
}

// A serverless instance's /tmp file is not authoritative. Never return a newly
// created ID before another instance can read it from the shared snapshot.
const durableDsaLab = withDurableVercelSnapshot(dispatchDsaLab, localDsaLab);

export async function handleDsaLab(req: Request, segments: string[]): Promise<Response> {
  // AI auto-organize does not save a plan and may call an external provider.
  // It stays off the committing/replaying path.
  const isAutoPlan =
    req.method === 'POST' &&
    segments.length === 2 &&
    segments[0] === 'week-plan' &&
    segments[1] === 'auto';
  // An installation without Neon is intentionally SQLite-only. Do not call the
  // strict remote snapshot wrapper in this mode: it requires a remote store.
  // On Vercel this is a temporary, per-instance database, not durable storage.
  const sqliteOnly = Boolean(process.env.VERCEL) &&
    (process.env.LABNINJA_NEON_SYNC === 'off' ||
      (!(process.env.NEON_DATABASE_URL || process.env.DATABASE_URL) && !process.env.LABNINJA_SYNC_REMOTE_DIR));
  if (sqliteOnly) {
    const response = await dispatchDsaLab(req, segments);
    response.headers.set('Cache-Control', 'no-store');
    response.headers.set('X-Dsa-Plan-Storage', 'sqlite-temporary');
    return response;
  }
  // If a configured Neon store fails, do not silently fork its saved plans or
  // replay an unconfirmed mutation into another database.
  return isAutoPlan ? readDsaLab(req, segments) : durableDsaLab(req, segments);
}
