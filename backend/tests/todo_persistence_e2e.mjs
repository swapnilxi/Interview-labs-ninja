/**
 * Run: node --test backend/tests/todo_persistence_e2e.mjs (Node 22+, frontend dependencies installed).
 * Set TODO_E2E_VERCEL=1 to also exercise Vercel's persistence policy, without a deployed server.
 * Uses real Next route exports over localhost, separate worker processes, synthetic SQLite, and the
 * built-in folder sync stand-in. No Next build, browser, live account, service, or existing DB is used.
 */
import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import { fork } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire, Module } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';
import { test } from 'node:test';

const here = fileURLToPath(import.meta.url);
const frontend = fileURLToPath(new URL('../../frontend/', import.meta.url));
const require = createRequire(join(frontend, 'package.json'));
const vercelMode = process.env.TODO_E2E_VERCEL === '1';
const ACTIVITIES = [
  '/tasks/tree', '/quick-tasks/today', '/routines', '/projects', '/goals/tree', '/schedules',
];

if (process.argv.includes('--worker')) {
  await runWorker();
} else {
  test('real To-do routes persist CRUD and moves across disposable workers and isolate accounts',
    { timeout: 90_000 }, async (t) => {
      const state = mkdtempSync(join(tmpdir(), 'todo-api-e2e-'));
      const remote = join(state, 'remote');
      mkdirSync(remote);
      const secret = randomBytes(32).toString('hex');
      const tokens = [1, 2].map((id) => issueToken(id, secret));
      seed(remote);
      const workers = new Set();
      t.after(async () => {
        await Promise.all([...workers].map(stop));
        rmSync(state, { recursive: true, force: true });
      });
      async function start(tag) {
        const dir = join(state, tag);
        mkdirSync(dir);
        // Each worker starts with a syntactically valid but empty/old local file. It must load
        // both users and saved records from the shared snapshot; never from the checkout.
        const db = new DatabaseSync(join(dir, 'lab_ninja.sqlite3'));
        db.exec('CREATE TABLE local_only_marker (id INT)');
        db.close();
        const proc = fork(here, ['--worker'], {
          // --test here would make the child start the parent test instead of the web server.
          execArgv: [], stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
          env: {
            PATH: process.env.PATH, HOME: state, TZ: 'UTC', NO_PROXY: '127.0.0.1,localhost',
            NODE_ENV: 'test', LABNINJA_DB_DIR: dir, LABNINJA_SYNC_REMOTE_DIR: remote,
            LABNINJA_SYNC_TAG: tag, LABNINJA_JWT_SECRET: secret,
            ...(vercelMode ? { VERCEL: '1', TMPDIR: dir } : {}),
          },
        });
        workers.add(proc);
        const port = await new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('worker startup timed out: ' + tag)), 12_000);
          proc.once('message', (message) => { clearTimeout(timer); resolve(message.port); });
          proc.once('error', (error) => { clearTimeout(timer); reject(error); });
          proc.once('exit', (code) => { clearTimeout(timer); reject(new Error('worker ' + tag + ' exited: ' + code)); });
        });
        const call = async (method, path, body, user = 0, status) => {
          assert.match(path, /^\//);
          const res = await fetch('http://127.0.0.1:' + port + '/api/todo' + path, {
            method, headers: {
              ...(user === null ? {} : { Authorization: 'Bearer ' + tokens[user] }),
              ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
            },
            body: body === undefined ? undefined : JSON.stringify(body),
            signal: AbortSignal.timeout(6_000),
          });
          const raw = await res.text();
          assert.ok(status === undefined ? res.ok : res.status === status,
            method + ' ' + path + ' returned ' + res.status + ': ' + raw);
          return raw ? JSON.parse(raw) : null;
        };
        return { call, proc };
      }
      const [a, b] = await Promise.all([start('A'), start('B')]);

      await t.test('Smart To-do task, child, notes, completion and clear date', async () => {
        await a.call('GET', '/tasks/tree', undefined, null, 401);
        const task = await a.call('POST', '/tasks', {
          title: 'Synthetic Smart task', priority: 'p1', due_date: '2040-01-02', context: 'Synthetic task context',
        });
        assert.ok(Number.isInteger(task.id));
        const childTask = await a.call('POST', '/tasks', { title: 'Synthetic subtask', parent_id: task.id });
        const note = await a.call('POST', '/tasks/' + task.id + '/notes', { content: 'Synthetic task note' });
        assert.ok(note.id);
        const updated = await a.call('PATCH', '/tasks/' + task.id, { status: 'done', due_date: null });
        assert.equal(updated.status, 'done');
        assert.equal(updated.due_date, null);
        assert.deepEqual((await a.call('GET', '/tasks/' + task.id + '/children')).map((v) => v.id), [childTask.id]);
        assert.equal((await a.call('GET', '/tasks/' + task.id + '/notes'))[0].content, note.content);
        await a.call('GET', '/tasks/' + task.id, undefined, 1, 404);
        await a.call('PATCH', '/tasks/' + task.id, { title: 'Wrong account' }, 1, 404);
        await a.call('DELETE', '/tasks/' + task.id, undefined, 1, 404);
        assert.equal((await b.call('GET', '/tasks/' + task.id)).status, 'done');
      });

      await t.test('Quick Daily completion and Routines create, rename, completion and moves', async () => {
        const quick = await a.call('POST', '/quick-tasks', { title: 'Synthetic quick task', quadrant: 'do_now' });
        const completed = await a.call('PATCH', '/quick-tasks/' + quick.id, { done: 1 });
        assert.ok(completed.done);
        assert.ok(contains(await a.call('GET', '/quick-tasks/today'), quick.title));
        const routines = await a.call('GET', '/routines');
        assert.ok(contains(routines, 'Dailies'));
        const group = await a.call('POST', '/routines/groups', { name: 'Synthetic routine', days: [1, 3, 5] });
        const item = await a.call('POST', '/routines/groups/' + group.id + '/items', {
          title: 'Synthetic routine item', priority: 'p2', notes: 'Synthetic routine note',
        });
        const updated = await a.call('PATCH', '/routines/items/' + item.id, {
          title: 'Synthetic routine renamed', done_on: '2040-01-02',
        });
        assert.equal(updated.done_on, '2040-01-02');
        await until(async () => contains(await b.call('GET', '/routines'), updated.title));
        await a.call('PATCH', '/routines/items/' + item.id, { title: 'Wrong account' }, 1, 404);
        await a.call('POST', '/quick-tasks/' + quick.id + '/move-to-routine', { group_id: group.id }, 1, 404);
        const quickMove = await a.call('POST', '/quick-tasks/' + quick.id + '/move-to-routine', { group_id: group.id });
        const movedQuickItem = quickMove.item;
        assert.equal(movedQuickItem.title, quick.title);
        assert.ok(!contains(await a.call('GET', '/quick-tasks/today'), quick.title));
        const moved = await a.call('POST', '/routines/items/' + item.id + '/move-out', { to: 'task' });
        assert.equal(moved.task.title, updated.title);
        assert.equal(moved.task.context, item.notes);
        assert.ok(!contains(await a.call('GET', '/routines'), updated.title));
        const structured = await a.call('POST', '/tasks', { title: 'Synthetic structured task' });
        const detail = await a.call('POST', '/tasks', { title: 'Synthetic required child', parent_id: structured.id });
        const note = await a.call('POST', '/tasks/' + structured.id + '/notes', { content: 'Required synthetic notes' });
        const rejected = await a.call('POST', '/tasks/' + structured.id + '/move-to-routine',
          { group_id: group.id }, 0, 409);
        assert.match(rejected.detail, /cannot preserve/i);
        assert.equal((await a.call('GET', '/tasks/' + structured.id)).title, structured.title);
        assert.equal((await a.call('GET', '/tasks/' + structured.id + '/children'))[0].id, detail.id);
        assert.equal((await a.call('GET', '/tasks/' + structured.id + '/notes'))[0].id, note.id);
        assert.ok(!contains(await a.call('GET', '/routines'), structured.title));

        const simple = await a.call('POST', '/tasks', { title: 'Synthetic simple task', context: 'Simple notes' });
        const simpleMove = await a.call('POST', '/tasks/' + simple.id + '/move-to-routine', { group_id: group.id });
        assert.equal(simpleMove.item.title, simple.title);
        assert.equal(simpleMove.item.notes, simple.context);
        await a.call('GET', '/tasks/' + simple.id, undefined, 0, 404);
        await a.call('DELETE', '/routines/items/' + movedQuickItem.id);
        await a.call('DELETE', '/routines/groups/' + group.id);
        assert.ok(!contains(await a.call('GET', '/routines'), group.name));
      });

      await t.test('Projects and Goals CRUD, project plan draft and ownership', async () => {
        const project = await a.call('POST', '/projects', { title: 'Synthetic project' });
        const node = await a.call('POST', '/projects/' + project.id + '/nodes', { title: 'Synthetic project topic' });
        const goal = await a.call('POST', '/goals', { title: 'Synthetic goal' });
        await a.call('PATCH', '/projects/' + project.id, { title: 'Synthetic project edited' });
        await a.call('PATCH', '/goals/' + goal.id, { title: 'Synthetic goal edited' });
        assert.ok(contains(await a.call('GET', '/projects/' + project.id + '/tree'), node.title));
        const planPath = '/projects/' + project.id + '/plan';
        assert.equal((await a.call('GET', planPath)).state, null);
        const state = { title: 'Synthetic saved draft', phases: [{ title: 'Synthetic phase', tasks: ['Alpha'] }] };
        assert.deepEqual((await a.call('PUT', planPath, { state })).state, state);
        await until(async () => contains(await b.call('GET', '/projects'), 'Synthetic project edited'));
        assert.deepEqual((await b.call('GET', planPath)).state, state);
        assert.ok(contains(await a.call('GET', '/projects'), 'Synthetic project edited'));
        assert.ok(contains(await a.call('GET', '/goals/tree'), 'Synthetic goal edited'));
        await a.call('GET', '/projects/' + project.id + '/tree', undefined, 1, 404);
        await a.call('DELETE', '/goals/' + goal.id, undefined, 1, 404);
        const subgoal = await a.call('POST', '/goals', { title: 'Synthetic detachable goal' });
        const moved = await a.call('PATCH', '/goals/' + subgoal.id, { parent_id: goal.id });
        assert.equal(moved.parent_id, goal.id);
        let goalTree = await a.call('GET', '/goals/tree');
        assert.ok(goalTree.find((node) => node.id === goal.id).children.some((node) => node.id === subgoal.id));
        const detached = await a.call('PATCH', '/goals/' + subgoal.id, { parent_id: null });
        assert.equal(detached.parent_id, null);
        goalTree = await a.call('GET', '/goals/tree');
        assert.ok(goalTree.some((node) => node.id === subgoal.id));
        await a.call('DELETE', '/goals/' + subgoal.id);
        await a.call('DELETE', '/project-nodes/' + node.id);
        assert.ok(!contains(await a.call('GET', '/projects/' + project.id + '/tree'), node.title));
        await a.call('DELETE', '/projects/' + project.id);
        await a.call('DELETE', '/goals/' + goal.id);
        assert.ok(!contains(await a.call('GET', '/projects'), 'Synthetic project edited'));
        assert.ok(!contains(await a.call('GET', '/goals/tree'), 'Synthetic goal edited'));
      });

      await t.test('Scheduler validates and persists disabled reminder rules without sending', async () => {
        await a.call('POST', '/schedules', { title: 'Synthetic invalid schedule', rule: { repeat: 'wat' } }, 0, 422);
        const schedule = await a.call('POST', '/schedules', {
          title: 'Synthetic schedule', kind: 'reminder', enabled: false,
          rule: { repeat: 'weekdays', time: '09:30' },
        });
        const updated = await a.call('PATCH', '/schedules/' + schedule.id, {
          title: 'Synthetic schedule edited', rule: { repeat: 'weekly', days: [1, 5], time: '10:45' },
        });
        assert.equal(updated.rule.time, '10:45');
        assert.deepEqual(updated.rule.days, [1, 5]);
        assert.equal(Boolean(updated.enabled), false);
        await until(async () => contains(await b.call('GET', '/schedules'), updated.title));
        assert.deepEqual(await a.call('GET', '/schedules/' + schedule.id + '/runs'), []);
        await a.call('DELETE', '/schedules/' + schedule.id, undefined, 1, 404);
        assert.ok(contains(await a.call('GET', '/schedules'), updated.title));
        await a.call('DELETE', '/schedules/' + schedule.id);
        assert.ok(!contains(await a.call('GET', '/schedules'), updated.title));
      });

      await t.test('Today uses saved plan and distraction inbox; recurring edits carry forward', async () => {
        const recurring = await a.call('POST', '/tasks', {
          title: 'Synthetic repeating task', is_recurring: 1, recurrence_interval: 'daily',
          due_date: '2040-01-02', remind_at: '2040-01-02T10:05:00',
        });
        await a.call('PATCH', '/tasks/' + recurring.id, { pinned: true });
        await a.call('PATCH', '/tasks/' + recurring.id, { status: 'done' });
        const tree = await a.call('GET', '/tasks/tree');
        const next = tree.find((item) => item.recurrence_template_id === recurring.id);
        assert.ok(next, 'marking a recurring task done creates the next occurrence');
        assert.equal(next.due_date, '2040-01-03');
        assert.equal(Boolean(next.pinned), true);
        const daily = await a.call('POST', '/daily/plan', {
          available_hours: 2, task_ids: [next.id], reasoning: { source: 'synthetic' },
        });
        assert.deepEqual(daily.task_ids, [next.id]);
        assert.equal((await a.call('GET', '/daily/plan')).plan.tasks[0].id, next.id);
        const distraction = await a.call('POST', '/inbox', { content: 'Synthetic distraction check' });
        assert.ok(contains(await a.call('GET', '/inbox'), 'Synthetic distraction check'));
        await a.call('DELETE', '/inbox/' + distraction.id, undefined, 1, 404);
        await a.call('DELETE', '/inbox/' + distraction.id);
        assert.ok(!contains(await a.call('GET', '/inbox'), 'Synthetic distraction check'));
      });

      await t.test('voice, Copilot and the Scheduler parse mocked AI without touching live providers', async () => {
        const mock = { model: 'gpt-4o-mini', openaiKey: 'synthetic-fixture-only', now: '2040-01-02T09:00' };
        const fallback = await a.call('POST', '/ai/parse-task', { raw_text: 'Fallback capture #p2' });
        assert.equal(fallback.title, 'Fallback capture');
        assert.equal(fallback.priority, 'p2');
        const voice = await a.call('POST', '/ai/voice-capture', { ...mock, text: 'Test voice at 10' });
        assert.equal(voice.tasks[0].title, 'Synthetic voice capture');
        assert.equal(voice.tasks[0].remind_at, '2040-01-02T10:00');
        const copilot = await a.call('POST', '/agent/chat', {
          ...mock, messages: [{ role: 'user', content: 'Test assistant suggestions' }],
        });
        assert.equal(copilot.reply, 'Synthetic assistant response');
        assert.equal(copilot.actions[0].type, 'add_tasks');
        assert.ok(!contains(await a.call('GET', '/tasks/tree'), 'Synthetic proposed task'));
        const parsed = await a.call('POST', '/schedules/parse', { ...mock, text: 'Test weekdays at 9' });
        assert.equal(parsed.schedule.rule.repeat, 'weekdays');
        assert.equal(parsed.schedule.rule.time, '09:00');
        const schedule = await a.call('POST', '/schedules', {
          title: 'Synthetic manual test job', kind: 'agent', add_tasks: true, enabled: false,
          agent_context: 'none', rule: { repeat: 'weekdays', time: '09:00' },
        });
        const path = '/schedules/' + schedule.id + '/run';
        const payload = { ...mock, source: 'manual', scheduled_for: '2040-01-02T09:00' };
        const result = await a.call('POST', path, payload);
        assert.equal(result.run.status, 'ok');
        assert.equal(result.tasks[0].title, 'Synthetic scheduler generated task');
        const duplicate = await b.call('POST', path, payload);
        assert.equal(duplicate.duplicate, true);
        assert.equal(duplicate.run.id, result.run.id);
        assert.equal((await b.call('GET', path + 's')).length, 1);
        await a.call('DELETE', '/tasks/' + result.tasks[0].id);
        await a.call('DELETE', '/schedules/' + schedule.id);
      });

      await t.test('simultaneous writes are merged rather than replaced', async () => {
        const names = ['Synthetic parallel A', 'Synthetic parallel B'];
        const [one, two] = await Promise.all([
          a.call('POST', '/tasks', { title: names[0] }),
          b.call('POST', '/tasks', { title: names[1] }),
        ]);
        assert.notEqual(one.id, two.id);
        await until(async () => {
          const tree = await a.call('GET', '/tasks/tree');
          return names.every((name) => tree.filter((item) => item.title === name).length === 1);
        });
      });

      if (vercelMode) {
        await t.test('temporary shared-store outage never claims a local save on Vercel', async () => {
          const flag = join(remote, 'OFFLINE-A');
          writeFileSync(flag, '');
          try {
            const response = await a.call('POST', '/tasks', { title: 'Synthetic unconfirmed save' }, 0, 503);
            assert.match(response.detail, /shared|confirm|storage|database/i);
            await a.call('GET', '/tasks/tree', undefined, 0, 503);
            // A different worker remains available and must not see the failed save.
            assert.ok(!contains(await b.call('GET', '/tasks/tree'), 'Synthetic unconfirmed save'));
          } finally {
            rmSync(flag);
          }
          assert.ok(!contains(await a.call('GET', '/tasks/tree'), 'Synthetic unconfirmed save'));
        });
      }

      await t.test('cold-worker read, account list isolation and durable deletion', async () => {
        const task = await a.call('POST', '/tasks', { title: 'Synthetic cross-worker sentinel' });
        const own = await a.call('POST', '/tasks', { title: 'Second owner sentinel' }, 1);
        await stop(a.proc);
        // A cached version check on a warm worker may legitimately lag for up to 1.5 s;
        // the fresh replacement cannot get the data from the previous process's disk.
        const c = await start('C');
        assert.equal((await c.call('GET', '/tasks/' + task.id)).title, task.title);
        assert.ok(contains(await c.call('GET', '/tasks/tree', undefined, 1), own.title));
        assert.ok(!contains(await c.call('GET', '/tasks/tree'), own.title));
        for (const path of ACTIVITIES) {
          const secondAccount = await c.call('GET', path, undefined, 1);
          assert.ok(!contains(secondAccount, 'Synthetic'));
        }
        await c.call('DELETE', '/tasks/' + task.id);
        await c.call('DELETE', '/tasks/' + own.id, undefined, 1);
        const d = await start('D');
        await d.call('GET', '/tasks/' + task.id, undefined, 0, 404);
        await d.call('GET', '/tasks/' + own.id, undefined, 1, 404);
      });
    });
}

async function until(check) {
  const end = Date.now() + 5_000;
  do {
    if (await check()) return;
    await wait(100);
  } while (Date.now() < end);
  assert.fail('A warm worker did not see the committed change');
}

function contains(value, needle) {
  return JSON.stringify(value).includes(needle);
}

function issueToken(id, secret) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const unsigned = encode({ alg: 'HS256', typ: 'JWT' }) + '.' + encode({
    sub: String(id), email: 'synthetic-' + id + '@example.invalid', exp: Math.floor(Date.now() / 1000) + 600,
  });
  return unsigned + '.' + createHmac('sha256', secret).update(unsigned).digest('base64url');
}

function seed(remote) {
  const db = new DatabaseSync(join(remote, 'lab_ninja.sqlite3'));
  db.exec(`
    CREATE TABLE users (
      id INTEGER PRIMARY KEY, email TEXT NOT NULL, password_hash TEXT NOT NULL,
      display_name TEXT, role TEXT NOT NULL DEFAULT 'user', status TEXT NOT NULL DEFAULT 'approved',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    INSERT INTO users (id,email,password_hash) VALUES
      (1,'synthetic-1@example.invalid','unused'),(2,'synthetic-2@example.invalid','unused');
  `);
  db.close();
  writeFileSync(join(remote, 'lab_ninja.version'), 'synthetic-seed');
}

async function stop(proc) {
  if (proc.exitCode !== null || proc.signalCode !== null) return;
  const exited = new Promise((resolve) => proc.once('exit', resolve));
  proc.kill();
  const killTimer = setTimeout(() => proc.kill('SIGKILL'), 1200);
  try { await exited; } finally { clearTimeout(killTimer); }
}

async function runWorker() {
  const ts = require('typescript');
  const aliases = { '@/': join(frontend, 'src'), 'fe-apis/': join(frontend, 'fe-apis') };
  const resolve = Module._resolveFilename;
  Module._resolveFilename = function (name, ...args) {
    for (const [prefix, root] of Object.entries(aliases)) {
      if (name.startsWith(prefix)) return resolve.call(this, join(root, name.slice(prefix.length)), ...args);
    }
    return resolve.call(this, name, ...args);
  };
  Module._extensions['.ts'] = (mod, filename) => {
    const text = readFileSync(filename, 'utf8');
    const { outputText } = ts.transpileModule(text, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
      fileName: filename,
    });
    mod._compile(outputText, filename);
  };
  // The harness caller reaches localhost; outbound worker requests are never sent. For
  // AI route coverage, substitute deterministic provider responses at the fetch boundary.
  globalThis.fetch = async (url, options) => {
    assert.equal(String(url), 'https://api.openai.com/v1/chat/completions', 'Unexpected outbound HTTP');
    assert.equal(new Headers(options?.headers).get('authorization'), 'Bearer synthetic-fixture-only');
    const prompt = JSON.parse(options.body).messages[0].content;
    let content;
    if (prompt.startsWith('You turn a spoken note')) {
      content = [{ title: 'Synthetic voice capture', priority: 'p2', due_date: '2040-01-02', remind_at: '2040-01-02T10:00' }];
    } else if (prompt.startsWith('You are the Assistant in LabNinja')) {
      content = { reply: 'Synthetic assistant response', actions: [{ type: 'add_tasks', tasks: [{ title: 'Synthetic proposed task' }] }] };
    } else if (prompt.startsWith('You turn a request into a scheduled job')) {
      content = { title: 'Synthetic parsed schedule', kind: 'reminder', rule: { repeat: 'weekdays', time: '09:00' } };
    } else if (prompt.startsWith('You are the scheduled assistant inside LabNinja')) {
      content = { title: 'Synthetic agent output', message: 'Made a test task.', tasks: [{ title: 'Synthetic scheduler generated task' }] };
    } else {
      assert.fail('Unexpected AI prompt in synthetic To-do test');
    }
    return Response.json({ choices: [{ message: { content: JSON.stringify(content) }, finish_reason: 'stop' }] });
  };
  const route = require(join(frontend, 'src/app/api/todo/[...path]/route.ts'));
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const method = req.method;
      assert.ok(url.pathname.startsWith('/api/todo/') && route[method]);
      const body = [];
      for await (const chunk of req) body.push(chunk);
      const request = new Request(url, {
        method, headers: req.headers,
        ...(body.length ? { body: Buffer.concat(body) } : {}),
      });
      const path = url.pathname.slice('/api/todo/'.length).split('/').map(decodeURIComponent);
      const response = await route[method](request, { params: Promise.resolve({ path }) });
      res.writeHead(response.status, Object.fromEntries(response.headers.entries()));
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ detail: String(error) }));
    }
  });
  server.listen(0, '127.0.0.1', () => process.send({ port: server.address().port }));
}
