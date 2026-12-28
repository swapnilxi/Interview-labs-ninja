import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { withTodoDb, requireTodoUser, HttpError, type TodoDb } from '../_shared';

export const scope = 'todo.read';
export const origin = () => (process.env.LABNINJA_MCP_ORIGIN || 'https://labs-ninja.vercel.app').replace(/\/$/, '');
export const resource = () => origin() + '/api/labs-context/mcp';
export const metadata = () => origin() + '/.well-known/oauth-protected-resource/api/labs-context/mcp';
const base = () => origin() + '/api/labs-context';
const now = () => Math.floor(Date.now() / 1000);
const random = () => randomBytes(32).toString('base64url');
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const challenge = (verifier: string) => createHash('sha256').update(verifier).digest('base64url');
const secret = () => {
  const value = process.env.LABNINJA_JWT_SECRET;
  if (!value || value === 'dev-secret-lab-ninja-key' || value.length < 32) throw new HttpError(503, 'Connector authentication is not configured.');
  return value;
};
const sign = (value: string) => createHmac('sha256', secret()).update('labs-context-client-v1:' + value).digest('base64url');
function same(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

function allowedRedirect(uri: string): boolean {
  if (uri.length > 500) return false;
  try {
    const u = new URL(uri);
    if (u.protocol !== 'https:' || u.username || u.password || u.hash || u.search) return false;
    // ChatGPT's documented stable and per-connector callbacks. Other trusted clients are exact-match opt-ins.
    return (u.origin === 'https://chatgpt.com' &&
      (u.pathname === '/connector_platform_oauth_redirect' || /^\/connector\/oauth\/[A-Za-z0-9_-]+$/.test(u.pathname))) ||
      (process.env.LABNINJA_MCP_REDIRECTS || '').split(',').map(s => s.trim()).includes(uri);
  } catch { return false; }
}
function clientRedirect(client: string): string | null {
  if (client.length > 1500) return null;
  const [payload, sig, extra] = client.split('.');
  if (!payload || !sig || extra || !same(sign(payload), sig)) return null;
  try {
    const value = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return typeof value.redirect === 'string' && allowedRedirect(value.redirect) ? value.redirect : null;
  } catch { return null; }
}

export function json(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}
const oauthError = (error: string, status = 400) => json({ error }, status);
export function unauthorized() {
  return json({ error: 'invalid_token' }, 401, { 'WWW-Authenticate': `Bearer resource_metadata="${metadata()}", scope="${scope}"` });
}

function schema(db: TodoDb) {
  db.exec(`CREATE TABLE IF NOT EXISTS todo_connector_codes (
    code_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, session_version INTEGER NOT NULL,
    client_id TEXT NOT NULL, redirect_uri TEXT NOT NULL, challenge TEXT NOT NULL, resource TEXT NOT NULL, expires INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS todo_connector_grants (
    access_hash TEXT PRIMARY KEY, refresh_hash TEXT NOT NULL UNIQUE, user_id INTEGER NOT NULL, session_version INTEGER NOT NULL,
    client_id TEXT NOT NULL, resource TEXT NOT NULL, access_expires INTEGER NOT NULL, refresh_expires INTEGER NOT NULL, created INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_connector_codes_user ON todo_connector_codes(user_id);
  CREATE INDEX IF NOT EXISTS idx_connector_grants_user ON todo_connector_grants(user_id);`);
}
function active(db: TodoDb, row: {user_id: number; session_version: number}) {
  const user = db.get('SELECT status, session_version FROM users WHERE id = ?', row.user_id);
  return user?.status === 'approved' && Number(user.session_version ?? 0) === row.session_version;
}

export function resourceMetadata() {
  return json({ resource: resource(), authorization_servers: [origin()], scopes_supported: [scope], bearer_methods_supported: ['header'] });
}
export function serverMetadata() {
  return json({ issuer: origin(), authorization_endpoint: origin() + '/ai-todo/connect',
    token_endpoint: base() + '/token', registration_endpoint: base() + '/register',
    response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'],
    token_endpoint_auth_methods_supported: ['none'], code_challenge_methods_supported: ['S256'],
    scopes_supported: [scope], authorization_response_iss_parameter_supported: true });
}

export async function register(req: Request) {
  const body = await req.json();
  const redirects = body?.redirect_uris;
  if (!Array.isArray(redirects) || redirects.length !== 1 || typeof redirects[0] !== 'string' ||
      !allowedRedirect(redirects[0]) || (body.token_endpoint_auth_method && body.token_endpoint_auth_method !== 'none')) return oauthError('invalid_client_metadata');
  const payload = Buffer.from(JSON.stringify({ redirect: redirects[0], nonce: random() })).toString('base64url');
  return json({ client_id: payload + '.' + sign(payload), redirect_uris: redirects, token_endpoint_auth_method: 'none',
    grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], scope }, 201);
}

function validateAuthorization(body: Record<string, unknown>) {
  const client = typeof body.client_id === 'string' ? body.client_id : '';
  const redirect = clientRedirect(client);
  if (!redirect || redirect !== body.redirect_uri || body.response_type !== 'code' ||
      body.code_challenge_method !== 'S256' || typeof body.code_challenge !== 'string' ||
      !/^[A-Za-z0-9_-]{43}$/.test(body.code_challenge) || body.resource !== resource() ||
      (body.scope !== undefined && body.scope !== scope) ||
      (body.state !== undefined && (typeof body.state !== 'string' || body.state.length > 2048))) return null;
  return { client, redirect, challenge: body.code_challenge, state: typeof body.state === 'string' ? body.state : null };
}

export async function consent(req: Request) {
  const user = requireTodoUser(req);
  secret();
  if (req.headers.get('origin') !== origin()) return oauthError('invalid_request');
  const body = await req.json();
  const checked = validateAuthorization(body);
  if (!checked || body.approve !== true) return oauthError('invalid_request');
  const code = random();
  return withTodoDb(db => {
    schema(db);
    db.transaction(() => {
      db.run('DELETE FROM todo_connector_codes WHERE user_id = ? OR expires <= ?', user.id, now());
      db.run('INSERT INTO todo_connector_codes VALUES (?, ?, ?, ?, ?, ?, ?, ?)', hash(code), user.id,
        Number(user.session_version ?? 0), checked.client, checked.redirect, checked.challenge, resource(), now() + 300);
    });
    const redirect = new URL(checked.redirect);
    redirect.searchParams.set('code', code);
    redirect.searchParams.set('iss', origin());
    if (checked.state !== null) redirect.searchParams.set('state', checked.state);
    return json({ redirect: redirect.toString() });
  });
}

export async function exchange(req: Request) {
  secret();
  const form = new URLSearchParams(await req.text());
  const client = form.get('client_id') ?? '';
  const redirect = clientRedirect(client);
  if (!redirect) return oauthError('invalid_client', 401);
  const kind = form.get('grant_type');
  if (kind !== 'authorization_code' && kind !== 'refresh_token') return oauthError('unsupported_grant_type');
  if (form.get('resource') !== resource() && !(kind === 'refresh_token' && !form.has('resource'))) return oauthError('invalid_target');
  if (form.has('scope') && form.get('scope') !== scope) return oauthError('invalid_scope');
  return withTodoDb(db => {
    schema(db);
    return db.transaction(() => {
      let row;
      if (kind === 'authorization_code') {
        const code = form.get('code') ?? '', verifier = form.get('code_verifier') ?? '';
        if (!/^[A-Za-z0-9_-]{43}$/.test(code) || !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return oauthError('invalid_grant');
        row = db.get('SELECT * FROM todo_connector_codes WHERE code_hash = ?', hash(code));
        if (!row || row.expires <= now() || row.client_id !== client || row.resource !== resource() || row.redirect_uri !== form.get('redirect_uri') ||
            !same(row.challenge, challenge(verifier)) || !active(db, row as {user_id: number; session_version: number})) return oauthError('invalid_grant');
        db.run('DELETE FROM todo_connector_codes WHERE code_hash = ?', hash(code));
      } else {
        const refresh = form.get('refresh_token') ?? '';
        if (!/^[A-Za-z0-9_-]{43}$/.test(refresh)) return oauthError('invalid_grant');
        row = db.get('SELECT * FROM todo_connector_grants WHERE refresh_hash = ?', hash(refresh));
        if (!row || row.refresh_expires <= now() || row.client_id !== client || row.resource !== resource() || !active(db, row as {user_id: number; session_version: number})) return oauthError('invalid_grant');
        db.run('DELETE FROM todo_connector_grants WHERE refresh_hash = ?', hash(refresh));
      }
      const access = random(), refresh = random(), expiresIn = 3600;
      db.run('DELETE FROM todo_connector_grants WHERE refresh_expires <= ? OR (user_id = ? AND client_id = ?)', now(), row.user_id, client);
      db.run('INSERT INTO todo_connector_grants VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', hash(access), hash(refresh), row.user_id,
        row.session_version, client, resource(), now() + expiresIn, now() + 90 * 86400, now());
      return json({ access_token: access, token_type: 'Bearer', expires_in: expiresIn, refresh_token: refresh, scope });
    });
  });
}

export function connectorUser(req: Request): number | null {
  const bearer = req.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]{43})$/i)?.[1];
  if (!bearer) return null;
  secret();
  return withTodoDb(db => {
    schema(db);
    const row = db.get('SELECT * FROM todo_connector_grants WHERE access_hash = ?', hash(bearer));
    return row && row.resource === resource() && row.access_expires > now() && active(db, row as {user_id: number; session_version: number}) ? Number(row.user_id) : null;
  });
}
export async function connections(req: Request) {
  const user = requireTodoUser(req);
  secret();
  return withTodoDb(db => {
    schema(db);
    if (req.method === 'DELETE') {
      db.transaction(() => {
        db.run('DELETE FROM todo_connector_grants WHERE user_id = ?', user.id);
        db.run('DELETE FROM todo_connector_codes WHERE user_id = ?', user.id);
      });
      return json({ revoked: true });
    }
    const count = db.get('SELECT COUNT(*) AS n FROM todo_connector_grants WHERE user_id = ? AND refresh_expires > ? AND session_version = ?', user.id, now(), Number(user.session_version ?? 0));
    return json({ connections: Number(count?.n ?? 0), resource: resource() });
  });
}
