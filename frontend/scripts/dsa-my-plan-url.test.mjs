import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const path = new URL('../src/lib/navigation/dsaMyPlan.ts', import.meta.url);
const exports = {};
const { outputText } = ts.transpileModule(readFileSync(path, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
new Function('exports', outputText)(exports);
const { DSA_MY_PLAN_HREF, isMyPlanView, myPlanUrlCorrection } = exports;

test('new and legacy URLs open the same checklist', () => {
  assert.equal(DSA_MY_PLAN_HREF, '/dsa-lab?view=myplan');
  assert.equal(isMyPlanView('myplan'), true);
  assert.equal(isMyPlanView('week'), true);
  assert.equal(isMyPlanView(null), false);
  assert.equal(isMyPlanView('unknown'), false);
});

test('legacy links normalize without changing a valid organizer or other query params', () => {
  const url = new URL('https://example.test/dsa-lab?view=week&organize=1&topic=graphs');
  const changes = myPlanUrlCorrection(url.searchParams.get('view'), url.searchParams.get('organize'));
  assert.deepEqual(changes, { view: 'myplan' });
  url.searchParams.set('view', changes.view);
  assert.equal(url.search, '?view=myplan&organize=1&topic=graphs');
  assert.equal(myPlanUrlCorrection('myplan', '1'), null);
  assert.equal(myPlanUrlCorrection(null, null), null);
});

test('invalid organizer state is removed even when normalizing a legacy URL', () => {
  assert.deepEqual(myPlanUrlCorrection('week', '0'), { view: 'myplan', organize: null });
  assert.deepEqual(myPlanUrlCorrection('myplan', '0'), { organize: null });
  assert.deepEqual(myPlanUrlCorrection(null, '1'), { organize: null });
});
