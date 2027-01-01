from __future__ import annotations

import json
import sqlite3
from pathlib import Path


def seed_cv_topics(cursor: sqlite3.Cursor) -> None:
    """Insert missing built-in topics on every startup, never replace existing rows."""
    topics = json.loads(Path(__file__).with_name("topics.json").read_text(encoding="utf-8"))
    has_owner = any(col[1] == "owner_id" for col in cursor.execute("PRAGMA table_info(cv_topics)").fetchall())
    for topic in topics:
        cursor.execute(
            """
            INSERT OR IGNORE INTO cv_topics (
                id, name, brief, category, difficulty, prerequisites_json, subtopics_json, is_custom
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 0)
            """,
            (
                topic["id"], topic["name"], topic["brief"], topic["category"], topic["difficulty"],
                json.dumps(topic.get("prerequisites", [])),
                json.dumps(topic.get("subtopics", [])),
            ),
        )

        # Extend canonical shared defaults without touching personal topics, renamed defaults,
        # existing subtopic text, or user-specific override rows.
        if not has_owner:
            continue
        row = cursor.execute(
            "SELECT subtopics_json FROM cv_topics WHERE id=? AND owner_id IS NULL AND is_custom=0 AND name=? AND category=?",
            (topic["id"], topic["name"], topic["category"]),
        ).fetchone()
        if row:
            try:
                old = json.loads(row[0])
                if not isinstance(old, list):
                    continue
                present = {sub["id"] for sub in old}
                additions = [sub for sub in topic.get("subtopics", []) if sub["id"] not in present]
                if additions:
                    cursor.execute("UPDATE cv_topics SET subtopics_json=? WHERE id=? AND owner_id IS NULL AND is_custom=0",
                                   (json.dumps(old + additions), topic["id"]))
            except (ValueError, TypeError, KeyError):
                pass
