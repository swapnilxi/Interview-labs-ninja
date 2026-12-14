"""Run using an isolated temporary SQLite DB; never touches production."""
import sqlite3
import tempfile
import unittest
from unittest.mock import patch
from modules.ai_lms import lesson_revisions as r
class RevisionsTest(unittest.TestCase):
    def test_requested_model_ignores_inactive_provider_fields(self):
        self.assertEqual(r.requested_revision_model("gemini-flash", "custom-stale", "llama3.2"), "gemini-flash")
        self.assertEqual(r.requested_revision_model("custom", "custom-active", "llama3.2"), "custom-active")
        self.assertEqual(r.requested_revision_model("ollama", "custom-stale", "llama3.2"), "llama3.2")
        self.assertEqual(r.requested_revision_model("ollama::qwen", None, "llama3.2"), "qwen")
        self.assertEqual(r.requested_revision_model(None, "custom-stale", "llama3.2"), "Configured default")

    def test_private_history(self):
        with tempfile.TemporaryDirectory() as folder:
            path=folder+"/test.sqlite"
            conn=sqlite3.connect(path)
            conn.executescript("CREATE TABLE users(id INTEGER PRIMARY KEY); INSERT INTO users VALUES(1),(2); CREATE TABLE lms_lessons(id TEXT PRIMARY KEY, generated_html TEXT); INSERT INTO lms_lessons VALUES('lesson','original');")
            conn.close()
            with patch.object(r,'get_db_path',return_value=path):
                first=r.save_revision('lesson',1,{'title':'A','generated_html':'private A','summary':''},'model A')
                second=r.save_revision('lesson',1,{'title':'B','generated_html':'private B','summary':''},'model B')
                other=r.save_revision('lesson',2,{'title':'C','generated_html':'private C','summary':''},'model C')
                self.assertEqual([first['version'],second['version'],other['version']],[2,3,2])
                self.assertEqual([v['version'] for v in r.list_revisions('lesson',1)],[3,2])
                self.assertIsNone(r.read_revision('lesson',2,3))
                self.assertEqual(r.read_revision('lesson',1,2)['generated_html'],'private A')
                conn=sqlite3.connect(path)
                self.assertEqual(conn.execute("SELECT generated_html FROM lms_lessons").fetchone()[0],'original')
                conn.close()
