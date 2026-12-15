"""Raw-sqlite CRUD for users and their profile."""

from __future__ import annotations

import json
import os
import sqlite3
from typing import Optional

from modules.common.db import get_db_path

def create_user(email: str, password_hash: str, display_name: Optional[str] = None) -> dict:
    """Create a user + an empty profile row, pending admin approval (see
    modules/auth/dependencies.py: get_current_active_user). Raises sqlite3.IntegrityError
    if the email exists."""
    conn = sqlite3.connect(get_db_path())
    try:
        cursor = conn.cursor()
        cursor.execute(
            "INSERT INTO users (email, password_hash, display_name, status) VALUES (?, ?, ?, 'pending')",
            (email, password_hash, display_name),
        )
        user_id = cursor.lastrowid
        cursor.execute("INSERT INTO user_profile (user_id) VALUES (?)", (user_id,))
        conn.commit()
        return get_user_by_id(user_id)
    finally:
        conn.close()


def get_user_by_email(email: str) -> Optional[dict]:
    return _find_user("email", email)


def get_user_by_id(user_id: int) -> Optional[dict]:
    return _find_user("id", user_id)


def _find_user(column: str, value: str | int) -> Optional[dict]:
    conn = sqlite3.connect(get_db_path())
    try:
        conn.row_factory = sqlite3.Row
        row = conn.execute(f"SELECT * FROM users WHERE {column} = ?", (value,)).fetchone()
        return {"session_version": 0, **dict(row)} if row else None
    finally:
        conn.close()


def _parse_custom_models(raw: Optional[str]) -> Optional[list]:
    if not raw:
        return None
    try:
        value = json.loads(raw)
    except ValueError:
        return None
    return value if isinstance(value, list) else None


def get_profile(user_id: int) -> Optional[dict]:
    conn = sqlite3.connect(get_db_path())
    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT user_id, text_generation_model, answer_model, ai_provider,
                   ollama_url, ollama_model, updated_at, custom_models
            FROM user_profile WHERE user_id = ?
            """,
            (user_id,),
        )
        row = cursor.fetchone()
        if not row:
            return None
        return {
            "user_id": row[0],
            "text_generation_model": row[1],
            "answer_model": row[2],
            "ai_provider": row[3],
            "ollama_url": row[4],
            "ollama_model": row[5],
            "updated_at": row[6],
            "custom_models": _parse_custom_models(row[7]),
        }
    finally:
        conn.close()


def upsert_profile(user_id: int, **fields) -> dict:
    """Update whichever of text_generation_model/answer_model/ai_provider/ollama_url/ollama_model/custom_models are
    provided. custom_models (already validated by the router) is stored as compact JSON, the same text
    fe-apis/account writes with JSON.stringify."""
    allowed = {"text_generation_model", "answer_model", "ai_provider", "ollama_url", "ollama_model", "custom_models"}
    updates = {k: v for k, v in fields.items() if k in allowed and v is not None}
    if "custom_models" in updates:
        updates["custom_models"] = json.dumps(updates["custom_models"], separators=(",", ":"), ensure_ascii=False)
    conn = sqlite3.connect(get_db_path())
    try:
        cursor = conn.cursor()
        cursor.execute("INSERT OR IGNORE INTO user_profile (user_id) VALUES (?)", (user_id,))
        if updates:
            set_clause = ", ".join(f"{col} = ?" for col in updates)
            cursor.execute(
                f"UPDATE user_profile SET {set_clause}, updated_at = datetime('now') WHERE user_id = ?",
                (*updates.values(), user_id),
            )
        conn.commit()
    finally:
        conn.close()
    return get_profile(user_id)


# ── Admin: role bootstrap, user management, and system-wide resource stats ──────

# Tables in lab_ninja.sqlite3 that carry a per-user `user_id` column. Deleting a
# user must clear their rows here (there are no FK ON DELETE CASCADE constraints
# on these — only user_profile has one), and these are what we count per user for
# the admin dashboard. Discovered dynamically so a new user-scoped module is
# picked up without editing this list.
_NON_DATA_USER_TABLES = {"users", "user_profile"}


def _user_scoped_tables(cursor) -> list[str]:
    """Every table (besides users/user_profile) that has a `user_id` column."""
    cursor.execute("SELECT name FROM sqlite_master WHERE type = 'table'")
    tables = [r[0] for r in cursor.fetchall()]
    scoped = []
    for name in tables:
        if name in _NON_DATA_USER_TABLES or name.startswith("sqlite_"):
            continue
        cursor.execute(f"PRAGMA table_info({name})")
        if any(col[1] == "user_id" for col in cursor.fetchall()):
            scoped.append(name)
    return scoped


def promote_admins_from_env() -> list[str]:
    """Promote every email listed in LABNINJA_ADMIN_EMAILS (comma-separated) to admin.

    Idempotent and safe to call on every startup. Only affects accounts that
    already exist; an allow-listed email with no account yet is promoted the
    next time it's present. Returns the emails that were promoted (already-admin
    ones are skipped).
    """
    raw = os.environ.get("LABNINJA_ADMIN_EMAILS", "")
    emails = [e.strip().lower() for e in raw.split(",") if e.strip()]
    if not emails:
        return []
    conn = sqlite3.connect(get_db_path())
    try:
        cursor = conn.cursor()
        promoted = []
        for email in emails:
            cursor.execute(
                "UPDATE users SET role = 'admin', status = 'approved', updated_at = datetime('now') "
                "WHERE email = ? AND role NOT IN ('admin', 'superadmin') AND status != 'rejected'",
                (email,),
            )
            if cursor.rowcount > 0:
                promoted.append(email)
        conn.commit()
        return promoted
    finally:
        conn.close()


def promote_superadmins_from_env() -> list[str]:
    """Promote every email in LABNINJA_SUPERADMIN_EMAILS (comma-separated) to superadmin.
    Same semantics as promote_admins_from_env; this is the only way to mint the first one."""
    raw = os.environ.get("LABNINJA_SUPERADMIN_EMAILS", "")
    emails = [e.strip().lower() for e in raw.split(",") if e.strip()]
    if not emails:
        return []
    conn = sqlite3.connect(get_db_path())
    try:
        cursor = conn.cursor()
        promoted = []
        for email in emails:
            cursor.execute(
                "UPDATE users SET role = 'superadmin', status = 'approved', updated_at = datetime('now') "
                "WHERE email = ? AND role != 'superadmin' AND status != 'rejected'",
                (email,),
            )
            if cursor.rowcount > 0:
                promoted.append(email)
        conn.commit()
        return promoted
    finally:
        conn.close()


def count_admins() -> int:
    conn = sqlite3.connect(get_db_path())
    try:
        cursor = conn.cursor()
        cursor.execute("SELECT COUNT(*) FROM users WHERE role IN ('admin', 'superadmin') AND status = 'approved'")
        return cursor.fetchone()[0]
    finally:
        conn.close()


_ALLOWED_SORT_COLS = {"email", "display_name", "created_at", "role", "status"}


def list_users(
    search: Optional[str] = None,
    sort_by: str = "created_at",
    sort_dir: str = "desc",
) -> list[dict]:
    """All users with a total resource count each. `search` filters on email/name.
    `sort_by` accepts: email, display_name, created_at, role, status, resource_count.
    `sort_dir` is asc or desc."""
    if sort_by not in _ALLOWED_SORT_COLS | {"resource_count"}:
        sort_by = "created_at"
    sort_dir = "ASC" if sort_dir.lower() == "asc" else "DESC"

    conn = sqlite3.connect(get_db_path())
    try:
        cursor = conn.cursor()
        scoped = _user_scoped_tables(cursor)

        where, params = "", []
        if search:
            where = "WHERE email LIKE ? OR IFNULL(display_name, '') LIKE ?"
            like = f"%{search}%"
            params = [like, like]

        # resource_count is computed after the query, so sort by created_at first and
        # re-sort in Python after totals are attached when the caller asks for it.
        db_order = "created_at" if sort_by == "resource_count" else sort_by
        cursor.execute(
            f"SELECT id, email, display_name, role, created_at, updated_at, status FROM users {where} "
            f"ORDER BY {db_order} {sort_dir}, id DESC",
            params,
        )
        rows = cursor.fetchall()

        # Per-user total across every user-scoped table, computed in one pass per
        # table (cheap on a single-file SQLite DB) rather than N queries per user.
        totals: dict[int, int] = {}
        for table in scoped:
            cursor.execute(
                f"SELECT user_id, COUNT(*) FROM {table} WHERE user_id IS NOT NULL GROUP BY user_id"
            )
            for uid, n in cursor.fetchall():
                totals[uid] = totals.get(uid, 0) + n

        overrides = _list_permission_overrides(cursor)

        result = [
            {
                "id": r[0],
                "email": r[1],
                "display_name": r[2],
                "role": r[3],
                "created_at": r[4],
                "updated_at": r[5],
                "resource_count": totals.get(r[0], 0),
                "permission_overrides": overrides.get(r[0], {}),
                "status": r[6],
            }
            for r in rows
        ]

        if sort_by == "resource_count":
            result.sort(key=lambda u: u["resource_count"], reverse=(sort_dir == "DESC"))

        return result
    finally:
        conn.close()


def system_stats() -> dict:
    """Aggregate counts for the admin overview: users, admins, recent signups, and per-table resource totals."""
    conn = sqlite3.connect(get_db_path())
    try:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT COUNT(*), "
            "SUM(CASE WHEN role IN ('admin', 'superadmin') THEN 1 ELSE 0 END), "
            "SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), "
            "MAX(CASE WHEN status = 'pending' THEN created_at END) "
            "FROM users"
        )
        total_users, admin_users, pending_users, latest_pending_at = cursor.fetchone()
        admin_users = admin_users or 0
        pending_users = pending_users or 0

        cursor.execute("SELECT COUNT(*) FROM users WHERE created_at >= datetime('now', '-7 days')")
        new_users_7d = cursor.fetchone()[0]

        # Only count user-owned rows (user_id IS NOT NULL) so globally-seeded
        # config rows — e.g. the ~190 default lab_sections — don't masquerade as
        # user data. This keeps the totals here consistent with list_users().
        resources = {}
        total_resources = 0
        for table in _user_scoped_tables(cursor):
            cursor.execute(f"SELECT COUNT(*) FROM {table} WHERE user_id IS NOT NULL")
            n = cursor.fetchone()[0]
            resources[table] = n
            total_resources += n

        return {
            "total_users": total_users,
            "admin_users": admin_users,
            "pending_users": pending_users,
            "latest_pending_at": latest_pending_at,
            "new_users_7d": new_users_7d,
            "total_resources": total_resources,
            "resources_by_table": dict(sorted(resources.items(), key=lambda kv: kv[1], reverse=True)),
        }
    finally:
        conn.close()


def set_user_display_name(user_id: int, display_name: str) -> Optional[str]:
    conn = sqlite3.connect(get_db_path())
    try:
        row = conn.execute(
            "UPDATE users SET display_name = ?, updated_at = datetime('now') WHERE id = ? "
            "RETURNING display_name",
            (display_name, user_id),
        ).fetchone()
        conn.commit()
        return row[0] if row else None
    finally:
        conn.close()


def set_user_role(user_id: int, role: str) -> Optional[dict]:
    """Change permissions without changing the account's approval status."""
    conn = sqlite3.connect(get_db_path())
    try:
        cursor = conn.cursor()
        cursor.execute(
            "UPDATE users SET role = ?, updated_at = datetime('now') WHERE id = ?",
            (role, user_id),
        )
        conn.commit()
        if cursor.rowcount == 0:
            return None
    finally:
        conn.close()
    return get_user_by_id(user_id)


def set_user_status(user_id: int, status: str) -> Optional[dict]:
    conn = sqlite3.connect(get_db_path())
    try:
        cursor = conn.cursor()
        cursor.execute(
            "UPDATE users SET status = ?, updated_at = datetime('now') WHERE id = ?",
            (status, user_id),
        )
        conn.commit()
        if cursor.rowcount == 0:
            return None
    finally:
        conn.close()
    return get_user_by_id(user_id)


def set_user_password(
    user_id: int, password_hash: str, *, previous_hash: str | None = None, expires_at: int | None = None
) -> bool:
    conn = sqlite3.connect(get_db_path())
    try:
        cursor = conn.cursor()
        cursor.execute("BEGIN IMMEDIATE")
        # A shared snapshot created by an older worker may predate this column.
        if not any(col[1] == "session_version" for col in cursor.execute("PRAGMA table_info(users)")):
            cursor.execute("ALTER TABLE users ADD COLUMN session_version INTEGER NOT NULL DEFAULT 0")
        sql = ("UPDATE users SET password_hash = ?, session_version = session_version + 1, "
               "updated_at = datetime('now') WHERE id = ?")
        if previous_hash is None:
            cursor.execute(sql, (password_hash, user_id))
        else:
            cursor.execute(
                sql + " AND password_hash = ? AND unixepoch('now') < ?",
                (password_hash, user_id, previous_hash, expires_at),
            )
        conn.commit()
        return cursor.rowcount > 0
    finally:
        conn.close()


def delete_user(user_id: int) -> bool:
    """Delete a user and all of their rows across every user-scoped table.

    Manual cascade: only user_profile has an FK ON DELETE CASCADE; the module
    tables store user_id as a plain nullable column, so their rows would be
    orphaned otherwise.
    """
    conn = sqlite3.connect(get_db_path())
    try:
        cursor = conn.cursor()
        cursor.execute("SELECT 1 FROM users WHERE id = ?", (user_id,))
        if cursor.fetchone() is None:
            return False
        for table in _user_scoped_tables(cursor):
            cursor.execute(f"DELETE FROM {table} WHERE user_id = ?", (user_id,))
        cursor.execute("DELETE FROM user_profile WHERE user_id = ?", (user_id,))
        cursor.execute("DELETE FROM users WHERE id = ?", (user_id,))
        conn.commit()
        return True
    finally:
        conn.close()


# ── Per-user permission overrides (see modules/auth/dependencies.py: DEFAULT_PERMISSIONS) ──


def _list_permission_overrides(cursor) -> dict[int, dict[str, bool]]:
    """All overrides, grouped by user_id. One query, used to batch-annotate list_users()."""
    cursor.execute("SELECT user_id, permission, allowed FROM user_permissions")
    out: dict[int, dict[str, bool]] = {}
    for user_id, permission, allowed in cursor.fetchall():
        out.setdefault(user_id, {})[permission] = bool(allowed)
    return out


def get_permission_overrides(user_id: int) -> dict[str, bool]:
    conn = sqlite3.connect(get_db_path())
    try:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT permission, allowed FROM user_permissions WHERE user_id = ?",
            (user_id,),
        )
        return {permission: bool(allowed) for permission, allowed in cursor.fetchall()}
    finally:
        conn.close()


def set_permission_override(user_id: int, permission: str, allowed: bool, granted_by: Optional[int]) -> None:
    conn = sqlite3.connect(get_db_path())
    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            INSERT INTO user_permissions (user_id, permission, allowed, granted_by)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(user_id, permission)
            DO UPDATE SET allowed = excluded.allowed, granted_by = excluded.granted_by
            """,
            (user_id, permission, int(allowed), granted_by),
        )
        conn.commit()
    finally:
        conn.close()


def clear_permission_override(user_id: int, permission: str) -> bool:
    """Remove an override so the permission falls back to the role default."""
    conn = sqlite3.connect(get_db_path())
    try:
        cursor = conn.cursor()
        cursor.execute(
            "DELETE FROM user_permissions WHERE user_id = ? AND permission = ?",
            (user_id, permission),
        )
        conn.commit()
        return cursor.rowcount > 0
    finally:
        conn.close()


# ── Access requests ──────────────────────────────────────────────────────────


def _row_to_access_request(row) -> dict:
    return {
        "id": row[0],
        "user_id": row[1],
        "requested_role": row[2],
        "permission": row[3],
        "message": row[4],
        "status": row[5],
        "reviewed_by": row[6],
        "review_note": row[7],
        "created_at": row[8],
        "decided_at": row[9],
    }


_ACCESS_REQUEST_COLS = (
    "id, user_id, requested_role, permission, message, status, reviewed_by, review_note, "
    "created_at, decided_at"
)


def has_pending_duplicate(user_id: int, requested_role: Optional[str], permission: Optional[str]) -> bool:
    conn = sqlite3.connect(get_db_path())
    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT 1 FROM access_requests
            WHERE user_id = ? AND status = 'pending'
              AND IFNULL(requested_role, '') = IFNULL(?, '')
              AND IFNULL(permission, '') = IFNULL(?, '')
            """,
            (user_id, requested_role, permission),
        )
        return cursor.fetchone() is not None
    finally:
        conn.close()


def create_access_request(
    user_id: int, requested_role: Optional[str], permission: Optional[str], message: str
) -> dict:
    """Raises sqlite3.IntegrityError if an identical pending request already exists."""
    conn = sqlite3.connect(get_db_path())
    try:
        cursor = conn.cursor()
        cursor.execute(
            "INSERT INTO access_requests (user_id, requested_role, permission, message) VALUES (?, ?, ?, ?)",
            (user_id, requested_role, permission, message),
        )
        request_id = cursor.lastrowid
        conn.commit()
    finally:
        conn.close()
    return get_access_request_by_id(request_id)


def get_access_request_by_id(request_id: int) -> Optional[dict]:
    conn = sqlite3.connect(get_db_path())
    try:
        cursor = conn.cursor()
        cursor.execute(f"SELECT {_ACCESS_REQUEST_COLS} FROM access_requests WHERE id = ?", (request_id,))
        row = cursor.fetchone()
        return _row_to_access_request(row) if row else None
    finally:
        conn.close()


def list_access_requests(status: Optional[str] = None) -> list[dict]:
    conn = sqlite3.connect(get_db_path())
    try:
        cursor = conn.cursor()
        where, params = "", []
        if status:
            where, params = "WHERE status = ?", [status]
        cursor.execute(
            f"SELECT {_ACCESS_REQUEST_COLS} FROM access_requests {where} ORDER BY created_at DESC, id DESC",
            params,
        )
        return [_row_to_access_request(r) for r in cursor.fetchall()]
    finally:
        conn.close()


def list_access_requests_for_user(user_id: int) -> list[dict]:
    conn = sqlite3.connect(get_db_path())
    try:
        cursor = conn.cursor()
        cursor.execute(
            f"SELECT {_ACCESS_REQUEST_COLS} FROM access_requests WHERE user_id = ? ORDER BY created_at DESC, id DESC",
            (user_id,),
        )
        return [_row_to_access_request(r) for r in cursor.fetchall()]
    finally:
        conn.close()


def decide_access_request(request_id: int, status: str, reviewed_by: int, review_note: str) -> Optional[dict]:
    """Marks a PENDING request approved/rejected. Returns None if it was already decided
    (or doesn't exist) so the caller can 404/409 instead of silently no-op'ing a race."""
    conn = sqlite3.connect(get_db_path())
    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            UPDATE access_requests
            SET status = ?, reviewed_by = ?, review_note = ?, decided_at = datetime('now')
            WHERE id = ? AND status = 'pending'
            """,
            (status, reviewed_by, review_note, request_id),
        )
        conn.commit()
        if cursor.rowcount == 0:
            return None
    finally:
        conn.close()
    return get_access_request_by_id(request_id)
