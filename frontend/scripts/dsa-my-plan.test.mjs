import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const root = new URL('../src/modules/labs/dsa-lab/', import.meta.url);
function load(filename, imports = {}) {
  const source = readFileSync(new URL(filename, root), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  new Function('exports', 'require', compiled)(exports, (key) => {
    if (!(key in imports)) throw new Error(`Unexpected import: ${key}`);
    return imports[key];
  });
  return exports;
}

const { blankWeekPlan, findUnassignedQuestions, moveQuestion, addWeek, WEEK_CAP } = load(
  'weekPlan.ts',
  {
    './prerequisites': load('prerequisites.ts', {
      '@/modules/labs/common/prereqMarkdown': {},
    }),
  }
);
const topics = [
  {
    id: 'graphs',
    name: 'Number of Islands',
    category: 'Graphs',
    brief: 'LC #200 [Medium]',
    difficulty: 'Medium',
  },
  {
    id: 'arrays',
    name: 'Two Sum',
    category: 'Arrays & Hashing',
    brief: 'LC #1 [Easy]',
    difficulty: 'Easy',
  },
  {
    id: 'custom',
    name: 'Swap nodes',
    category: 'Linked List',
    brief: 'A custom prompt',
    difficulty: 'Medium',
  },
];

test('blank plans have one empty week and independent question assignments', () => {
  const a = blankWeekPlan();
  const b = blankWeekPlan();
  const { plan } = moveQuestion(a, topics[0].id, 1);
  assert.deepEqual(plan.assignments, { graphs: 1 });
  assert.deepEqual(a, { weeks: 1, assignments: {}, labels: {}, order: [] });
  assert.deepEqual(b, a);
  assert.notEqual(a.assignments, b.assignments);
});

test('question picker searches by title, pattern and LeetCode number and excludes assigned questions', () => {
  const plan = moveQuestion(blankWeekPlan(), 'arrays', 1).plan;
  assert.deepEqual(findUnassignedQuestions(topics, plan, '  ISLANDS graphs #200 '), [topics[0]]);
  assert.deepEqual(findUnassignedQuestions(topics, plan, 'linked nodes'), [topics[2]]);
  assert.deepEqual(findUnassignedQuestions(topics, plan, 'two sum'), []);
  assert.deepEqual(findUnassignedQuestions(topics, plan, ''), [topics[0], topics[2]]);
});

test('can add a week, move a question, and return it to the bank without changing other weeks', () => {
  let plan = addWeek(blankWeekPlan()).plan;
  plan = moveQuestion(plan, 'graphs', 1).plan;
  plan = moveQuestion(plan, 'arrays', 2).plan;
  assert.deepEqual(plan.assignments, { graphs: 1, arrays: 2 });
  plan = moveQuestion(plan, 'graphs', null).plan;
  assert.deepEqual(plan.assignments, { arrays: 2 });
  assert.deepEqual(findUnassignedQuestions(topics, plan, 'islands'), [topics[0]]);
});

test('the existing per-week capacity still applies', () => {
  let plan = blankWeekPlan();
  for (let i = 0; i < WEEK_CAP; i++) plan = moveQuestion(plan, `test-${i}`, 1).plan;
  assert.ok(moveQuestion(plan, 'overflow', 1).error);
  assert.equal(Object.keys(plan.assignments).length, WEEK_CAP);
});
