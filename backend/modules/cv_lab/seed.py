from __future__ import annotations

import json
import sqlite3
from pathlib import Path


def seed_cv_topics(cursor: sqlite3.Cursor) -> None:
    """Insert missing built-in topics on every startup, never replace existing rows."""
    topics = json.loads(Path(__file__).with_name("topics.json").read_text(encoding="utf-8"))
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
