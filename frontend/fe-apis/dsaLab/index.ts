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

import { syncStatus, withDurableVercelSnapshot, withNeonRead, withNeonSync } from '@/lib/server/neonSync';
import { compileRoutes, dispatch } from '../todo/router';
import { routes } from './weekPlan';

const ROUTES = compileRoutes(routes);

async function dispatchDsaLab(req: Request, segments: string[]): Promise<Response> {
  return dispatch(ROUTES, req, segments);
}

// DSA plans live in SQLite. Neon is a best-effort synchronization target,
// not a prerequisite for opening or editing the plan. Other APIs keep their
// own storage policies. Vercel's local file and queued requests are ephemeral.
const writeDsaLab = withNeonSync(dispatchDsaLab, 'lab_ninja', { allowColdOffline: true });
const readDsaLab = withNeonRead(dispatchDsaLab);

async function localDsaLab(req: Request, segments: string[]): Promise<Response> {
  const response = await (req.method === 'GET' ? readDsaLab(req, segments) : writeDsaLab(req, segments));
  if (process.env.VERCEL) response.headers.set('X-Dsa-Plan-Storage', 'sqlite-temporary');
  return response;
}

// Keep cross-instance consistency when Neon is healthy, but allow SQLite
// before a remote-backed handler starts. Never replay a possibly committed save.
const durableDsaLab = withDurableVercelSnapshot(dispatchDsaLab, localDsaLab, {
  fallbackBeforeMutation: true,
});

export async function handleDsaLab(req: Request, segments: string[]): Promise<Response> {
  const isAutoPlan =
    req.method === 'POST' &&
    segments.length === 2 &&
    segments[0] === 'week-plan' &&
    segments[1] === 'auto';

  const response = await (isAutoPlan ? readDsaLab(req, segments) : durableDsaLab(req, segments));
  response.headers.set('Cache-Control', 'no-store');
  // Never present an offline or unconfirmed Vercel save as durable.
  if (process.env.VERCEL) {
    const status = syncStatus('lab_ninja');
    if (!status.enabled || !status.held || status.lastError || status.pending.length || status.failed.length) {
      response.headers.set('X-Dsa-Plan-Storage', 'sqlite-temporary');
    }
  }
  return response;
}
