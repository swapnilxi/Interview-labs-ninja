import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countWords, progressPercent, streaks } from './metrics.ts';

test('subject-balanced and item-weighted progress use eligible member-item pairs', () => {
  const subjects = [
    { completed: 2, total: 2 },
    { completed: 1, total: 8 },
    { completed: 0, total: 0 },
  ];
  assert.equal(progressPercent(subjects), 56);
  assert.equal(progressPercent(subjects, 'item'), 30);
  assert.equal(progressPercent([]), 0);
});

test('streaks use distinct learning dates and allow an unfinished current day', () => {
  assert.deepEqual(
    streaks(['2026-09-07', '2026-09-08', '2026-09-08', '2026-09-10'], '2026-09-11'),
    { current: 1, longest: 2 }
  );
  assert.deepEqual(streaks(['2026-09-07'], '2026-09-11'), { current: 0, longest: 1 });
});

test('word count handles whitespace and languages without inter-word spaces', () => {
  assert.equal(countWords('  Keep\n studying!   '), 2);
  assert.ok(countWords('一緒に勉強しましょう') > 1);
  assert.equal(countWords('word '.repeat(80)), 80);
});
