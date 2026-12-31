"""Isolated SQLite regression; no network, provider key or existing DB required."""
import importlib.util
import sqlite3
import sys
import tempfile
import types
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

def load(name, path):
    spec = importlib.util.spec_from_file_location(name, ROOT / path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

with tempfile.TemporaryDirectory() as temp:
    path = str(Path(temp) / "isolated.sqlite")
    common = types.ModuleType("modules.common.db")
    common.get_db_path = lambda: path
    sys.modules["modules.common.db"] = common
    schema = load("section_schema", "modules/lab_sections/schema.py")
    store = load("section_store", "modules/lab_sections/store.py")
    with sqlite3.connect(path) as conn:
        schema.create_tables(conn.cursor())
        schema.add_project_columns(conn.cursor())
        conn.execute("""INSERT INTO lab_section_content
           (user_id,lab_name,topic_id,subtopic_id,section_id,content,project_id)
           VALUES (1,'cv','pixel','','intuition','legacy A', 10)""")
        schema.ensure_project_section_content(conn.cursor())
    def save(content, project=None, owner=1):
        return store.save_section(owner, "cv", "pixel", "", "intuition", content, "", "generate", project)
    def read(project=None, owner=1):
        return store.fetch_saved_sections(owner, "cv", "pixel", "", project)["intuition"]["content"]
    assert read(10) == "legacy A"
    assert "intuition" not in store.fetch_saved_sections(1, "cv", "pixel", "")
    save("general")
    save("B", 20)
    save("A updated", 10)
    save("other user", 10, 2)
    with sqlite3.connect(path) as conn:
        schema.ensure_project_section_content(conn.cursor())
    assert (read(), read(10), read(20), read(10, 2)) == ("general", "A updated", "B", "other user")
    assert not store.fetch_saved_sections(1, "cv", "pixel", "", 99)
    for project, question in [(None, "general quiz"), (10, "AgriVision quiz"), (20, "WorldForge quiz")]:
        q = {"q": question, "options": ["a", "b", "c", "d"], "answer": 0, "explanation": "why"}
        assert len(store.add_quiz_questions(1, "cv", "pixel", "", [q], project)) == 1
        assert store.add_quiz_questions(1, "cv", "pixel", "", [q], project) == []
        assert [row["q"] for row in store.fetch_quiz_questions(1, "cv", "pixel", "", project)] == [question]
    assert not store.fetch_quiz_questions(2, "cv", "pixel", "", 10)
    print("PASS: additive migration, independent general/project content and quiz scopes, user isolation, idempotent quiz additions.")
