/** Shared browser motion contract. Preference is per device and always respects the OS. */
export const MOTION_KEY = 'labninja.motion.v1';
export const MOTION_EVENT = 'labninja-motion-change';
export type MotionPreference = 'system' | 'reduced';
export const HANDOFF_MS = 280;
export const HOLD_MS = 1000;
export const SPRING = 'cubic-bezier(0.22, 1.12, 0.36, 1)';

export function getMotionPreference(): MotionPreference {
  try { return localStorage.getItem(MOTION_KEY) === 'reduced' ? 'reduced' : 'system'; }
  catch { return 'system'; }
}
export function setMotionPreference(value: MotionPreference): void {
  try { localStorage.setItem(MOTION_KEY, value); } catch { /* private mode */ }
  document.documentElement.dataset.motion = value;
  window.dispatchEvent(new Event(MOTION_EVENT));
}
export function isMotionReduced(): boolean {
  return typeof window !== 'undefined' &&
    (document.documentElement.dataset.motion === 'reduced' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}
let lastTick = -Infinity;
/** Best effort: browsers without Vibration API (including iOS) simply do nothing. */
export function hapticTick(): void {
  if (typeof navigator === 'undefined' || isMotionReduced() || !navigator.vibrate) return;
  const now = performance.now();
  if (now - lastTick < 45) return;
  lastTick = now;
  try { navigator.vibrate(8); } catch { /* unsupported device */ }
}
export function velocityTilt(dx: number, width: number, velocity: number): number {
  return Math.max(-18, Math.min(18, (dx / Math.max(1, width)) * 12 + velocity * 3));
}
