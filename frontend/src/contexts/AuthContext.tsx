'use client';

import { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { apiFetch } from '@/lib/http/apiClient';
import { setToken, clearToken, isLoggedIn, onAuthChange } from '@/lib/auth/tokenStore';
import { importGuestDataIntoAccount, type MigrationResult } from '@/lib/services/migration';
import { pullServerSettingsIfLoggedIn, settingsService } from '@/lib/services/settingsService';

export interface AuthUser {
  id: number;
  email: string;
  display_name: string | null;
  role?: 'user' | 'editor' | 'instructor' | 'admin' | 'superadmin';
  /** The effective (role default + per-user overrides) permission set — see
   * backend/modules/auth/dependencies.py: DEFAULT_PERMISSIONS/has_permission. */
  permissions?: string[];
  /** Account-approval state (see backend/modules/auth/dependencies.py:
   * get_current_active_user). A pending/rejected account can still log in and see this,
   * but every other request 403s until an admin approves it. */
  status: 'pending' | 'approved' | 'rejected';
}

interface AuthContextValue {
  user: AuthUser | null;
  isGuest: boolean;
  isAdmin: boolean;
  isInstructor: boolean;
  /** editor, instructor, admin or superadmin: may change LMS content (the backend enforces this too). */
  canEdit: boolean;
  /** True if the current user holds `permission`, by role default or an explicit grant
   * (the backend enforces this too — this is for conditional UI only). */
  hasPermission: (permission: string) => boolean;
  loading: boolean;
  refreshUser: () => Promise<AuthUser | null>;
  login: (email: string, password: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  signup: (
    email: string,
    password: string,
    displayName?: string
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  logout: () => void;
  lastMigration: MigrationResult | null;
  dismissMigrationNotice: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
};

async function extractError(res: Response): Promise<string> {
  try {
    const data = await res.json();
    if (data?.detail) return typeof data.detail === 'string' ? data.detail : 'Request failed';
  } catch {
    // not JSON
  }
  return `Request failed (HTTP ${res.status})`;
}

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastMigration, setLastMigration] = useState<MigrationResult | null>(null);
  const refreshSequence = useRef(0);

  const loadCurrentUser = useCallback(async () => {
    const sequence = ++refreshSequence.current;
    if (!isLoggedIn()) {
      setUser(null);
      setLoading(false);
      return null;
    }
    try {
      const res = await apiFetch('/auth/me', { cache: 'no-store' });
      if (!res.ok) return null;
      const current = (await res.json()) as AuthUser;
      if (refreshSequence.current !== sequence) return null;
      setUser(current);
      return current;
    } catch {
      return null;
    } finally {
      if (refreshSequence.current === sequence) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCurrentUser();
    return onAuthChange(() => loadCurrentUser());
  }, [loadCurrentUser]);

  const runPostLoginSync = useCallback(async () => {
    const migration = await importGuestDataIntoAccount();
    setLastMigration(migration);
    await pullServerSettingsIfLoggedIn();
  }, []);

  const refreshUser = useCallback(async () => {
    const current = await loadCurrentUser();
    if (current?.status === 'approved' && user?.status !== 'approved') {
      void runPostLoginSync();
    }
    return current;
  }, [loadCurrentUser, runPostLoginSync, user?.status]);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await apiFetch('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      if (!res.ok) return { ok: false as const, error: await extractError(res) };
      const data = await res.json();
      setToken(data.access_token);
      setUser(data.user);
      if (data.user.status === 'approved') await runPostLoginSync();
      return { ok: true as const };
    },
    [runPostLoginSync]
  );

  const signup = useCallback(
    async (email: string, password: string, displayName?: string) => {
      const res = await apiFetch('/auth/signup', {
        method: 'POST',
        body: JSON.stringify({ email, password, display_name: displayName || null }),
      });
      if (!res.ok) return { ok: false as const, error: await extractError(res) };
      const data = await res.json();
      setToken(data.access_token);
      setUser(data.user);
      return { ok: true as const };
    },
    []
  );

  const logout = useCallback(() => {
    apiFetch('/auth/logout', { method: 'POST' }).catch(() => {});
    clearToken();
    // Wipe all locally-stored settings (API keys, model choice, etc.) so they
    // don't persist into the next user's session on a shared browser.
    settingsService.clearSettings();
    setUser(null);
    setLastMigration(null);
  }, []);

  const dismissMigrationNotice = useCallback(() => setLastMigration(null), []);

  const value: AuthContextValue = {
    user,
    isGuest: !user,
    isAdmin: user?.role === 'admin' || user?.role === 'superadmin',
    isInstructor: user?.role === 'instructor',
    canEdit: user?.role === 'editor' || user?.role === 'instructor' || user?.role === 'admin' || user?.role === 'superadmin',
    hasPermission: (permission: string) => user?.permissions?.includes(permission) ?? false,
    loading,
    refreshUser,
    login,
    signup,
    logout,
    lastMigration,
    dismissMigrationNotice,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
