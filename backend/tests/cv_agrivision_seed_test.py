"""Standalone regression check: python3 backend/tests/cv_agrivision_seed_test.py."""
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
fallback = (ROOT / "frontend/src/modules/labs/cv-lab/agrivisionTopics.ts").read_text()
assert topics == json.loads(fallback.split("= ", 1)[1].strip().removesuffix(";"))
assert len({topic["id"] for topic in topics}) == len(topics)
assert len({sub["id"] for topic in topics for sub in topic["subtopics"]}) == sum(
    len(topic["subtopics"]) for topic in topics
)
assert len({topic["category"] for topic in topics}) == 3
db = sqlite3.connect(":memory:")
cur = db.cursor()
cur.execute("""CREATE TABLE cv_topics (
    id TEXT PRIMARY KEY, name TEXT, brief TEXT, category TEXT, difficulty TEXT,
    prerequisites_json TEXT, subtopics_json TEXT, is_custom INTEGER
)""")
cur.execute("INSERT INTO cv_topics VALUES ('existing', 'User-edited', '', 'Existing', 'Easy', '[]', '[]', 0)")
module.seed_cv_topics(cur)
assert cur.execute("SELECT count(*) FROM cv_topics").fetchone()[0] == len(topics) + 1
cur.execute("UPDATE cv_topics SET name='Edited by user' WHERE id=?", (topics[0]["id"],))
module.seed_cv_topics(cur)
assert cur.execute("SELECT count(*) FROM cv_topics").fetchone()[0] == len(topics) + 1
assert cur.execute("SELECT name FROM cv_topics WHERE id=?", (topics[0]["id"],)).fetchone()[0] == "Edited by user"
assert cur.execute("SELECT name FROM cv_topics WHERE id='existing'").fetchone()[0] == "User-edited"
cur.execute("DELETE FROM cv_topics")
module.seed_cv_topics(cur)
assert cur.execute("SELECT count(*) FROM cv_topics").fetchone()[0] > len(topics)
for topic in topics:
    assert cur.execute("SELECT count(*) FROM cv_topics WHERE id=?", (topic["id"],)).fetchone()[0] == 1
templates = json.loads((ROOT / "frontend/src/modules/labs/project/projectTemplates.json").read_text())
template = next(t for t in templates if t["id"] == "agrivision-ai")
assert all(f'/cv-lab?topic={topic["id"]}' in template["context"] for topic in topics)
assert len(template["context"]) <= 12000
print(f"PASS: {len(topics)} topics, existing/new DB seeding, idempotence, edited rows, fallback parity and project links.")
