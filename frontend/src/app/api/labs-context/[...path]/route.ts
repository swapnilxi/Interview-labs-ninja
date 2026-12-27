import { withDurableVercelSnapshot } from '@/lib/server/neonSync';
import { HttpError } from 'fe-apis/todo/_shared';
import { mcp } from 'fe-apis/todo/connector/mcp';
import { consent, connections, exchange, register, resourceMetadata, serverMetadata, json, origin } from 'fe-apis/todo/connector/oauth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ path: string[] }> };
async function databaseRoute(req: Request, path: string): Promise<Response> {
  try {
    if (path === 'mcp') return await mcp(req);
    if (path === 'connections' && ['GET', 'DELETE'].includes(req.method)) return await connections(req);
    if (path === 'consent' && req.method === 'POST') return await consent(req);
    if (path === 'token' && req.method === 'POST') return await exchange(req);
    return json({ detail: 'Method not allowed' }, 405);
  } catch (err) {
    if (err instanceof HttpError) return json({ detail: err.detail }, err.status);
    if (err instanceof SyntaxError) return json({ error: 'invalid_request' }, 400);
    return json({ detail: 'Connector temporarily unavailable' }, 503);
  }
}
const durable = withDurableVercelSnapshot(databaseRoute, databaseRoute, { updatedBy: 'todo-connector', retryConflicts: false });

async function handle(req: Request, ctx: Ctx) {
  const path = (await ctx.params).path.join('/');
  if (new URL(req.url).origin !== origin()) return json({ detail: 'Use the configured Labs Ninja connector origin.' }, 400);
  try {
    if (path === 'resource-metadata' && req.method === 'GET') return resourceMetadata();
    if (path === 'server-metadata' && req.method === 'GET') return serverMetadata();
    if (path === 'register' && req.method === 'POST') return await register(req);
    return await durable(req, path);
  } catch (err) {
    return json({ error: err instanceof SyntaxError ? 'invalid_request' : 'temporarily_unavailable' }, err instanceof SyntaxError ? 400 : 503);
  }
}
export { handle as GET, handle as POST, handle as DELETE };
