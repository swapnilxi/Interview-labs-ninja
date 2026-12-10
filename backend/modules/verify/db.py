"""SQLite persistence for certificate verification companies and serial numbers."""

from __future__ import annotations

import os
import re
import sqlite3
from typing import Optional
from urllib.parse import unquote

from modules.common.db import get_db_path


def _connect() -> sqlite3.Connection:
    db_path = get_db_path()
    os.makedirs(os.path.dirname(os.path.abspath(db_path)), exist_ok=True)
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout = 5000;")
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_verify_db() -> None:
    conn = _connect()
    try:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS verify_companies (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                slug TEXT NOT NULL UNIQUE,
                name TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                website TEXT NOT NULL DEFAULT '',
                created_by INTEGER,
                created_at TEXT NOT NULL DEFAULT (datetime('now')),
                updated_at TEXT NOT NULL DEFAULT (datetime('now'))
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS verify_certificates (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                company_id INTEGER NOT NULL REFERENCES verify_companies(id) ON DELETE CASCADE,
                serial_no TEXT NOT NULL,
                holder_name TEXT NOT NULL DEFAULT '',
                title TEXT NOT NULL DEFAULT '',
                issued_at TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL DEFAULT 'valid',
                created_by INTEGER,
                created_at TEXT NOT NULL DEFAULT (datetime('now')),
                UNIQUE(company_id, serial_no)
            )
            """
        )
        conn.execute(
            """
            CREATE INDEX IF NOT EXISTS idx_verify_cert_lookup
            ON verify_certificates(company_id, LOWER(serial_no))
            """
        )
        existing = conn.execute(
            "SELECT id, slug FROM verify_companies WHERE LOWER(slug) IN ('hireexpert', 'hireexpert.pro') OR LOWER(name) = 'hireexpert.pro'"
        ).fetchone()
        if not existing:
            cur = conn.execute(
                """
                INSERT INTO verify_companies (slug, name, description, website)
                VALUES (?, ?, ?, ?)
                """,
                (
                    "hireexpert",
                    "HireExpert.pro",
                    "Official certificate verification portal for HireExpert.pro.",
                    "https://hireexpert.pro",
                ),
            )
            hire_expert_id = cur.lastrowid
        else:
            hire_expert_id = existing["id"]
            if existing["slug"] != "hireexpert":
                conn.execute(
                    "UPDATE verify_companies SET slug = 'hireexpert', name = 'HireExpert.pro' WHERE id = ?",
                    (hire_expert_id,),
                )

        existing_cert = conn.execute(
            "SELECT id FROM verify_certificates WHERE company_id = ? AND LOWER(TRIM(serial_no)) = LOWER('HEP/ITP/2026/07/001')",
            (hire_expert_id,),
        ).fetchone()
        if not existing_cert:
            conn.execute(
                """
                INSERT INTO verify_certificates (company_id, serial_no, holder_name, title, issued_at, status)
                VALUES (?, ?, '', '', '', 'valid')
                """,
                (hire_expert_id, "HEP/ITP/2026/07/001"),
            )
        conn.commit()
    finally:
        conn.close()


def sanitize_slug(raw: str) -> str:
    s = re.sub(r"\s+", "-", raw.strip().lower())
    s = re.sub(r"[^a-z0-9._-]", "", s)
    s = re.sub(r"-+", "-", s).strip("-")
    return s


def list_companies(include_counts: bool = False) -> list[dict]:
    conn = _connect()
    try:
        if include_counts:
            rows = conn.execute(
                """
                SELECT c.id, c.slug, c.name, c.description, c.website, c.created_by, c.created_at, c.updated_at,
                       (SELECT COUNT(*) FROM verify_certificates vc WHERE vc.company_id = c.id) AS certificate_count
                FROM verify_companies c
                ORDER BY c.id ASC
                """
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT id, slug, name, description, website, created_at, updated_at
                FROM verify_companies
                ORDER BY id ASC
                """
            ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def get_company_by_slug(slug: str) -> Optional[dict]:
    clean = unquote(slug).strip()
    conn = _connect()
    try:
        row = conn.execute(
            """
            SELECT id, slug, name, description, website, created_by, created_at, updated_at
            FROM verify_companies
            WHERE LOWER(slug) = LOWER(?) OR LOWER(name) = LOWER(?)
            """,
            (clean, clean),
        ).fetchone()
        return dict(row) if row else None
    finally:
        conn.close()


def create_company(name: str, slug: str, description: str, website: str, created_by: int) -> dict:
    conn = _connect()
    try:
        cur = conn.execute(
            """
            INSERT INTO verify_companies (slug, name, description, website, created_by)
            VALUES (?, ?, ?, ?, ?)
            """,
            (slug, name, description, website, created_by),
        )
        conn.commit()
        row = conn.execute(
            "SELECT id, slug, name, description, website, created_by, created_at, updated_at FROM verify_companies WHERE id = ?",
            (cur.lastrowid,),
        ).fetchone()
        return dict(row)
    finally:
        conn.close()


def update_company(company_id: int, name: str, description: str, website: str) -> dict:
    conn = _connect()
    try:
        conn.execute(
            """
            UPDATE verify_companies
            SET name = ?, description = ?, website = ?, updated_at = datetime('now')
            WHERE id = ?
            """,
            (name, description, website, company_id),
        )
        conn.commit()
        row = conn.execute(
            "SELECT id, slug, name, description, website, created_by, created_at, updated_at FROM verify_companies WHERE id = ?",
            (company_id,),
        ).fetchone()
        return dict(row)
    finally:
        conn.close()


def delete_company(company_id: int) -> None:
    conn = _connect()
    try:
        conn.execute("DELETE FROM verify_companies WHERE id = ?", (company_id,))
        conn.commit()
    finally:
        conn.close()


def check_certificate(company_id: int, serial_no: str) -> Optional[dict]:
    conn = _connect()
    try:
        row = conn.execute(
            """
            SELECT id, serial_no, holder_name, title, issued_at, status, created_at
            FROM verify_certificates
            WHERE company_id = ? AND LOWER(TRIM(serial_no)) = LOWER(TRIM(?))
            """,
            (company_id, serial_no),
        ).fetchone()
        return dict(row) if row else None
    finally:
        conn.close()


def list_certificates(company_id: int) -> list[dict]:
    conn = _connect()
    try:
        rows = conn.execute(
            """
            SELECT id, company_id, serial_no, holder_name, title, issued_at, status, created_by, created_at
            FROM verify_certificates
            WHERE company_id = ?
            ORDER BY id DESC
            """,
            (company_id,),
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def add_certificates(
    company_id: int,
    serial_nos: list[str],
    holder_name: str,
    title: str,
    issued_at: str,
    status_val: str,
    created_by: int,
) -> tuple[int, int, list[dict]]:
    conn = _connect()
    added = 0
    skipped = 0
    try:
        for sno in serial_nos:
            existing = conn.execute(
                "SELECT id FROM verify_certificates WHERE company_id = ? AND LOWER(TRIM(serial_no)) = LOWER(TRIM(?))",
                (company_id, sno),
            ).fetchone()
            if existing:
                skipped += 1
                continue
            conn.execute(
                """
                INSERT INTO verify_certificates (company_id, serial_no, holder_name, title, issued_at, status, created_by)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (company_id, sno, holder_name, title, issued_at, status_val, created_by),
            )
            added += 1
        conn.commit()
        rows = conn.execute(
            """
            SELECT id, company_id, serial_no, holder_name, title, issued_at, status, created_by, created_at
            FROM verify_certificates
            WHERE company_id = ?
            ORDER BY id DESC
            """,
            (company_id,),
        ).fetchall()
        return added, skipped, [dict(r) for r in rows]
    finally:
        conn.close()


def update_certificate(
    company_id: int,
    cert_id: int,
    serial_no: Optional[str],
    holder_name: Optional[str],
    title: Optional[str],
    issued_at: Optional[str],
    status_val: Optional[str],
) -> Optional[dict]:
    conn = _connect()
    try:
        existing = conn.execute(
            "SELECT * FROM verify_certificates WHERE id = ? AND company_id = ?",
            (cert_id, company_id),
        ).fetchone()
        if not existing:
            return None
        next_serial = serial_no.strip() if serial_no is not None else existing["serial_no"]
        next_holder = holder_name.strip() if holder_name is not None else existing["holder_name"]
        next_title = title.strip() if title is not None else existing["title"]
        next_issued = issued_at.strip() if issued_at is not None else existing["issued_at"]
        next_status = status_val if status_val in ("valid", "revoked") else existing["status"]
        conn.execute(
            """
            UPDATE verify_certificates
            SET serial_no = ?, holder_name = ?, title = ?, issued_at = ?, status = ?
            WHERE id = ? AND company_id = ?
            """,
            (next_serial, next_holder, next_title, next_issued, next_status, cert_id, company_id),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM verify_certificates WHERE id = ?", (cert_id,)).fetchone()
        return dict(row) if row else None
    finally:
        conn.close()


def delete_certificate(company_id: int, cert_id: int) -> bool:
    conn = _connect()
    try:
        cur = conn.execute(
            "DELETE FROM verify_certificates WHERE id = ? AND company_id = ?",
            (cert_id, company_id),
        )
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()
