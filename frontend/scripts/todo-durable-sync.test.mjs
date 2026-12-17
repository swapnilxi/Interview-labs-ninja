/** Tests the actual Vercel To-do policy with disposable SQLite and the source's folder store. */
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { createRequire, Module } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const js = ts.transpileModule(
  readFileSync(new URL('../src/lib/server/neonSync.ts', import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }
).outputText;

function query(file, fn) {
  const db = new DatabaseSync(file);
  try { return fn(db); } finally { db.close(); }
}

function fixture(t, { seed = true, online = true } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'todo-durable-test-'));
  const remote = join(root, 'remote');
  const remoteDb = join(remote, 'lab_ninja.sqlite3');
  const version = join(remote, 'lab_ninja.version');
  const offlineFlag = join(remote, 'OFFLINE');
  const keys = ['VERCEL', 'NEON_DATABASE_URL', 'DATABASE_URL', 'LABNINJA_NEON_SYNC', 'LABNINJA_SYNC_REMOTE_DIR'];
  const environment = keys.map((key) => [key, process.env[key]]);
  t.after(() => {
    for (const [key, val] of environment) {
      if (val === undefined) delete process.env[key];
      else process.env[key] = val;
    }
    rmSync(root, { recursive: true, force: true });
  });
  mkdirSync(remote);
  process.env.VERCEL = '1';
  delete process.env.NEON_DATABASE_URL;
  delete process.env.DATABASE_URL;
  delete process.env.LABNINJA_NEON_SYNC;
  if (online) process.env.LABNINJA_SYNC_REMOTE_DIR = remote;
  else delete process.env.LABNINJA_SYNC_REMOTE_DIR;
  if (seed) {
    query(remoteDb, (db) => db.exec("CREATE TABLE entries (label TEXT); INSERT INTO entries VALUES ('seed');"));
    writeFileSync(version, 'seed-version');
  }
  function worker(name) {
    const path = join(root, name);
    mkdirSync(path);
    const dbFile = join(path, 'lab_ninja.sqlite3');
    const mod = new Module(join(path, 'sync.cjs'));
    mod.filename = join(path, 'sync.cjs');
    mod.require = (id) => {
      if (id === './sqliteReader') return { getWritablePath: () => dbFile };
      if (id === '@neondatabase/serverless') return { Client: class {
        constructor() { throw Error('Live database access is forbidden in this test'); }
      } };
      return require(id);
    };
    mod._compile(js, mod.filename);
    const wrap = (handler, options) => mod.exports.withDurableVercelSnapshot(
      handler,
      async () => { throw Error('Vercel must not use the legacy handler'); },
      options
    );
    const get = wrap(async () => Response.json(query(dbFile,
      (db) => db.prepare('SELECT label FROM entries').all().map((entry) => entry.label))));
    const mutate = (hook, options) => wrap(async (req) => {
      const { label } = await req.json();
      query(dbFile, (db) => db.prepare('INSERT INTO entries VALUES (?)').run(label));
      if (hook) await hook();
      return Response.json({ label }, { status: 201 });
    }, options);
    return { dbFile, get, mutate, wrap };
  }
  return { worker, remoteDb, version, offlineFlag };
}

const get = (worker) => worker.get(new Request('http://test.invalid/api/todo/tasks'));
const post = (worker, label, hook, opts) => worker.mutate(hook, opts)(new Request(
  'http://test.invalid/api/todo/tasks',
  { method: 'POST', body: JSON.stringify({ label }) }
));

test('confirmed write appears on another instance and after a cold start', async (t) => {
  const { worker } = fixture(t);
  const a = worker('A');
  const b = worker('B');
  assert.deepEqual(await (await get(b)).json(), ['seed']);
  const saved = await post(a, 'confirmed');
  assert.equal(saved.status, 201);
  assert.equal(saved.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await (await get(b)).json(), ['seed', 'confirmed']);
  assert.deepEqual(await (await get(worker('replacement'))).json(), ['seed', 'confirmed']);
});

test('missing remote configuration never invokes the handler', async (t) => {
  const { worker } = fixture(t, { online: false });
  const w = worker('A');
  assert.equal((await get(w)).status, 503);
  assert.equal((await post(w, 'never written')).status, 503);
});

test('uninitialized remote does not use or upload a bundled copy', async (t) => {
  const { worker } = fixture(t, { seed: false });
  const w = worker('A');
  query(w.dbFile, (db) => db.exec("CREATE TABLE entries (label TEXT); INSERT INTO entries VALUES ('bundled');"));
  assert.equal((await get(w)).status, 503);
  assert.equal((await post(w, 'never written')).status, 503);
  assert.deepEqual(query(w.dbFile, (db) => db.prepare('SELECT label FROM entries').all().map((v) => v.label)), ['bundled']);
});

test('a warm worker refuses to serve stale data or acknowledge a save during an outage', async (t) => {
  const { worker, offlineFlag } = fixture(t);
  const w = worker('A');
  assert.equal((await get(w)).status, 200);
  writeFileSync(offlineFlag, '');
  assert.equal((await get(w)).status, 503);
  assert.equal((await post(w, 'not accepted')).status, 503);
  rmSync(offlineFlag);
  assert.deepEqual(await (await get(w)).json(), ['seed']);
});

test('an outage during commit rolls back the local copy and never reports success', async (t) => {
  const { worker, offlineFlag } = fixture(t);
  const w = worker('A');
  const result = await post(w, 'not confirmed', () => writeFileSync(offlineFlag, ''));
  assert.equal(result.status, 503);
  assert.match((await result.json()).detail, /confirm the save/);
  assert.deepEqual(query(w.dbFile, (db) => db.prepare('SELECT label FROM entries').all().map((v) => v.label)), ['seed']);
  rmSync(offlineFlag);
  assert.deepEqual(await (await get(worker('B'))).json(), ['seed']);
});

test('a CAS conflict retries ordinary CRUD without losing entries or duplicating the write', async (t) => {
  const { worker, remoteDb, version } = fixture(t);
  let attempts = 0;
  const result = await post(worker('A'), 'local', () => {
    if (++attempts !== 1) return;
    query(remoteDb, (db) => db.exec("INSERT INTO entries VALUES ('other worker')"));
    writeFileSync(version, 'concurrent-version');
  });
  assert.equal(result.status, 201);
  assert.equal(attempts, 2);
  assert.deepEqual(await (await get(worker('B'))).json(), ['seed', 'other worker', 'local']);
});

test('a CAS conflict does not automatically repeat side-effecting handlers', async (t) => {
  const { worker, version } = fixture(t);
  let attempts = 0;
  const result = await post(worker('A'), 'not confirmed', () => {
    attempts++;
    writeFileSync(version, 'concurrent-version');
  }, { retryConflicts: false });
  assert.equal(result.status, 503);
  assert.equal(attempts, 1);
  assert.deepEqual(await (await get(worker('B'))).json(), ['seed']);
});

test('an old local outbox is not replaced or published by the strict wrapper', async (t) => {
  const { worker } = fixture(t);
  const w = worker('A');
  const stateFile = w.dbFile + '.sync.json';
  const old = '{"outbox":[{"id":"do-not-change"}]}';
  writeFileSync(stateFile, old);
  assert.equal((await post(w, 'never written')).status, 503);
  assert.equal((await get(w)).status, 503);
  assert.equal(readFileSync(stateFile, 'utf8'), old);
});

test('ordinary error responses roll back; an explicitly recorded schedule error can persist', async (t) => {
  const { worker } = fixture(t);
  const a = worker('A');
  // Use the same wrapper with a handler that intentionally returns a recorded error.
  const request = () => new Request('http://test.invalid/api/todo/schedules/1/run', { method: 'POST' });
  const recordedError = (label) => async () => {
    query(a.dbFile, (db) => db.prepare('INSERT INTO entries VALUES (?)').run(label));
    return Response.json({ detail: 'Test provider failed' }, { status: 502 });
  };
  assert.equal((await a.wrap(recordedError('discard'))(request())).status, 502);
  assert.deepEqual(await (await get(worker('B'))).json(), ['seed']);
  const opts = { retryConflicts: false, isRecordedFailure: (result) => result.status === 502 };
  assert.equal((await a.wrap(recordedError('recorded'), opts)(request())).status, 502);
  assert.deepEqual(await (await get(worker('C'))).json(), ['seed', 'recorded']);
});
