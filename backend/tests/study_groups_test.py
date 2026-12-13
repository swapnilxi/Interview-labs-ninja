"""Synthetic SQLite test for study group permissions and shared DSA progress.
Run: cd backend && uv run python -m unittest discover -s tests -p study_groups_test.py
"""
import unittest
import sqlite3
from modules.dsa_lab import study_groups as s
from fastapi import HTTPException

class StudyGroupsTest(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(":memory:")
        self.db.row_factory=sqlite3.Row
        self.db.executescript("""
        PRAGMA foreign_keys=ON;
        CREATE TABLE users(id INTEGER PRIMARY KEY,display_name TEXT,role TEXT,status TEXT);
        INSERT INTO users VALUES(1,'Host','user','approved'),(2,'Learner','user','approved'),(3,'Admin','admin','approved'),(4,'Stranger','user','approved');
        CREATE TABLE dsa_topics(id TEXT PRIMARY KEY,name TEXT,brief TEXT,category TEXT,difficulty TEXT,is_custom INTEGER,owner_id INTEGER);
        INSERT INTO dsa_topics VALUES('seed','Two Sum','','Arrays','Easy',0,NULL),('private','Private notes','not shared','Arrays','Medium',1,2);
        CREATE TABLE lab_page_progress(user_id INTEGER,lab_name TEXT,topic_id TEXT,subtopic_id TEXT,
            completed_at TEXT NOT NULL DEFAULT (datetime('now')),UNIQUE(user_id,lab_name,topic_id,subtopic_id));
        """)
        self.db.executescript(s.DDL)
        self.gid=s.mutate(self.db,1,{"action":"create","name":"Interview prep"})["id"]
    def tearDown(self):
        self.db.close()
    def act(self,uid,action,**body):
        return s.mutate(self.db,uid,{"action":action,"groupId":self.gid,**body})
    def detail(self,uid):
        return s.detail(self.db,uid,self.gid)
    def test_approval_and_privacy(self):
        self.act(2,"join")
        self.assertEqual(self.detail(2)["questions"],[])
        with self.assertRaises(HTTPException) as ctx:
            self.act(4,"approve",userId=2)
        self.assertEqual(ctx.exception.status_code,403)
        self.act(3,"approve",userId=2)
        self.assertEqual(self.detail(3)["questions"],[])
        self.assertEqual([q["id"] for q in self.detail(2)["questions"]],["seed"])
        with self.assertRaises(HTTPException):
            self.act(1,"share",topicId="private")
        self.act(2,"share",topicId="private")
        self.assertEqual([q["id"] for q in self.detail(1)["questions"]],["seed","private"])
        self.act(2,"leave")
        self.assertEqual([q["id"] for q in self.detail(1)["questions"]],["seed"])
        self.assertFalse(self.detail(2)["questions"])
    def test_progress_and_undo(self):
        self.act(2,"join")
        self.act(1,"approve",userId=2)
        self.db.execute("INSERT INTO lab_page_progress(user_id,lab_name,topic_id,subtopic_id) VALUES(2,'dsa','seed','')")
        self.assertEqual(self.detail(1)["questions"][0]["doneBy"],[2])
        self.act(1,"complete",topicId="seed",completed=True)
        self.assertEqual(set(self.detail(2)["questions"][0]["doneBy"]),{1,2})
        self.act(1,"complete",topicId="seed",completed=False)
        self.assertEqual(self.detail(1)["questions"][0]["doneBy"],[2])
        with self.assertRaises(HTTPException):
            self.act(4,"complete",topicId="seed",completed=True)
    def test_new_member_question_and_removal(self):
        self.act(2,"join")
        self.act(1,"approve",userId=2)
        self.act(2,"add",name="New question",brief="Try this")
        added=self.detail(1)["questions"][1]
        self.assertEqual(added["addedBy"],2)
        self.act(1,"complete",topicId=added["id"],completed=True)
        self.assertEqual(self.detail(2)["questions"][1]["doneBy"],[1])
        self.act(1,"remove",userId=2)
        self.assertEqual(len(self.detail(1)["questions"]),1)
        self.assertEqual(self.detail(2)["status"],"none")

    def test_weekly_activity_rolls_over_at_monday_midnight_ist(self):
        self.act(2,"join")
        self.act(1,"approve",userId=2)
        self.db.executemany(
            "INSERT INTO lab_page_progress VALUES(?,'dsa',?,?,?)",
            [
                (1, "seed", "", "2026-12-13 18:29:59"),
                (2, "seed", "", "2026-12-13 18:30:00"),
                (1, "private", "", "2026-12-13 18:29:59"),
                (1, "seed", "subtopic", "2026-12-13 18:29:59"),
                (4, "seed", "", "2026-12-13 18:30:00"),
            ],
        )
        before = s.detail(self.db, 1, self.gid, now="2026-12-13 18:29:59")["weeklyActivity"]
        self.assertEqual(before["today"], "2026-12-13")
        self.assertEqual(before["thisWeekStart"], "2026-12-07")
        self.assertEqual(before["byMember"], {"1": {"2026-12-13": 1}})

        after = s.detail(self.db, 2, self.gid, now="2026-12-13 18:30:00")["weeklyActivity"]
        self.assertEqual(after["today"], "2026-12-14")
        self.assertEqual(after["thisWeekStart"], "2026-12-14")
        self.assertEqual(after["lastWeekStart"], "2026-12-07")
        self.assertEqual(after["byMember"], {"1": {"2026-12-13": 1}, "2": {"2026-12-14": 1}})
        self.assertNotIn("weeklyActivity", self.detail(4))

        self.act(2, "complete", topicId="seed", completed=False)
        after_undo = s.detail(self.db, 1, self.gid, now="2026-12-13 18:30:00")["weeklyActivity"]
        self.assertEqual(after_undo["byMember"], {"1": {"2026-12-13": 1}})
if __name__=="__main__":
    unittest.main()
