'use client';

/**
 * Shared authenticated fetch wrapper for the backend API.
 *
 * Consolidates what used to be duplicated per-service: the base URL, the
 * Authorization header, and FastAPI error-body parsing.
 */

import { clearToken, getToken, isLoggedIn } from '@/lib/auth/tokenStore';

export function resolveApiBaseUrl(): string {
  const backendMode = (process.env.NEXT_PUBLIC_BACKEND_MODE || process.env['Backend-mode'] || '').toLowerCase();
  if (backendMode === 'nextjs-api' || backendMode === 'nextjs' || backendMode === 'fe-api') {
    return '';
  }
  if (backendMode === 'fastapi') {
    return process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8082';
  }
  if (process.env.NEXT_PUBLIC_API_URL !== undefined && process.env.NEXT_PUBLIC_API_URL !== '') {
    return process.env.NEXT_PUBLIC_API_URL;
  }
  if (
    typeof window !== 'undefined' &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1'
  ) {
    return '';
  }
  return 'http://localhost:8082';
}

export const API_BASE_URL = resolveApiBaseUrl();

/** Extract a human-readable error message from a failed API response (FastAPI returns {"detail": "..."}). */
export async function parseApiError(res: Response): Promise<string> {
  if (res.status === 401) {
    return 'Log in to use this feature.';
  }
  try {
    const data = await res.json();
    if (data?.detail) return typeof data.detail === 'string' ? data.detail : JSON.stringify(data.detail);
  } catch {
    // response body wasn't JSON
  }
  return `Request failed (HTTP ${res.status})`;
}

/**
 * fetch() against the backend, with the Bearer token attached automatically
 * when logged in. On a 401, drops the stored token (it's stale/invalid) so
 * the app falls back to guest mode rather than repeatedly failing with it.
 */
export async function apiFetch(path: string, options: RequestInit = {}): Promise<Response> {
  const headers = new Headers(options.headers);
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  if (!isFormData && options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const passwordRecovery = path === '/auth/forgot-password' || path === '/auth/reset-password';
  const accountAuthority = passwordRecovery || /^\/auth\/(login|signup|me)$/.test(path);
  const token = passwordRecovery ? null : getToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const baseUrl = resolveApiBaseUrl();
  // The other backend can point at a different store. Never use it as a fallback
  // for To-do/Pareto reads, or repeat a mutation whose outcome is unknown.
  const todoStore = /^\/(?:api\/)?(?:todo|pareto)(?:[/?]|$)/.test(path) || /^\/(?:api\/)?dsa\/study-groups(?:[/?]|$)/.test(path);
  const init: RequestInit = todoStore ? { ...options, headers, cache: 'no-store' } : { ...options, headers };
  try {
    const res = await fetch(`${baseUrl}${path}`, init);
    if (res.status === 401 && token && token === getToken()) {
      clearToken();
    }
    return res;
  } catch (err) {
    // Fall back to Next.js FE API route if primary FastAPI request fails
    if (baseUrl !== '' && !todoStore && !accountAuthority) {
      let fallbackRes: Response | null = null;
      try {
        fallbackRes = await fetch(path, { ...options, headers });
      } catch {}
      // A 401 here is not a verdict on the stored token: the FE API verifies with its own JWT secret,
      // so a token issued by FastAPI always fails there. Treat it as "backend unreachable" (callers
      // keep the token) instead of dropping the login just because FastAPI was still starting up.
      if (fallbackRes && !(fallbackRes.status === 401 && isLoggedIn())) {
        return fallbackRes;
      }
    }
    throw err;
  }
}

export async function apiJson<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await apiFetch(path, options);
  if (!res.ok) throw new Error(await parseApiError(res));
  return (await res.json()) as T;
}
