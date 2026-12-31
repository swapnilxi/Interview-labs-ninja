/** Device-local preference for the mobile material system; OS high contrast still wins. */
export type MobileSurface = 'glass' | 'solid';
export const MOBILE_SURFACE_KEY = 'labninja.mobile-surface.v1';
export function getMobileSurface(): MobileSurface {
  try { return localStorage.getItem(MOBILE_SURFACE_KEY) === 'solid' ? 'solid' : 'glass'; }
  catch { return 'glass'; }
}
export function setMobileSurface(value: MobileSurface): void {
  try { localStorage.setItem(MOBILE_SURFACE_KEY, value); } catch { /* storage unavailable */ }
  if (typeof document !== 'undefined') document.documentElement.dataset.mobileSurface = value;
}

/** A slow drag needs distance, a quick deliberate flick can dismiss with less travel. */
export function shouldDismissSheet(distance: number, velocity: number): boolean {
  return distance > 110 || (distance > 24 && velocity > 0.55);
}
