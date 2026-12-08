import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const frontend = fileURLToPath(new URL('../', import.meta.url));
const paths = [
  'scripts/leadership-content.mjs',
  'src/modules/leadership-lab/catalogue.ts',
  'src/modules/leadership-lab/content/catalogue.json',
];
const cataloguePath = paths[2];

function withCatalogue(t) {
  // Keep the fixture under frontend so the copied CLI resolves the installed TypeScript.
  const fixture = fs.mkdtempSync(join(frontend, '.leadership-test-'));
  t.after(() => fs.rmSync(fixture, { recursive: true, force: true }));
  for (const path of paths) {
    fs.mkdirSync(join(fixture, path, '..'), { recursive: true });
    fs.copyFileSync(join(frontend, path), join(fixture, path));
  }
  const read = () => fs.readFileSync(join(fixture, cataloguePath), 'utf8');
  const run = (patch, write = false) => {
    const args = [paths[0]];
    if (patch !== undefined) {
      fs.writeFileSync(join(fixture, 'incoming.json'), JSON.stringify(patch));
      args.push('incoming.json');
      if (write) args.push('--write');
    }
    const result = spawnSync(process.execPath, args, { cwd: fixture, encoding: 'utf8' });
    assert.ifError(result.error);
    return result;
  };
  return { read, run };
}

test('validates the shipped rich catalogue and dry-runs a day update without writing', (t) => {
  const { read, run } = withCatalogue(t);
  const original = read();
  const current = JSON.parse(original);
  const baseline = run();
  assert.equal(baseline.status, 0, baseline.stderr);
  assert.match(baseline.stdout, new RegExp(`${current.lessons.length} lessons, ${current.scenarios.length} scenarios`));
  const day = current.lessons.find((record) => record.day === 63);
  assert.ok(day);
  const result = run({ schemaVersion: current.schemaVersion, lessons: [{ id: day.id, title: 'Test title' }] });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(read(), original);
});

test('writes an idempotent rich update, retaining existing metadata and other records', (t) => {
  const { read, run } = withCatalogue(t);
  const original = JSON.parse(read());
  const day = original.lessons.find((record) => record.day === 63);
  const phase = original.manifest.phases[0];
  const book = original.readingList[0];
  const sections = [{ title: 'Release gate', paragraphs: ['What evidence would change your decision?'] }];
  const patch = {
    schemaVersion: original.schemaVersion,
    lessons: [{ id: day.id, sections }],
    phases: [{ id: phase.id, start: phase.startDay }],
    books: [{ id: book.id, exercise: 'Write a decision memo.' }],
  };
  const result = run(patch, true);
  assert.equal(result.status, 0, result.stderr);
  const written = read();
  const expected = structuredClone(original);
  expected.lessons.find((record) => record.id === day.id).sections = sections;
  expected.readingList[0].exercise = patch.books[0].exercise;
  assert.deepEqual(JSON.parse(written), expected);
  const repeated = run(patch, true);
  assert.equal(repeated.status, 0, repeated.stderr);
  assert.equal(read(), written);

  const richPatch = {
    schemaVersion: original.schemaVersion,
    manifest: { phases: [{ id: phase.id, title: 'First phase' }] },
    readingList: [{ id: book.id, title: 'Reading title' }],
  };
  const richResult = run(richPatch, true);
  assert.equal(richResult.status, 0, richResult.stderr);
  expected.manifest.phases[0].title = 'First phase';
  expected.readingList[0].title = 'Reading title';
  assert.deepEqual(JSON.parse(read()), expected);
});

test('rejects invalid references and duplicate inputs without writing', (t) => {
  const { read, run } = withCatalogue(t);
  const original = read();
  const current = JSON.parse(original);
  const day = current.lessons.find((record) => record.day === 63);
  const cases = [
    [{ lessons: [{ id: day.id, scenarioIds: [current.scenarios[0].id, 'not-a-scenario'] }] }, /invalid scenarioIds/],
    [{ lessons: [{ id: day.id, scenarioId: 'not-a-scenario' }] }, /invalid lesson content or references/],
    [{ lessons: [{ id: day.id }, { id: day.id }] }, /duplicate ID/],
    [{ books: [], readingList: [] }, /only once/],
  ];
  for (const [patch, message] of cases) {
    const result = run({ schemaVersion: current.schemaVersion, ...patch }, true);
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stderr, message);
    assert.equal(read(), original);
  }
});
