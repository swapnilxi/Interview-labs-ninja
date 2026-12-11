import { getWritablePath } from './sqliteReader';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

const runtime = globalThis as typeof globalThis & { labNinjaLocalJwtSecret?: string };
const JWT_SECRET = process.env.LABNINJA_JWT_SECRET || (runtime.labNinjaLocalJwtSecret ??= randomBytes(32).toString('hex'));

export interface UserRecord {
  id: number;
  email: string;
  password_hash: string;
  display_name: string | null;
  role: 'user' | 'editor' | 'instructor' | 'admin' | 'superadmin';
  status: AccountStatus;
  session_version: number;
  created_at: string;
  updated_at: string;
}

/**
 * Locally this is backend/data/lab_ninja.sqlite3 itself (shared with FastAPI). On Vercel, where the
 * repo is read-only, it is the writable /tmp copy seeded from that file. See getWritablePath.
 */
export function getDbPath(): string {
  return getWritablePath('lab_ninja');
}

function getSqliteConn() {
  const dbPath = getDbPath();
  if (!dbPath) return null;

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports, no-eval
    const { DatabaseSync } = eval('require')('node:sqlite');
    const db = new DatabaseSync(dbPath);
    db.exec('PRAGMA busy_timeout = 5000');
    return db;
  } catch (err) {
    console.error('Failed to initialize node:sqlite DatabaseSync:', err);
    return null;
  }
}

function findUser(where: string, value: string | number): UserRecord | null {
  const db = getSqliteConn();
  if (!db) return null;
  try {
    const row = db.prepare(`SELECT * FROM users WHERE ${where}`).get(value) as UserRecord | undefined;
    return row ? { ...row, status: row.status ?? 'approved', session_version: row.session_version ?? 0 } : null;
  } catch (err) {
    console.error('Error finding user:', err);
    return null;
  } finally {
    try { db.close(); } catch {}
  }
}

export function findUserByEmail(email: string): UserRecord | null {
  return findUser('LOWER(TRIM(email)) = ?', email.toLowerCase().trim());
}

export function findUserById(id: number): UserRecord | null {
  return findUser('id = ?', id);
}

// ── Permissions: twin of backend/modules/auth/dependencies.py (DEFAULT_PERMISSIONS, has_permission,
// effective_permissions). Keep the keys and role defaults in step with the Python ones.
const ADMIN_EQUIVALENT_PERMISSIONS = ['users:manage', 'users:delete'];
const KNOWN_PERMISSIONS = ['ai_lms:edit', ...ADMIN_EQUIVALENT_PERMISSIONS];
const DEFAULT_PERMISSIONS: Record<string, string[]> = {
  editor: ['ai_lms:edit'],
  instructor: ['ai_lms:edit'],
  admin: ['ai_lms:edit', ...ADMIN_EQUIVALENT_PERMISSIONS],
  superadmin: ['ai_lms:edit', ...ADMIN_EQUIVALENT_PERMISSIONS],
};

export type AccountStatus = 'pending' | 'approved' | 'rejected';

export interface PublicUser {
  id: number;
  email: string;
  display_name: string | null;
  role: UserRecord['role'];
  status: AccountStatus;
  created_at: string;
  permissions: string[];
}

/**
 * Twin of `_public_user` in backend/modules/auth/router.py: the user object /auth/me, login and signup return.
 * The client gates the admin portal on `permissions` ('users:manage') and shows the pending banner from `status`,
 * so leaving either out made a superadmin look like a plain user in nextjs-api mode.
 */
export function publicUser(user: UserRecord): PublicUser {
  const overrides: Record<string, boolean> = {};
  const db = getSqliteConn();
  if (db) {
    try {
      const rows = db.prepare('SELECT permission, allowed FROM user_permissions WHERE user_id = ?').all(user.id) as Array<{
        permission: string;
        allowed: number;
      }>;
      for (const r of rows) overrides[r.permission] = !!r.allowed;
    } catch {
      /* no user_permissions table yet: role defaults only */
    } finally {
      try { db.close(); } catch {}
    }
  }
  const role = user.role || 'user';
  const defaults = DEFAULT_PERMISSIONS[role] ?? [];
  const permissions = KNOWN_PERMISSIONS.filter((p) => (p in overrides ? overrides[p] : defaults.includes(p))).sort();
  return {
    id: user.id,
    email: user.email,
    display_name: user.display_name,
    role,
    status: user.status,
    created_at: user.created_at,
    permissions,
  };
}

function ensureUserColumn(db: NonNullable<ReturnType<typeof getSqliteConn>>, column: 'status' | 'session_version') {
  const hasColumn = () => db.prepare('PRAGMA table_info(users)').all().some((row: { name: string }) => row.name === column);
  if (hasColumn()) return;
  db.exec('BEGIN IMMEDIATE');
  try {
    if (!hasColumn()) {
      db.exec(column === 'status'
        ? "ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'approved'"
        : 'ALTER TABLE users ADD COLUMN session_version INTEGER NOT NULL DEFAULT 0');
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function createUser(email: string, passwordHash: string, displayName?: string | null): UserRecord | null {
  const db = getSqliteConn();
  if (!db) return null;
  try {
    ensureUserColumn(db, 'status');
    const insertStmt = db.prepare("INSERT INTO users (email, password_hash, display_name, role, status) VALUES (?, ?, ?, 'user', 'pending')");
    const res = insertStmt.run(email.toLowerCase().trim(), passwordHash, displayName || null);
    const userId = Number(res.lastInsertRowid);
    
    try {
      const profileStmt = db.prepare('INSERT OR IGNORE INTO user_profile (user_id) VALUES (?)');
      profileStmt.run(userId);
    } catch {}

    return findUserById(userId);
  } catch (err) {
    console.error('Error creating user:', err);
    return null;
  } finally {
    try { db.close(); } catch {}
  }
}

export function setUserPassword(
  id: number, passwordHash: string, reset?: { previousHash: string; expiresAt: number }
): boolean {
  const db = getSqliteConn();
  if (!db) throw new Error('Could not open the user database');
  try {
    ensureUserColumn(db, 'session_version');
    const update = "UPDATE users SET password_hash = ?, session_version = session_version + 1, updated_at = datetime('now') WHERE id = ?";
    const result = reset
      ? db.prepare(update + " AND password_hash = ? AND unixepoch('now') < ?")
        .run(passwordHash, id, reset.previousHash, reset.expiresAt)
      : db.prepare(update).run(passwordHash, id);
    return Number(result.changes) > 0;
  } finally {
    db.close();
  }
}

export function hashPassword(password: string): string {
  return bcrypt.hashSync(password, 10);
}

export function verifyPassword(password: string, hash: string): boolean {
  if (!hash) return false;
  const normalized = hash.startsWith('$2y$') ? `$2a$${hash.slice(4)}` : hash;
  return bcrypt.compareSync(password, normalized);
}

export function createAccessToken(userId: number, email: string, sessionVersion = 0): string {
  return jwt.sign({ sub: String(userId), email, sv: sessionVersion }, JWT_SECRET, { expiresIn: '30d' });
}

/** Server-only key for short-lived signed links (Framecraft reference video previews), derived from the JWT secret. */
export function signingSecret(purpose: string): string {
  return `${purpose}:${JWT_SECRET}`;
}

export function verifyAccessToken(token: string): { sub: string; sv?: number } | null {
  try {
    const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] }) as { sub: string; sv?: number };
    return decoded;
  } catch {
    return null;
  }
}

export function getUserFromAuthHeader(authHeader: string | null, { allowInactive = false } = {}): UserRecord | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.substring(7).trim();
  const claims = verifyAccessToken(token);
  if (!claims || !claims.sub) return null;
  const userId = parseInt(claims.sub, 10);
  if (isNaN(userId)) return null;
  const user = findUserById(userId);
  if (!user || user.session_version !== (claims.sv ?? 0)) return null;
  return allowInactive || user.status === 'approved' ? user : null;
}
