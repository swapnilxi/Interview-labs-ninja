"""Standalone regression test: python3 backend/tests/cv_agrivision_seed_test.py."""
import importlib.util
import json
from pathlib import Path
import sqlite3

ROOT = Path(__file__).resolve().parents[2]
SEED = ROOT / "backend/modules/cv_lab"
spec = importlib.util.spec_from_file_location("cv_seed", SEED / "seed.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
topics = json.loads((SEED / "topics.json").read_text())
fallback = (ROOT / "frontend/src/modules/labs/cv-lab/topics.ts").read_text()
assert topics == json.loads(fallback.split("= ", 1)[1].strip().removesuffix(";"))
ids = {topic["id"] for topic in topics}
assert len(ids) == len(topics)
assert len({s["id"] for t in topics for s in t["subtopics"]}) == sum(len(t["subtopics"]) for t in topics)
advanced = [t for t in topics if t["category"] == "Advanced Computer Vision & Spatial AI"]
agri = [t for t in topics if t["id"].startswith("agri-")]
assert len(advanced) == 23 and len(agri) == 9
assert {"motion-aware-point-tracking", "cv-advanced-pixrenderer", "cv-advanced-scene-flow"} <= {t["id"] for t in advanced}

def db():
    conn = sqlite3.connect(":memory:")
    conn.execute("""CREATE TABLE cv_topics (
        id TEXT PRIMARY KEY, name TEXT, brief TEXT, category TEXT, difficulty TEXT,
        prerequisites_json TEXT, subtopics_json TEXT, is_custom INTEGER, owner_id INTEGER
    )""")
    return conn

def snapshot(conn):
    return conn.execute("SELECT * FROM cv_topics ORDER BY id").fetchall()

with db() as conn:
    cursor = conn.cursor()
    module.seed_cv_topics(cursor)
    assert len(snapshot(conn)) == len(topics)
    first = snapshot(conn)
    module.seed_cv_topics(cursor)
    assert snapshot(conn) == first

with db() as conn:
    conn.execute("INSERT INTO cv_topics VALUES ('image-basics', 'Edited name', 'Edited brief', 'Personal category', 'Easy', '[]', '[{\"id\":\"custom-sub\"}]', 0, NULL)")
    conn.execute("INSERT INTO cv_topics VALUES ('personal-topic', 'Custom', '', 'Personal category', 'Easy', '[]', '[]', 1, 42)")
    original = {row[0]: row for row in snapshot(conn)}
    cursor = conn.cursor()
    module.seed_cv_topics(cursor)
    seeded = {row[0]: row for row in snapshot(conn)}
    assert len(seeded) == len(topics) + 1
    assert all(seeded[k] == v for k, v in original.items())
    # A partially restored database must recover a missing default without touching unrelated rows.
    conn.execute("DELETE FROM cv_topics WHERE id='cv-advanced-pixrenderer'")
    module.seed_cv_topics(cursor)
    assert {row[0]: row for row in snapshot(conn)} == seeded

templates = json.loads((ROOT / "frontend/src/modules/labs/project/projectTemplates.json").read_text())
for key, group in [("agrivision-ai", agri), ("worldforge-ai", advanced)]:
    template = next(t for t in templates if t["id"] == key)
    assert all(f'/cv-lab?topic={t["id"]}' in template["context"] for t in group)
    assert len(template["context"]) <= 12000
print(f"PASS: {len(topics)} topics, 23 advanced, 9 AgriVision; clean/partial databases, idempotence, edits, fallback and project links.")

with db() as conn:
    topic = next(t for t in topics if len(t["subtopics"]) > 2)
    conn.execute("INSERT INTO cv_topics VALUES (?, ?, ?, ?, ?, ?, ?, 0, NULL)",
                 (topic["id"], topic["name"], "Edited brief", topic["category"], topic["difficulty"],
                  "[]", json.dumps([topic["subtopics"][0], {"id": "extra-user-subtopic"}])))
    module.seed_cv_topics(conn.cursor())
    row = conn.execute("SELECT brief, subtopics_json FROM cv_topics WHERE id=?", (topic["id"],)).fetchone()
    assert row[0] == "Edited brief"
    assert {item["id"] for item in json.loads(row[1])} == {item["id"] for item in topic["subtopics"]} | {"extra-user-subtopic"}
print("PASS: missing subtopics restored without deleting learner edits.")
