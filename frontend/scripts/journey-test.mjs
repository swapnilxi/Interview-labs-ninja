import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const { transpileModule, ModuleKind, ScriptTarget } = require('typescript');
const root = new URL('../src/modules/', import.meta.url);

function load(name) {
  const input = readFileSync(new URL(`learning-journey/${name}.ts`, root), 'utf8');
  const { outputText } = transpileModule(input, {
    compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
  });
  const module = { exports: {} };
  new Function('exports', 'module', outputText)(module.exports, module);
  return module.exports;
}

const {
  cataloguePatterns,
  completionTime,
  EMPTY_JOURNEY,
  isStage,
  learningStreak,
  mastery,
  recordIndependentRun,
  recordQuizAnswer,
  scheduleReview,
  STAGES,
  topicHref,
} = load('model');
const { containerTrace, parseValues, VISUALIZERS, graphNeighbors } = load('visualizers');
const start = new Date(2026, 11, 5, 12).getTime();
const day = (offset) => new Date(2026, 11, 5 + offset, 12).getTime();

test('the roadmap groups the live catalogue in order and includes future patterns', () => {
  const topics = [
    { id: 'first', category: 'Graphs' },
    { id: 'second', category: 'New custom pattern' },
    { id: 'third', category: 'Graphs' },
  ];
  assert.deepEqual(
    cataloguePatterns(topics).map(({ name, problems }) => [name, problems.map(({ id }) => id)]),
    [
      ['Graphs', ['first', 'third']],
      ['New custom pattern', ['second']],
    ]
  );
});

test('each existing DSA section appears in exactly one lesson stage', () => {
  const source = readFileSync(new URL('labs/dsa-lab/sectionContent.ts', root), 'utf8');
  const expected = [...source.matchAll(/^    id: '([^']+)'/gm)].map(([, id]) => id).sort();
  const staged = STAGES.flatMap(({ sections }) => [...sections]);
  assert.deepEqual(staged.sort(), expected);
  assert.equal(new Set(staged).size, staged.length);
});

test('resume links preserve topic, subtopic and stage across route navigation', () => {
  const url = new URL(topicHref('id with &', 'implement', 'child/1'), 'https://example.com');
  assert.equal(url.pathname, '/dsa-lab');
  assert.equal(url.searchParams.get('topic'), 'id with &');
  assert.equal(url.searchParams.get('sub'), 'child/1');
  assert.equal(url.searchParams.get('stage'), 'implement');
  assert.equal(url.searchParams.get('from'), 'journey');
  assert.equal(isStage(url.searchParams.get('stage')), true);
  assert.equal(isStage('overview'), false);
});

test('failed recall resets the interval and early self-reviews cannot inflate mastery', () => {
  let review = scheduleReview(undefined, 'again', start);
  assert.equal(review.due, day(1));
  assert.equal(scheduleReview(review, 'recalled', start), review);
  review = scheduleReview(review, 'recalled', day(1));
  assert.equal(review.due, day(4));
  for (const offset of [4, 11, 25, 55]) review = scheduleReview(review, 'recalled', day(offset));
  assert.equal(review.due, day(85));
  review = scheduleReview(review, 'again', day(60));
  assert.equal(review.due, day(61));
  assert.equal(review.interval, 0);
  assert.equal(review.successful, 5);
});

test('reading and marking complete do not confer proficiency', () => {
  assert.equal(mastery(undefined, false, false), 'Unexplored');
  assert.equal(mastery(undefined, true, false), 'Learning');
  assert.equal(mastery(undefined, false, true), 'Learning');
});

test('mastery requires independent quiz evidence, verified code and successful spaced recalls', () => {
  const topicId = 'course';
  let data = EMPTY_JOURNEY;
  data = recordQuizAnswer(data, topicId, 'assisted', true, true, start);
  assert.equal(mastery(data.evidence[topicId], true, false), 'Developing');
  for (const q of ['queue', 'cycle', 'order'])
    data = recordQuizAnswer(data, topicId, q, true, false, start);
  assert.equal(mastery(data.evidence[topicId], true, false), 'Proficient');
  data = recordIndependentRun(data, topicId, false, start);
  assert.equal(data.evidence[topicId].independentSolvedAt, undefined);
  data = recordIndependentRun(data, topicId, true, start);
  const evidence = data.evidence[topicId];
  const review = scheduleReview(
    scheduleReview(evidence.review, 'recalled', day(1)),
    'recalled',
    day(4)
  );
  assert.equal(mastery({ ...evidence, review }, true, false), 'Mastered');
});

test('first quiz answer is immutable and recurring errors update a single notebook entry', () => {
  let data = recordQuizAnswer(EMPTY_JOURNEY, 'graph', 'What makes a cycle?', false, false, start);
  data = recordQuizAnswer(data, 'graph', 'What makes a cycle?', true, false, day(1));
  data = recordQuizAnswer(data, 'graph', 'What makes a cycle?', false, true, day(2));
  assert.equal(data.evidence.graph.attempts['quiz:What makes a cycle?'].correct, false);
  assert.equal(data.notes.length, 1);
  assert.equal(data.notes[0].count, 2);
  assert.equal(data.evidence.graph.review.due, day(3));
});

test('streak uses local calendar days, de-duplicates signals and survives until the end of today', () => {
  assert.equal(completionTime('2026-12-05 10:00:00'), Date.parse('2026-12-05T10:00:00Z'));
  assert.equal(completionTime('2026-12-05T10:00:00Z'), Date.parse('2026-12-05T10:00:00Z'));
  assert.equal(learningStreak([day(-2), day(-1), day(-1), NaN], start), 2);
  assert.equal(learningStreak([day(-2)], start), 0);
});

test('container trace matches exhaustive search for edge cases and generated inputs', () => {
  let seed = 17;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed;
  };
  const arrays = [
    [0, 0],
    [4, 4],
    [1, 8, 6, 2, 5, 4, 8, 3, 7],
  ];
  for (let i = 0; i < 200; i++)
    arrays.push(Array.from({ length: 2 + (rand() % 23) }, () => rand() % 50));
  for (const heights of arrays) {
    let expected = 0;
    for (let left = 0; left < heights.length; left++) {
      for (let right = left + 1; right < heights.length; right++) {
        expected = Math.max(expected, (right - left) * Math.min(heights[left], heights[right]));
      }
    }
    const frames = containerTrace(heights);
    assert.equal(frames.length, heights.length);
    assert.equal(frames.at(-1).values['Best area'], expected);
    assert.ok(
      frames
        .slice(0, -1)
        .every(({ values }) => values['Current area'] === values.Width * values['Limiting height'])
    );
  }
});

test('every visualization has inspectable frames and rejects invalid custom input', () => {
  assert.equal(parseValues('1, -2, 3', true), null);
  assert.deepEqual(parseValues('1, -2, 3', false), [1, -2, 3]);
  assert.equal(parseValues('1, Infinity', false), null);
  assert.equal(parseValues('1, 1001', false), null);
  assert.deepEqual(graphNeighbors([1, 0, 2], 0), [1]);
  for (const { trace, example } of Object.values(VISUALIZERS)) {
    const frames = trace(example);
    assert.ok(frames.length > 0);
    for (const frame of frames) {
      assert.ok(frame.explanation);
      assert.ok(frame.active.every((index) => index >= 0 && index < example.length));
    }
  }
});
