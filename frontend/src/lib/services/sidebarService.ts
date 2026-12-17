'use client';

export type SidebarMode = 'hidden' | 'icon-only' | 'expanded';

const STORAGE_KEY = 'labninja.sidebar_mode.v1';
const EVENT_NAME = 'labninja:sidebar-mode-change';

/**
 * Gets the stored sidebar mode. Defaults to 'expanded' so the user has the full
 * navigation sidebar open beside the content by default.
 */
export function getStoredSidebarMode(): SidebarMode {
  if (typeof window === 'undefined') return 'expanded';
  try {
    const val = localStorage.getItem(STORAGE_KEY);
    if (val === 'hidden' || val === 'icon-only' || val === 'expanded') return val;
  } catch (e) {
    // ignore
  }
  return 'expanded';
}

/**
 * Persists the sidebar mode and applies the required document classes.
 */
export function setStoredSidebarMode(mode: SidebarMode): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch (e) {
    // ignore
  }
  applySidebarMode(mode);
}

/**
 * Applies the sidebar rail class to document.documentElement and document.body,
 * and notifies any listening components.
 */
export function applySidebarMode(mode: SidebarMode): void {
  if (typeof document === 'undefined') return;
  const isIconOnly = mode === 'icon-only';
  const isExpanded = mode === 'expanded';
  document.documentElement.classList.toggle('has-sidebar-rail', isIconOnly);
  document.documentElement.classList.toggle('has-sidebar-expanded', isExpanded);
  if (document.body) {
    document.body.classList.toggle('has-sidebar-rail', isIconOnly);
    document.body.classList.toggle('has-sidebar-expanded', isExpanded);
  }
  window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: { mode } }));
}

/**
 * Subscribes to sidebar mode changes across components.
 */
export function subscribeSidebarMode(callback: (mode: SidebarMode) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (event: Event) => {
    const custom = event as CustomEvent<{ mode: SidebarMode }>;
    if (custom.detail?.mode) {
      callback(custom.detail.mode);
    }
  };
  window.addEventListener(EVENT_NAME, handler);
  return () => {
    window.removeEventListener(EVENT_NAME, handler);
  };
}
