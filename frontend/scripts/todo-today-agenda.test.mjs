import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';

const source = readFileSync(new URL('../src/modules/ai-todo/today/todayAgenda.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { selectAgenda } = await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));

const task = (title, context = null, parent_id = null) => ({ title, context, parent_id });
const groups = {
  pinned: [task('Read release plan')],
  overdue: [task('Renew certificate')],
  today: [task('Pick up parcel')],
  tomorrow: [task('Plan 1:1', 'Career feedback')],
  upcoming: [task('Buy gift')],
  anytime: Array.from({ length: 10 }, (_, i) => task('Idea ' + i)).concat(task('Write tests', null, 1)),
};
const completed = [task('Sent invoice')];
const parents = new Map([[1, task('Ｆｏｃｕｓ project')]]);

test('full agenda is the default view behavior and preserves existing ordering', () => {
  const result = selectAgenda(groups, completed, 'all', '  ', parents);
  assert.deepEqual(result.rows, groups);
  assert.deepEqual(result.finished, completed);
  assert.equal(result.hiddenCount, 0);
  assert.equal(result.openCount, 16);
  assert.equal(result.searching, false);
});

test('focus keeps pinned, overdue and due today without mutating or hiding the later count', () => {
  const result = selectAgenda(groups, completed, 'focus', '', parents);
  assert.equal(result.openCount, 3);
  assert.equal(result.hiddenCount, 13);
  assert.deepEqual(result.rows.today, groups.today);
  assert.deepEqual(result.rows.anytime, []);
  assert.equal(groups.anytime.length, 11);
});

test('search from focus covers later work and matches all words across context and title', () => {
  const result = selectAgenda(groups, completed, 'focus', '  FEEDBACK  plan ', parents);
  assert.equal(result.matchCount, 1);
  assert.deepEqual(result.rows.tomorrow, groups.tomorrow);
  assert.equal(result.hiddenCount, 0);
});

test('search covers items below the collapsed Anytime limit and normalizes parent titles', () => {
  const result = selectAgenda(groups, completed, 'all', 'focus tests', parents);
  assert.equal(result.matchCount, 1);
  assert.deepEqual(result.rows.anytime, [groups.anytime[10]]);
});

test('a completed match is retained and does not count as open', () => {
  const result = selectAgenda(groups, completed, 'focus', 'INVOICE', parents);
  assert.equal(result.openCount, 0);
  assert.equal(result.matchCount, 1);
  assert.deepEqual(result.finished, completed);
});

test('a no-match search reports zero without modifying the agenda', () => {
  const result = selectAgenda(groups, completed, 'all', 'nonexistent', parents);
  assert.equal(result.openCount, 0);
  assert.equal(result.matchCount, 0);
  assert.equal(groups.anytime.length, 11);
});
