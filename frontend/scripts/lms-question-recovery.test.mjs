import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  canClearSavedDraft,
  recoverTopicOperation,
} from '../src/modules/ai-lms/utils/questionTopicRecovery.ts';

const state = (kind) => ({ kind });
const opts = { isActive: () => true, wait: async () => {} };

function sequence(...steps) {
  let checks = 0;
  return {
    probe: async () => {
      assert.ok(checks < steps.length, 'unexpected extra status request');
      return steps[checks++];
    },
    checks: () => checks,
  };
}

test('reopening waits for the existing operation, then returns the saved lesson', async () => {
  const saved = { kind: 'saved', value: { lesson_url: '/lesson/one' } };
  const run = sequence(state('missing'), state('generating'), saved);
  assert.deepEqual(await recoverTopicOperation(run.probe, opts), saved);
  assert.equal(run.checks(), 3);
});

test('a saved failure is displayed immediately with its original message', async () => {
  const fail = { kind: 'failed', message: 'The question is kept; check Config.' };
  const run = sequence(fail);
  assert.deepEqual(await recoverTopicOperation(run.probe, opts), fail);
  assert.equal(run.checks(), 1);
});

test('two initial misses unblock a draft that was not submitted', async () => {
  const run = sequence(state('missing'), state('missing'));
  assert.deepEqual(await recoverTopicOperation(run.probe, opts), state('missing'));
});

test('a later missing response does not say a known active run is unsubmitted', async () => {
  const run = sequence(state('generating'), state('missing'), state('missing'), state('missing'));
  assert.deepEqual(await recoverTopicOperation(run.probe, opts), state('unconfirmed'));
});

test('a brief connection failure can recover without resubmitting', async () => {
  const saved = { kind: 'saved', value: { lesson_url: '/lesson/recovered' } };
  const run = sequence(state('unavailable'), state('generating'), saved);
  assert.deepEqual(await recoverTopicOperation(run.probe, opts), saved);
});

test('offline and long-running requests both stop with an unconfirmed state', async () => {
  const offline = sequence(state('unavailable'), state('unavailable'), state('unavailable'));
  assert.deepEqual(await recoverTopicOperation(offline.probe, opts), state('unconfirmed'));
  const slow = sequence(state('generating'), state('generating'));
  assert.deepEqual(await recoverTopicOperation(slow.probe, { ...opts, maxChecks: 2 }), state('unconfirmed'));
});

test('closing while a response is in flight prevents a late state change', async () => {
  let active = true;
  const probe = async () => {
    active = false;
    return { kind: 'saved', value: { lesson_url: '/lesson/late' } };
  };
  assert.deepEqual(await recoverTopicOperation(probe, { ...opts, isActive: () => active }), state('cancelled'));
});

test('one tab finishing cannot clear a newer draft saved in another tab', () => {
  assert.equal(canClearSavedDraft('operation-new', 'operation-old'), false);
  assert.equal(canClearSavedDraft(undefined, 'operation-old'), false);
  assert.equal(canClearSavedDraft('operation-old', 'operation-old'), true);
});

test('revision labels use the requested provider instead of the inactive Ollama default', async () => {
  const { requestedRevisionModel } = await import('../fe-apis/lms/revisionModel.ts');
  const stale = { customModel: 'stale-custom', ollamaModel: 'llama3.2' };
  assert.equal(requestedRevisionModel({ ...stale, model: 'gemini-flash' }), 'gemini-flash');
  assert.equal(requestedRevisionModel({ ...stale, model: 'custom', customModel: 'custom-active' }), 'custom-active');
  assert.equal(requestedRevisionModel({ ...stale, model: 'ollama' }), 'llama3.2');
  assert.equal(requestedRevisionModel({ ...stale, model: 'ollama::qwen' }), 'qwen');
  assert.equal(requestedRevisionModel({ ...stale, model: 'ollama::  qwen  ' }), 'qwen');
  assert.equal(requestedRevisionModel({ ...stale, model: 'ollama::   ' }), 'ollama');
  assert.equal(requestedRevisionModel(stale), 'Configured default');
});
