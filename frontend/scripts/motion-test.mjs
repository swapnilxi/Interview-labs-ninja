import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HANDOFF_MS, HOLD_MS, getMotionPreference, isMotionReduced, velocityTilt } from '../src/lib/ui/motion.ts';

test('global motion timings', () => {
  assert.equal(HANDOFF_MS, 280);
  assert.equal(HOLD_MS, 1000);
});
test('velocity changes tilt, preserves direction and clamps extreme movement', () => {
  assert.equal(velocityTilt(0, 400, 0), 0);
  assert.ok(velocityTilt(80, 400, 1) > velocityTilt(80, 400, 0));
  assert.equal(velocityTilt(2000, 400, 10), 18);
  assert.equal(velocityTilt(-2000, 400, -10), -18);
  assert.ok(Number.isFinite(velocityTilt(4, 0, 0)));
});
test('SSR safely falls back to system motion without browser globals', () => {
  assert.equal(getMotionPreference(), 'system');
  assert.equal(isMotionReduced(), false);
});
