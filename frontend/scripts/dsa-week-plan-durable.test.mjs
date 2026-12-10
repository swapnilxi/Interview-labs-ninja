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
  const keys = [
    'VERCEL',
    'NEON_DATABASE_URL',
    'DATABASE_URL',
    'LABNINJA_NEON_SYNC',
    'LABNINJA_SYNC_REMOTE_DIR',
  ];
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
    const { handleLabTopics } = load(join(frontend, 'fe-apis/labs/index.ts'));
    return {
      failNextInsert: () => {
        failOnInsert = true;
      },
      aiCalls: () => aiCalls,
      request: (method, path = route, body, token = 'test-one') => {
        const req = new Request(`http://test.invalid/api/dsa/${path}`, {
          method,
          headers: { Authorization: `Bearer ${token}` },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
        return path === 'topics' ? handleLabTopics('dsa', req, [path]) : handleDsaLab(req, path.split('/'));
      },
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

test('SQLite is primary: saves during a Neon outage succeed and are served from SQLite', async (t) => {
  const { worker, offline } = fixture(t);
  const a = worker('A');
  a.failNextInsert(); // Neon goes offline right as the insert runs
  const saved = await a.request('POST', route, {
    name: 'Offline save',
    plan: sample,
    activate: true,
  });
  assert.equal(saved.status, 201);
  const { profile } = await saved.json();
  // The same worker serves it straight from its SQLite file while Neon is down.
  assert.equal(
    (await (await a.request('GET', `${route}/${profile.id}`)).json()).profile.name,
    'Offline save'
  );

  // Still offline: the next save also lands in SQLite (queued behind the first for Neon).
  const second = await a.request('POST', route, { name: 'Second', plan: sample });
  assert.equal(second.status, 201);
  const names = (await (await a.request('GET')).json()).profiles.map((p) => p.name).sort();
  assert.deepEqual(names, ['Offline save', 'Second']);
  assert.ok(offline);
});

test('auto organizer makes no plan write; Vercel without a remote still saves to SQLite', async (t) => {
  const { worker } = fixture(t);
  const a = worker('A', { localMode: true });
  delete process.env.LABNINJA_SYNC_REMOTE_DIR;
  assert.equal((await a.request('GET')).status, 200);
  const created = await a.request('POST', route, { name: 'Local only', plan: sample });
  assert.equal(created.status, 201);
  assert.equal(created.headers.get('x-dsa-plan-storage'), 'sqlite-temporary');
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


test('a new personal question persists in the chosen week and only in its owner’s question bank', async (t) => {
  const { worker } = fixture(t);
  const a = worker('creator');
  const response = await a.request('PUT', 'week-plan', {
    ...sample, profileId: null,
    newQuestion: { name: '  My graph variation  ', brief: 'Try it without a queue.', week: 2, shared: true, owner_id: 2 },
  });
  assert.equal(response.status, 200, await response.clone().text());
  const { question, plan } = await response.json();
  assert.equal(question.name, 'My graph variation');
  assert.equal(question.category, 'User Added');
  assert.equal(question.isShared, false);
  assert.deepEqual(plan.assignments, { graphs: 1, [question.id]: 2 });

  const cold = worker('reload');
  const restored = await (await cold.request('GET', 'week-plan')).json();
  assert.equal(restored.plan.assignments[question.id], 2);
  const mine = await (await cold.request('GET', 'topics')).json();
  const theirs = await (await cold.request('GET', 'topics', undefined, 'test-two')).json();
  assert.deepEqual(mine.find((item) => item.id === question.id)?.brief, 'Try it without a queue.');
  assert.ok(!theirs.some((item) => item.id === question.id));

  // The server keeps the latest plan, even if a concurrent client submits an older version.
  const second = await cold.request('PUT', 'week-plan', {
    ...sample, profileId: plan.profileId,
    newQuestion: { name: 'Another variation', week: 1 },
  });
  const more = await second.json();
  assert.equal(second.status, 200);
  assert.equal(more.plan.assignments[question.id], 2);
  assert.equal(more.plan.assignments[more.question.id], 1);
});

test('capacity, wrong week, stale active plan and foreign account leave no orphan personal question', async (t) => {
  const { worker } = fixture(t);
  const a = worker('creator');
  const full = { weeks: 2, assignments: Object.fromEntries(Array.from({ length: 7 }, (_, i) => [`q${i}`, 1])) };
  const created = await (await a.request('PUT', 'week-plan', { ...full, profileId: null })).json();
  for (const [expected, profileId, week, token] of [
    [422, created.plan.profileId, 1, 'test-one'],
    [422, created.plan.profileId, 3, 'test-one'],
    [409, null, 2, 'test-one'],
    [409, created.plan.profileId, 2, 'test-two'],
  ]) {
    const rejected = await a.request('PUT', 'week-plan', {
      ...full, profileId, newQuestion: { name: 'Should never be saved', week },
    }, token);
    assert.equal(rejected.status, expected, await rejected.clone().text());
  }
  for (const token of ['test-one', 'test-two']) {
    const mine = await (await a.request('GET', 'topics', undefined, token)).json();
    assert.ok(!mine.some((item) => item.name === 'Should never be saved'));
  }
});
