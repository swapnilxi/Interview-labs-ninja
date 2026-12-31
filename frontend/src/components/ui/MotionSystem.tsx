'use client';
import { useEffect } from 'react';
import { getMotionPreference, hapticTick, isMotionReduced, MOTION_EVENT, SPRING } from '@/lib/ui/motion';
import { getMobileSurface, MOBILE_SURFACE_KEY } from '@/lib/ui/mobileSurface';

const TRACKS = '.todo-segmented, .ios-segmented, .cs-tabbar, .mobile-tabbar, [data-motion-tabs]';
const ACTIVE = '[aria-selected="true"], [aria-pressed="true"], [aria-current="page"], .cs-tab-active, .ios-segment-active, .mobile-tab-active';

/** Enhances the existing shared controls without replacing links, handlers or keyboard semantics. */
export default function MotionSystem() {
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.motion = getMotionPreference();
    root.dataset.mobileSurface = getMobileSurface();
    let frame = 0;
    let disposed = false;
    let source: { id: string; rect: DOMRect; expires: number } | null = null;
    const tracks = new Set<HTMLElement>();
    const resize = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
    const detents = new WeakMap<HTMLInputElement, string>();
    const activeByTrack = new WeakMap<HTMLElement, Element>();
    let recentInput = 0;
    function schedule() {
      if (!disposed && !frame) frame = requestAnimationFrame(measure);
    }
    function measure() {
      frame = 0;
      for (const track of tracks) {
        if (!track.isConnected) { resize?.unobserve(track); tracks.delete(track); }
      }
      for (const track of document.querySelectorAll<HTMLElement>(TRACKS)) {
        const active = Array.from(track.children).filter((el): el is HTMLElement =>
          el instanceof HTMLElement && el.matches(ACTIVE));
        if (active.length !== 1 || !track.getClientRects().length || !active[0].getClientRects().length) {
          track.removeAttribute('data-motion-glide');
          continue;
        }
        if (!tracks.has(track)) { tracks.add(track); resize?.observe(track); }
        const selected = active[0];
        const previous = activeByTrack.get(track);
        if (previous && previous !== selected && !track.classList.contains('mobile-tabbar') && performance.now() - recentInput < 700) hapticTick();
        activeByTrack.set(track, selected);
        const r = selected.getBoundingClientRect();
        const t = track.getBoundingClientRect();
        // Use unscaled layout coordinates when a modal is presenting the background at .92.
        const sx = track.offsetWidth ? t.width / track.offsetWidth : 1;
        const sy = track.offsetHeight ? t.height / track.offsetHeight : 1;
        track.style.setProperty('--glide-x', `${(r.left - t.left) / (sx || 1) + track.scrollLeft - track.clientLeft}px`);
        track.style.setProperty('--glide-y', `${(r.top - t.top) / (sy || 1) + track.scrollTop - track.clientTop}px`);
        track.style.setProperty('--glide-w', `${selected.offsetWidth}px`);
        track.style.setProperty('--glide-h', `${selected.offsetHeight}px`);
        track.dataset.motionGlide = 'true';
      }
      if (source && (source.expires < performance.now() || isMotionReduced())) source = null;
      if (source) {
        const target = Array.from(document.querySelectorAll<HTMLElement>('[data-motion-shared-target]'))
          .find((el) => el.dataset.motionSharedTarget === source?.id && el.getClientRects().length);
        if (target) {
          const destination = target.getBoundingClientRect();
          const from = source.rect;
          source = null;
          if (destination.width && destination.height && typeof target.animate === 'function') {
            target.animate([
              { transformOrigin: 'top left', transform: `translate(${from.left - destination.left}px, ${from.top - destination.top}px) scale(${from.width / destination.width}, ${from.height / destination.height})` },
              { transformOrigin: 'top left', transform: 'none' },
            ], { duration: 320, easing: SPRING });
          }
        }
      }
      updateStageOrigin();
    }
    function updateStageOrigin() { document.querySelector<HTMLElement>('[data-motion-stage]')?.style.setProperty('--motion-stage-origin', `${window.scrollY + window.innerHeight / 2}px`); }
    const mutation = new MutationObserver(schedule);
    mutation.observe(document.body, { subtree: true, childList: true, attributes: true,
      attributeFilter: ['aria-selected', 'aria-current', 'aria-pressed', 'class', 'data-state'] });
    function click(event: MouseEvent) {
      if (!(event.target instanceof Element) || event.defaultPrevented || event.button !== 0 ||
        event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      recentInput = performance.now();
      const trigger = event.target.closest('[data-motion-shared-trigger]');
      const item = trigger instanceof HTMLElement && trigger.matches('[data-motion-shared-source]')
        ? trigger : trigger?.querySelector<HTMLElement>('[data-motion-shared-source]');
      if (item && !isMotionReduced()) {
        source = { id: item.dataset.motionSharedSource!, rect: item.getBoundingClientRect(), expires: performance.now() + 1600 };
        schedule();
      }
    }
    function range(event: Event) {
      const el = event.target;
      if (!(el instanceof HTMLInputElement) || el.type !== 'range' || el.step === 'any') return;
      if (detents.get(el) !== el.value) { detents.set(el, el.value); hapticTick(); }
    }
    function change(event: Event) {
      if (event.target instanceof HTMLSelectElement) hapticTick();
    }
    function onStorage(event: StorageEvent) {
      if (event.key === 'labninja.motion.v1') { root.dataset.motion = getMotionPreference(); schedule(); }
      if (event.key === MOBILE_SURFACE_KEY) root.dataset.mobileSurface = getMobileSurface();
    }
    document.addEventListener('click', click, true);
    document.addEventListener('input', range);
    document.addEventListener('change', change);
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', updateStageOrigin, { passive: true });
    window.addEventListener('storage', onStorage);
    window.addEventListener(MOTION_EVENT, schedule);
    document.fonts?.ready.then(schedule);
    schedule();
    return () => {
      disposed = true;
      mutation.disconnect(); resize?.disconnect(); cancelAnimationFrame(frame);
      document.removeEventListener('click', click, true);
      document.removeEventListener('input', range); document.removeEventListener('change', change);
      window.removeEventListener('resize', schedule); window.removeEventListener('scroll', updateStageOrigin);
      window.removeEventListener('storage', onStorage); window.removeEventListener(MOTION_EVENT, schedule);
      tracks.forEach((track) => track.removeAttribute('data-motion-glide'));
    };
  }, []);
  return null;
}
