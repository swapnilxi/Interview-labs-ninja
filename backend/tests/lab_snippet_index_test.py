"""The Learning Library's snippet index is private and metadata-only."""

from pathlib import Path
import sqlite3
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from modules.lab_sections import snippets


class SnippetIndexTest(unittest.TestCase):
    def test_index_is_scoped_to_owner_and_lab_and_paginates_without_code(self):
        with tempfile.TemporaryDirectory() as folder:
            path = str(Path(folder) / "snippets.sqlite3")
            with sqlite3.connect(path) as database:
                snippets.ensure_table(database.cursor())
                database.executemany(
                    """
                    INSERT INTO lab_section_snippets
                    (user_id, lab_name, topic_id, section_id, title, code)
                    VALUES (?, ?, ?, 'implementation', ?, 'private code')
                    """,
                    [
                        (3, "dsa", "a", "First"),
                        (10, "dsa", "a", "Someone else's snippet"),
                        (0, "dsa", "a", "Shared snippet"),
                        (3, "python", "a", "Another lab"),
                        (3, "dsa", "b", "Second"),
                    ],
                )
            with patch.object(snippets, "get_db_path", return_value=path):
                first = snippets.list_personal_snippet_index(3, "dsa", 0, 1)
                second = snippets.list_personal_snippet_index(3, "dsa", 1, 1)
                empty = snippets.list_personal_snippet_index(999, "dsa", 0, 50)
            self.assertEqual(first["snippets"][0]["title"], "Second")
            self.assertTrue(first["has_more"])
            self.assertEqual(second["snippets"][0]["title"], "First")
            self.assertFalse(second["has_more"])
            self.assertNotIn("code", first["snippets"][0])
            self.assertEqual(empty, {"snippets": [], "has_more": False})


if __name__ == "__main__":
    unittest.main()
