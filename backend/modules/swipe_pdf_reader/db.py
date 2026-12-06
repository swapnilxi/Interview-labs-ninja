from __future__ import annotations

import sqlite3
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from modules.common.db import get_db_path


def init_pdf_db() -> None:
    """Initialize SQLite tables for cloud PDF documents and chunks."""
    db_path = get_db_path()
    conn = sqlite3.connect(db_path)
    try:
        cursor = conn.cursor()
        cursor.execute("PRAGMA foreign_keys = ON;")

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS pdf_documents (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                file_path TEXT,
                total_pages INTEGER DEFAULT 1,
                total_chunks INTEGER DEFAULT 0,
                extracted_text TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        """)

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS pdf_chunks (
                id TEXT PRIMARY KEY,
                document_id TEXT NOT NULL,
                chunk_index INTEGER NOT NULL,
                page_number INTEGER DEFAULT 1,
                title TEXT NOT NULL,
                content TEXT NOT NULL,
                FOREIGN KEY (document_id) REFERENCES pdf_documents(id) ON DELETE CASCADE
            )
        """)

        # format: which reader opens it (pdf, docx, html, md, txt, paste; NULL = an old PDF). raw_content: the source of
        # an HTML / Markdown / text / Word document, so another device can show it rendered. owner_id: the uploader
        # (NULL = uploaded before documents were per user, visible to everyone as before). Twin: fe-apis/pdf/schema.ts.
        cursor.execute("PRAGMA table_info(pdf_documents)")
        columns = {row[1] for row in cursor.fetchall()}
        if "format" not in columns:
            cursor.execute("ALTER TABLE pdf_documents ADD COLUMN format TEXT")
        if "raw_content" not in columns:
            cursor.execute("ALTER TABLE pdf_documents ADD COLUMN raw_content TEXT")
        if "owner_id" not in columns:
            cursor.execute("ALTER TABLE pdf_documents ADD COLUMN owner_id INTEGER")

        cursor.execute("CREATE INDEX IF NOT EXISTS idx_pdf_chunks_document_id ON pdf_chunks(document_id);")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_pdf_chunks_chunk_index ON pdf_chunks(chunk_index);")
        conn.commit()
    finally:
        conn.close()


VISIBLE_TO = "(owner_id IS NULL OR owner_id = ?)"


def save_pdf_document(doc: Dict[str, Any], chunks: List[Dict[str, Any]]) -> None:
    """Save document metadata and chunks into SQLite inside a single transaction."""
    db_path = get_db_path()
    conn = sqlite3.connect(db_path)
    try:
        cursor = conn.cursor()
        cursor.execute("PRAGMA foreign_keys = ON;")

        cursor.execute(
            """
            INSERT OR REPLACE INTO pdf_documents (
                id, name, file_path, total_pages, total_chunks, extracted_text, created_at, updated_at,
                format, raw_content, owner_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                doc["id"],
                doc["name"],
                doc.get("file_path"),
                doc.get("totalPages", 1),
                doc.get("totalChunks", len(chunks)),
                doc.get("extractedText", ""),
                doc["createdAt"],
                doc.get("updatedAt", doc["createdAt"]),
                doc.get("format", "pdf"),
                doc.get("rawContent"),
                doc.get("ownerId"),
            ),
        )

        cursor.execute("DELETE FROM pdf_chunks WHERE document_id = ?", (doc["id"],))

        for chunk in chunks:
            cursor.execute(
                """
                INSERT INTO pdf_chunks (
                    id, document_id, chunk_index, page_number, title, content
                ) VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    chunk["id"],
                    doc["id"],
                    chunk["chunkIndex"],
                    chunk.get("pageNumber") or 1,
                    chunk["title"],
                    chunk["content"],
                ),
            )

        conn.commit()
    finally:
        conn.close()


def get_all_pdf_documents(user_id: int) -> List[Dict[str, Any]]:
    """The cloud documents this user may see (their own and the old unowned ones), newest first."""
    db_path = get_db_path()
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    try:
        cursor = conn.cursor()
        cursor.execute(f"""
            SELECT id, name, file_path as filePath, total_pages as totalPages, total_chunks as totalChunks,
                   created_at as createdAt, updated_at as updatedAt,
                   COALESCE(format, 'pdf') as format,
                   CASE WHEN raw_content IS NOT NULL AND raw_content != '' THEN 1 ELSE 0 END as hasRaw
            FROM pdf_documents
            WHERE {VISIBLE_TO}
            ORDER BY datetime(created_at) DESC
        """, (user_id,))
        rows = cursor.fetchall()
        result = []
        for r in rows:
            d = dict(r)
            fmt = d.pop("format")
            d["hasRaw"] = bool(d["hasRaw"])
            d["type"] = fmt
            d["sourceType"] = fmt
            d["source"] = "cloud"
            d["syncStatus"] = "synced"
            result.append(d)
        return result
    finally:
        conn.close()


def get_pdf_document_by_id(doc_id: str, user_id: int) -> Optional[Dict[str, Any]]:
    """A cloud document this user may see, with its chunks (and its source, if kept)."""
    db_path = get_db_path()
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    try:
        cursor = conn.cursor()
        cursor.execute(f"""
            SELECT id, name, file_path as filePath, total_pages as totalPages, total_chunks as totalChunks,
                   extracted_text as extractedText, created_at as createdAt, updated_at as updatedAt,
                   COALESCE(format, 'pdf') as format, raw_content as rawContent
            FROM pdf_documents
            WHERE id = ? AND {VISIBLE_TO}
        """, (doc_id, user_id))
        doc_row = cursor.fetchone()
        if not doc_row:
            return None

        doc = dict(doc_row)
        fmt = doc.pop("format")
        raw = doc.pop("rawContent")
        doc["type"] = fmt
        doc["sourceType"] = fmt
        if raw:
            doc["rawContent"] = raw
        doc["source"] = "cloud"
        doc["syncStatus"] = "synced"

        cursor.execute("""
            SELECT id, document_id as documentId, chunk_index as chunkIndex, page_number as pageNumber,
                   title, content
            FROM pdf_chunks
            WHERE document_id = ?
            ORDER BY chunk_index ASC
        """, (doc_id,))
        chunk_rows = cursor.fetchall()

        chunks = []
        for c in chunk_rows:
            cd = dict(c)
            if fmt != "pdf":
                cd.pop("pageNumber", None)
            cd["documentTitle"] = doc["name"]
            cd["totalChunks"] = doc["totalChunks"]
            cd["text"] = cd["content"]
            chunks.append(cd)

        doc["chunks"] = chunks
        return doc
    finally:
        conn.close()


def delete_pdf_document(doc_id: str, user_id: int) -> Tuple[bool, Optional[str]]:
    """Delete a document this user may see, with its chunks. Returns (found, file_path for disk cleanup)."""
    db_path = get_db_path()
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    try:
        cursor = conn.cursor()
        cursor.execute("PRAGMA foreign_keys = ON;")
        cursor.execute(f"SELECT file_path FROM pdf_documents WHERE id = ? AND {VISIBLE_TO}", (doc_id, user_id))
        row = cursor.fetchone()
        if not row:
            return False, None
        file_path = row["file_path"]

        cursor.execute("DELETE FROM pdf_chunks WHERE document_id = ?", (doc_id,))
        cursor.execute("DELETE FROM pdf_documents WHERE id = ?", (doc_id,))
        conn.commit()
        return True, file_path
    finally:
        conn.close()
