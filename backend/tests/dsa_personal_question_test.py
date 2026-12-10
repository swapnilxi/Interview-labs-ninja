"""Exercise the FastAPI planner and private catalog using a disposable empty SQLite file."""
import os
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from modules.auth.dependencies import get_current_user_id
from modules.dsa_lab.router import router
from modules.dsa_lab.schema import create_week_plan_table, create_week_plan_profiles_table


class PersonalQuestionTest(unittest.TestCase):
    def test_private_question_and_plan_are_saved_together(self):
        app = FastAPI()
        app.include_router(router)
        user = 1
        app.dependency_overrides[get_current_user_id] = lambda: user
        with tempfile.TemporaryDirectory() as temp, patch.dict(
            os.environ, {"LABNINJA_TEST_DB_PATH": str(Path(temp) / "synthetic.sqlite3")}
        ), TestClient(app) as client:
            with sqlite3.connect(os.environ["LABNINJA_TEST_DB_PATH"]) as conn:
                create_week_plan_table(conn.cursor())
                create_week_plan_profiles_table(conn.cursor())
            base = {"weeks": 3, "assignments": {"graphs": 1}, "profileId": None}
            response = client.put("/dsa/week-plan", json={
                **base,
                "newQuestion": {"name": " My own graph question ", "week": 3, "shared": True},
            })
            self.assertEqual(response.status_code, 200, response.text)
            data = response.json()
            question = data["question"]
            self.assertEqual(question["category"], "User Added")
            self.assertFalse(question["isShared"])
            self.assertEqual(
                client.get("/dsa/week-plan").json()["plan"]["assignments"],
                {"graphs": 1, question["id"]: 3},
            )
            self.assertIn(question["id"], {t["id"] for t in client.get("/dsa/topics").json()})
            bad = client.put("/dsa/week-plan", json={
                **base,
                "profileId": data["plan"]["profileId"],
                "newQuestion": {"name": "Invalid week", "week": 4},
            })
            self.assertEqual(bad.status_code, 422, bad.text)
            self.assertNotIn("Invalid week", {t["name"] for t in client.get("/dsa/topics").json()})
            user = 2
            self.assertIsNone(client.get("/dsa/week-plan").json()["plan"])
            self.assertNotIn(question["id"], {t["id"] for t in client.get("/dsa/topics").json()})


if __name__ == "__main__":
    unittest.main()
