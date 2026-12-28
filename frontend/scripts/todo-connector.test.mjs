// Run with Node 22.15+; the only database is an in-memory synthetic fixture.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { registerHooks } from 'node:module';
import { createHash } from 'node:crypto';

const raw = new DatabaseSync(':memory:');
const db = {
  exec: sql => raw.exec(sql),
  get: (sql, ...params) => raw.prepare(sql).get(...params),
  all: (sql, ...params) => raw.prepare(sql).all(...params),
  run: (sql, ...params) => raw.prepare(sql).run(...params),
  transaction: fn => { raw.exec('BEGIN'); try { const result = fn(); raw.exec('COMMIT'); return result; } catch (err) { raw.exec('ROLLBACK'); throw err; } },
};
process.env.LABNINJA_JWT_SECRET = 'synthetic-only-key-for-connector-tests-123456789';
process.env.LABNINJA_MCP_ORIGIN = 'https://labs.example.test';
globalThis.__connectorTestDb = db;
const stub = 'data:text/javascript,' + encodeURIComponent(`
  export const withTodoDb = fn => fn(globalThis.__connectorTestDb);
  export const parseJson = (v, fallback) => { try { return JSON.parse(v) ?? fallback; } catch { return fallback; } };
  export class HttpError extends Error { constructor(status, detail) { super(detail); this.status=status; this.detail=detail; } }
  export function requireTodoUser(req) {
    if (req.headers.get('authorization') !== 'Bearer test-account') throw new HttpError(401, 'Not authenticated');
    return { id: 1, session_version: 0, status: 'approved' };
  }
`);
const hook = registerHooks({
  resolve(specifier, context, next) {
    if (specifier.endsWith('/_shared')) return { url: stub, shortCircuit: true };
    if (context.parentURL?.includes('/fe-apis/todo/') && specifier.startsWith('.') && !specifier.endsWith('.ts')) {
      return next(specifier + '.ts', context);
    }
    return next(specifier, context);
  },
});
const { ensureTodoSchema } = await import('../fe-apis/todo/schema.ts');
const { createGroup, createItem, updateGroup, listGroups } = await import('../fe-apis/todo/routines/db.ts');
const { workspaceContext } = await import('../fe-apis/todo/agent/context.ts');
const oauth = await import('../fe-apis/todo/connector/oauth.ts');
const { mcp } = await import('../fe-apis/todo/connector/mcp.ts');
const { listRecords, sectionNames } = await import('../fe-apis/todo/connector/data.ts');
ensureTodoSchema(db);
raw.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY, status TEXT, session_version INTEGER);
  INSERT INTO users VALUES (1,'approved',0),(2,'approved',0);
  INSERT INTO tasks (id,title,user_id) VALUES (1,'Visible task',1),(2,'Private other task',2),(3,'Child',1);
  UPDATE tasks SET parent_id=1 WHERE id=3;
  INSERT INTO task_notes (task_id,content,user_id) VALUES (1,'my note',1),(2,'other note',2);`);
const dailies = listGroups(1).find(g => g.kind === 'dailies');
updateGroup(dailies.id, 1, { description: 'Daily purpose' });
const routine = createGroup(1, 'Weekly', { days: [1], description: 'Weekly purpose' });
const item = createItem(1, dailies.id, 'Meditation', { notes: 'Do 10 minutes' });
raw.prepare('UPDATE routine_items SET done_on=? WHERE id=?').run('2026-12-26',item.id);
createGroup(2, 'Other user', { description: 'Never return this' });

const base = 'https://labs.example.test/api/labs-context/';
const request = (path, method='POST', body, authorization) => new Request(base + path, {
  method, headers: { 'Content-Type':'application/json', Origin:'https://labs.example.test', ...(authorization ? {Authorization:authorization}: {}) },
  ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) })
});
test('routine descriptions, day rollover, scoped pagination and all section columns', () => {
  const early = workspaceContext(1, '2026-12-27', 7);
  const late = workspaceContext(1, '2026-12-27', 8);
  assert.equal(early.routines.find(g => g.kind === 'dailies').description, 'Daily purpose');
  assert.equal(early.routines.find(g => g.kind === 'dailies').items[0].description, 'Do 10 minutes');
  assert.equal(early.routines.find(g => g.kind === 'dailies').items[0].done_today, true);
  assert.equal(late.routines.find(g => g.kind === 'dailies').items[0].done_today, false);
  assert.equal(early.routines.find(g => g.id === routine.id).active_today, false);
  assert.ok(!JSON.stringify(early).includes('Other user'));
  for (const section of sectionNames) assert.doesNotThrow(() => listRecords(1, { section }));
  assert.deepEqual(listRecords(1,{section:'tasks',limit:1}).records.map(t=>t.id), [1]);
  assert.deepEqual(listRecords(1,{section:'tasks',after_id:1}).records.map(t=>t.id), [3]);
});

test('OAuth PKCE, isolation, rotation and revocation', async () => {
  const redirect = 'https://chatgpt.com/connector_platform_oauth_redirect';
  const denied = await oauth.register(request('register','POST',{redirect_uris:['https://attacker.test/callback']}));
  assert.equal(denied.status,400);
  const registration = await (await oauth.register(request('register','POST',{redirect_uris:[redirect], token_endpoint_auth_method:'none'}))).json();
  const verifier = 'v'.repeat(43);
  const code_challenge = createHash('sha256').update(verifier).digest('base64url');
  const body = {client_id:registration.client_id, redirect_uri:redirect, code_challenge, code_challenge_method:'S256',
    response_type:'code', resource:oauth.resource(), scope:'todo.read',state:'test-state',approve:true};
  await assert.rejects(oauth.consent(request('consent','POST',body)));
  const approval = await (await oauth.consent(request('consent','POST',body,'Bearer test-account'))).json();
  const callback = new URL(approval.redirect);
  assert.equal(callback.searchParams.get('state'),'test-state');
  assert.equal(callback.searchParams.get('iss'),'https://labs.example.test');
  const tokenForm = new URLSearchParams({grant_type:'authorization_code',client_id:registration.client_id,
    code:callback.searchParams.get('code'),redirect_uri:redirect,resource:oauth.resource(),code_verifier:verifier});
  const bad = new URLSearchParams(tokenForm); bad.set('code_verifier','x'.repeat(43));
  assert.equal((await oauth.exchange(request('token','POST',bad.toString()))).status,400);
  const token = await (await oauth.exchange(request('token','POST',tokenForm.toString()))).json();
  assert.ok(token.access_token);
  assert.equal((await oauth.exchange(request('token','POST',tokenForm.toString()))).status,400);
  const rpc = (name,args,access=token.access_token) => mcp(request('mcp','POST',{jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}},access ? 'Bearer '+access : undefined));
  assert.equal((await rpc('get_workspace_overview',{timezone:'Asia/Kolkata'},null)).status,401);
  const task = await (await rpc('get_task_context',{task_id:1})).json();
  const detail = JSON.parse(task.result.content[0].text);
  assert.deepEqual(detail.tasks.map(t=>t.id),[1,3]);
  assert.equal(detail.notes[0].content,'my note');
  assert.equal((await (await rpc('get_task_context',{task_id:2})).json()).result.isError,true);
  const refresh = new URLSearchParams({grant_type:'refresh_token',client_id:registration.client_id,refresh_token:token.refresh_token,resource:oauth.resource()});
  const rotated = await (await oauth.exchange(request('token','POST',refresh.toString()))).json();
  assert.ok(rotated.access_token);
  assert.equal((await rpc('get_workspace_overview',{timezone:'Asia/Kolkata'})).status,401);
  assert.equal((await oauth.exchange(request('token','POST',refresh.toString()))).status,400);
  assert.equal((await oauth.connections(request('connections','DELETE',undefined,'Bearer test-account'))).status,200);
  assert.equal((await rpc('get_workspace_overview',{timezone:'Asia/Kolkata'},rotated.access_token)).status,401);
});
test.after(() => { hook.deregister(); raw.close(); delete globalThis.__connectorTestDb; });
