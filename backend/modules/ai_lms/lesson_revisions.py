"""Private lesson versions; the canonical lms_lessons row remains Version 1."""
import sqlite3
from modules.common.db import get_db_path
DDL = """CREATE TABLE IF NOT EXISTS lms_lesson_revisions (
  lesson_id TEXT NOT NULL REFERENCES lms_lessons(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  version INTEGER NOT NULL CHECK(version >= 2),
  title TEXT NOT NULL, generated_html TEXT NOT NULL, summary TEXT NOT NULL,
  model TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY(lesson_id,user_id,version)
)"""
def requested_revision_model(model=None, custom_model=None, ollama_model=None):
    """Label the requested model, without using fields from an inactive provider."""
    def text(value):
        return value.strip() if isinstance(value, str) else ""

    chosen = text(model)
    label = chosen
    if chosen == "custom":
        label = text(custom_model) or chosen
    elif chosen == "ollama":
        label = text(ollama_model) or chosen
    elif chosen.startswith("ollama::"):
        label = chosen.removeprefix("ollama::") or "ollama"
    return (label or "Configured default")[:160]


def _connect():
    conn=sqlite3.connect(get_db_path(), timeout=10)
    conn.row_factory=sqlite3.Row
    conn.execute("PRAGMA foreign_keys=ON")
    conn.execute(DDL)
    return conn
def list_revisions(lesson_id,user_id):
    conn=_connect()
    try:
        return [dict(r) for r in conn.execute("SELECT version,title,model,created_at FROM lms_lesson_revisions WHERE lesson_id=? AND user_id=? ORDER BY version DESC",(lesson_id,user_id))]
    finally:
        conn.close()
def read_revision(lesson_id,user_id,version):
    conn=_connect()
    try:
        row=conn.execute("SELECT version,title,generated_html,summary,model,created_at FROM lms_lesson_revisions WHERE lesson_id=? AND user_id=? AND version=?",(lesson_id,user_id,version)).fetchone()
        return dict(row) if row else None
    finally:
        conn.close()
def save_revision(lesson_id,user_id,content,model):
    conn=_connect()
    try:
        conn.execute("BEGIN IMMEDIATE")
        row=conn.execute("INSERT INTO lms_lesson_revisions(lesson_id,user_id,version,title,generated_html,summary,model) SELECT ?,?,COALESCE(MAX(version),1)+1,?,?,?,? FROM lms_lesson_revisions WHERE lesson_id=? AND user_id=? RETURNING version,title,generated_html,summary,model,created_at",(lesson_id,user_id,content["title"],content["generated_html"],content["summary"],model,lesson_id,user_id)).fetchone()
        conn.commit()
        return dict(row)
    finally:
        conn.close()
