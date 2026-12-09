/** Exercises the real DSA handlers and sync policy against disposable SQLite snapshots. */
import assert from 'node:assert/strict';
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createRequire, Module } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const frontend = fileURLToPath(new URL('..', import.meta.url));
const transpiled = new Map();
const entry = join(frontend, 'fe-apis/dsaLab/index.ts');
const route = 'week-plan/profiles';
const sample = { weeks: 2, assignments: { graphs: 1 }, order: ['graphs'], labels: { 1: 'Graphs' } };

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'dsa-durable-test-'));
  const remote = join(root, 'remote');
  const offline = join(remote, 'OFFLINE');
  const remoteDb = join(remote, 'lab_ninja.sqlite3');
  const keys = ['VERCEL', 'NEON_DATABASE_URL', 'DATABASE_URL', 'LABNINJA_NEON_SYNC', 'LABNINJA_SYNC_REMOTE_DIR'];
  const env = keys.map((key) => [key, process.env[key]]);
  t.after(() => {
    for (const [key, value] of env) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    rmSync(root, { recursive: true, force: true });
  });

  mkdirSync(remote);
  const seed = new DatabaseSync(remoteDb);
  seed.exec(
    "CREATE TABLE users (id INTEGER PRIMARY KEY, status TEXT); INSERT INTO users VALUES (1, 'approved'), (2, 'approved');"
  );
  seed.close();
  writeFileSync(join(remote, 'lab_ninja.version'), 'first-version');
  process.env.VERCEL = '1';
  delete process.env.NEON_DATABASE_URL;
  delete process.env.DATABASE_URL;
  delete process.env.LABNINJA_NEON_SYNC;
  process.env.LABNINJA_SYNC_REMOTE_DIR = remote;

  function worker(name, { localMode = false } = {}) {
    const local = join(root, name);
    mkdirSync(local);
    const dbFile = join(local, 'lab_ninja.sqlite3');
    if (localMode) copyFileSync(remoteDb, dbFile);
    const cache = new Map();
    let failOnInsert = false;
    let aiCalls = 0;
    function openDb() {
      const db = new DatabaseSync(dbFile);
      const prepare = db.prepare.bind(db);
      db.prepare = (sql) => {
        const stmt = prepare(sql);
        if (failOnInsert && /^\s*INSERT INTO dsa_week_plan_profiles\b/i.test(sql)) {
          const run = stmt.run.bind(stmt);
          stmt.run = (...args) => {
            const result = run(...args);
            failOnInsert = false;
            writeFileSync(offline, '');
            return result;
          };
        }
        return stmt;
      };
      return { db, filePath: dbFile };
    }
    function load(path) {
      if (cache.has(path)) return cache.get(path).exports;
      let output = transpiled.get(path);
      if (!output) {
        output = ts.transpileModule(readFileSync(path, 'utf8'), {
          compilerOptions: {
            target: ts.ScriptTarget.ES2022,
            module: ts.ModuleKind.CommonJS,
            esModuleInterop: true,
          },
        }).outputText;
        transpiled.set(path, output);
      }
      const mod = new Module(path);
      mod.filename = path;
      cache.set(path, mod);
      mod.require = (id) => {
        if (id === 'next/server') return { NextResponse: Response };
        if (id === '@neondatabase/serverless')
          return {
            Client: class {
              constructor() {
                throw Error('Live database access is forbidden in this test');
              }
            },
          };
        if (id === './sqliteReader') return { getWritablePath: () => dbFile };
        if (id === '../_shared/db')
          return {
            getDbPath: () => dbFile,
            getSQLiteDatabase: openDb,
            getUserFromAuthHeader: (header) =>
              header === 'Bearer test-one'
                ? { id: 1 }
                : header === 'Bearer test-two'
                  ? { id: 2 }
                  : null,
          };
        if (id === '../ai')
          return {
            callAIText: async () => {
              aiCalls++;
              return '{"weeks":[{"week":1,"topicIds":["graphs"]}]}';
            },
            extractJsonObject: JSON.parse,
          };
        if (id.startsWith('.') || id.startsWith('@/')) {
          const target = id.startsWith('@/')
            ? join(frontend, 'src', id.slice(2))
            : resolve(dirname(path), id);
          const found = [target + '.ts', join(target, 'index.ts')].find(existsSync);
          if (!found) throw Error(`Unknown import ${id} in ${path}`);
          return load(found);
        }
        return require(id);
      };
      mod._compile(output, path);
      return mod.exports;
    }
    const { handleDsaLab } = load(entry);
    return {
      failNextInsert: () => {
        failOnInsert = true;
      },
      aiCalls: () => aiCalls,
      request: (method, path = route, body, token = 'test-one') =>
        handleDsaLab(
          new Request(`http://test.invalid/api/dsa/${path}`, {
            method,
            headers: { Authorization: `Bearer ${token}` },
            ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          }),
          path.split('/')
        ),
    };
  }
  return { worker, offline };
}

test('a confirmed plan can be found, activated, renamed and deleted on different workers', async (t) => {
  const { worker } = fixture(t);
  const a = worker('A');
  const b = worker('B');
  assert.deepEqual(await (await b.request('GET')).json(), { profiles: [], activeId: null });
  const created = await a.request('POST', route, { name: 'Graph practice', plan: sample });
  assert.equal(created.status, 201);
  assert.equal(created.headers.get('cache-control'), 'no-store');
  const { profile } = await created.json();
  const activate = await b.request('POST', `${route}/${profile.id}/activate`);
  assert.equal(activate.status, 200);
  assert.equal((await activate.json()).plan.name, profile.name);
  const renamed = await a.request('PATCH', `${route}/${profile.id}`, { name: 'Graphs revision' });
  assert.equal(renamed.status, 200);
  const restarted = worker('cold');
  assert.equal(
    (await (await restarted.request('GET', `${route}/${profile.id}`)).json()).profile.name,
    'Graphs revision'
  );
  assert.equal(
    (await restarted.request('GET', `${route}/${profile.id}`, undefined, 'test-two')).status,
    404
  );
  assert.equal((await restarted.request('DELETE', `${route}/${profile.id}`)).status, 200);
  assert.equal((await a.request('GET', `${route}/${profile.id}`)).status, 404);
});

test('an outage at commit does not return a ghost plan; the warm instance can retry', async (t) => {
  const { worker, offline } = fixture(t);
  const a = worker('A');
  a.failNextInsert();
  const failed = await a.request('POST', route, {
    name: 'Interrupted',
    plan: sample,
    activate: true,
  });
  assert.equal(failed.status, 503);
  assert.match((await failed.json()).detail, /confirm the save/i);

  rmSync(offline);
  const b = worker('B');
  // Retry the same warm worker first: it may have attempted lazy schema initialization before rollback.
  assert.deepEqual(await (await a.request('GET')).json(), { profiles: [], activeId: null });
  assert.equal((await b.request('POST', `${route}/1/activate`)).status, 404);
  const retry = await a.request('POST', route, { name: 'Recovered', plan: sample, activate: true });
  assert.equal(retry.status, 201);
  const { profile } = await retry.json();
  const active = await b.request('GET', 'week-plan');
  assert.equal((await active.json()).plan.profileId, profile.id);
});

test('missing Neon configuration allows SQLite plan CRUD with a temporary-storage warning', async (t) => {
  const { worker } = fixture(t);
  const a = worker('A', { localMode: true });
  delete process.env.LABNINJA_SYNC_REMOTE_DIR;
  const list = await a.request('GET');
  assert.equal(list.status, 200);
  assert.equal(list.headers.get('x-dsa-plan-storage'), 'sqlite-temporary');
  const saved = await a.request('POST', route, { name: 'Local plan', plan: sample, activate: true });
  assert.equal(saved.status, 201);
  assert.equal(saved.headers.get('x-dsa-plan-storage'), 'sqlite-temporary');
  const active = await a.request('GET', 'week-plan');
  assert.equal((await active.json()).plan.name, 'Local plan');
  const auto = await a.request('POST', 'week-plan/auto', { answers: {}, topics: [] });
  assert.equal(auto.status, 422);
  assert.equal(a.aiCalls(), 0);
});

test('non-Vercel development still saves and reloads plans without a remote', async (t) => {
  const { worker } = fixture(t);
  const dev = worker('local', { localMode: true });
  delete process.env.VERCEL;
  delete process.env.LABNINJA_SYNC_REMOTE_DIR;
  const created = await dev.request('POST', route, {
    name: 'Local plan',
    plan: sample,
    activate: true,
  });
  assert.equal(created.status, 201);
  const active = await dev.request('GET', 'week-plan');
  assert.equal(active.status, 200);
  assert.equal((await active.json()).plan.name, 'Local plan');
});

test('configured but unreachable Neon permits temporary local plan edits on a cold worker', async (t) => {
  const { worker, offline } = fixture(t);
  const a = worker('offline-local', { localMode: true });
  writeFileSync(offline, '');
  const list = await a.request('GET');
  assert.equal(list.status, 200);
  assert.equal(list.headers.get('x-dsa-plan-storage'), 'sqlite-temporary');
  const saved = await a.request('POST', route, { name: 'Offline study', plan: sample, activate: true });
  assert.equal(saved.status, 201);
  assert.equal(saved.headers.get('x-dsa-plan-storage'), 'sqlite-temporary');
  const active = await a.request('GET', 'week-plan');
  assert.equal((await active.json()).plan.name, 'Offline study');
});
