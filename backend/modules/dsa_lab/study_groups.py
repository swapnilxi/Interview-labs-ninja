"""DSA study groups; mirror frontend/fe-apis/dsaLab/studyGroups.ts.
Only approved members see progress and explicitly shared private questions.
"""
import json
import sqlite3
from contextlib import contextmanager
from uuid import uuid4

from fastapi import HTTPException
from modules.common.db import get_db_path

DDL = """
    CREATE TABLE IF NOT EXISTS dsa_study_groups (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
      host_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS dsa_study_group_members (
      group_id TEXT NOT NULL REFERENCES dsa_study_groups(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL CHECK(status IN ('pending','approved','declined')),
      PRIMARY KEY(group_id,user_id)
    );
    CREATE TABLE IF NOT EXISTS dsa_study_group_questions (
      group_id TEXT NOT NULL REFERENCES dsa_study_groups(id) ON DELETE CASCADE,
      topic_id TEXT NOT NULL REFERENCES dsa_topics(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      PRIMARY KEY(group_id,topic_id)
    );
  """
NAME = "COALESCE(NULLIF(TRIM(u.display_name),''), 'Member ' || u.id)"

@contextmanager
def connection():
    conn = sqlite3.connect(get_db_path(), timeout=5)
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("PRAGMA foreign_keys=ON")
        conn.executescript(DDL)
        conn.execute("BEGIN IMMEDIATE")
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

def one(db, sql, *args):
    row = db.execute(sql, args).fetchone()
    return dict(row) if row else None

def rows(db, sql, *args):
    return [dict(r) for r in db.execute(sql, args)]

def fail(status, detail):
    raise HTTPException(status_code=status, detail=detail)

def group(db, gid):
    g = one(db, f"SELECT g.*, {NAME} AS hostName FROM dsa_study_groups g JOIN users u ON u.id=g.host_id WHERE g.id=? AND u.status='approved'", gid)
    if not g:
        fail(404, "Study group not found")
    return g

def membership(db, gid, uid):
    return (one(db, "SELECT status FROM dsa_study_group_members WHERE group_id=? AND user_id=?",gid,uid) or {}).get("status","none")

def manager(db,g,uid):
    return g["host_id"] == uid or (one(db,"SELECT role FROM users WHERE id=?",uid) or {}).get("role") in ("admin","superadmin")

def cards(db,uid):
    return rows(db, f"""SELECT g.id,g.name,g.description,g.host_id AS hostId,{NAME} AS hostName,
        (SELECT COUNT(*) FROM dsa_study_group_members m JOIN users a ON a.id=m.user_id WHERE m.group_id=g.id AND m.status='approved' AND a.status='approved') AS memberCount,
        COALESCE((SELECT status FROM dsa_study_group_members WHERE group_id=g.id AND user_id=?),'none') AS status
        FROM dsa_study_groups g JOIN users u ON u.id=g.host_id WHERE u.status='approved' ORDER BY g.name,g.id""",uid)

def detail(db, uid, gid, *, now="now"):
    g=group(db,gid)
    status=membership(db,gid,uid)
    can_manage=manager(db,g,uid)
    def people(state):
        return rows(db,f"""SELECT u.id,{NAME} AS name FROM dsa_study_group_members m JOIN users u ON u.id=m.user_id
            WHERE m.group_id=? AND m.status=? AND u.status='approved' ORDER BY name,u.id""",gid,state)
    result={"group":{"id":g["id"],"name":g["name"],"description":g["description"],"hostId":g["host_id"],"hostName":g["hostName"]},
            "status":status,"canManage":can_manage,"pending":people("pending") if can_manage else [],"me":uid,
            "members":[],"questions":[],"shareable":[],"myPlanIds":[]}
    if status!="approved":
        return result
    members=people("approved")
    questions=rows(db,"""SELECT t.id,t.name,t.brief,t.category,t.difficulty,NULL AS addedBy FROM dsa_topics t WHERE t.owner_id IS NULL
        UNION ALL SELECT t.id,t.name,t.brief,t.category,t.difficulty,s.user_id AS addedBy FROM dsa_study_group_questions s
        JOIN dsa_topics t ON t.id=s.topic_id AND t.owner_id=s.user_id JOIN dsa_study_group_members m ON m.group_id=s.group_id AND m.user_id=s.user_id AND m.status='approved'
        JOIN users u ON u.id=m.user_id AND u.status='approved' WHERE s.group_id=? ORDER BY addedBy,category,name""",gid)
    # SQLite stores completion times in UTC. Use the IST calendar date for
    # both the Monday rollover and the individual activity cells.
    weeks = one(db, """WITH clock(today) AS (SELECT date(?, '+05:30'))
        SELECT today, date(today, 'weekday 0', '-6 days') AS thisWeekStart,
               date(today, 'weekday 0', '-13 days') AS lastWeekStart FROM clock""", now)
    done=rows(db,"""SELECT p.topic_id,p.user_id,date(p.completed_at, '+05:30') AS completedOn
        FROM lab_page_progress p JOIN dsa_study_group_members m ON m.user_id=p.user_id
        JOIN users u ON u.id=m.user_id AND u.status='approved' WHERE m.group_id=? AND m.status='approved' AND p.lab_name='dsa' AND p.subtopic_id=''""",gid)
    visible_topics = {question["id"] for question in questions}
    by_topic = {}
    by_member = {}
    for row in done:
        if row["topic_id"] not in visible_topics:
            continue
        by_topic.setdefault(row["topic_id"],[]).append(row["user_id"])
        day = row["completedOn"]
        if day and weeks["lastWeekStart"] <= day <= weeks["today"]:
            days = by_member.setdefault(str(row["user_id"]), {})
            days[day] = days.get(day, 0) + 1
    for q in questions:
        q["doneBy"]=by_topic.get(q["id"],[])
    shareable=rows(db,"SELECT id,name FROM dsa_topics WHERE owner_id=? AND id NOT IN (SELECT topic_id FROM dsa_study_group_questions WHERE group_id=?) ORDER BY name",uid,gid)
    plan={}
    if one(db,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='dsa_week_plan_profiles'"):
        r=one(db,"SELECT plan_json FROM dsa_week_plan_profiles WHERE user_id=? AND is_active=1",uid)
        if r:
            try:
                plan=json.loads(r["plan_json"])
            except (TypeError,ValueError):
                pass
    result.update(members=members,questions=questions,shareable=shareable,
                  myPlanIds=list(plan.get("assignments",{})) if isinstance(plan,dict) else [],
                  weeklyActivity={**weeks, "byMember": by_member})
    return result

def field(value, max_len, required=True):
    if not isinstance(value,str) or len(value.strip())>max_len or (required and not value.strip()):
        fail(422,"Invalid text field")
    return value.strip()

def mutate(db,uid,body):
    if not isinstance(body,dict):
        fail(422,"Invalid request")
    action=body.get("action")
    if action=="create":
        name=field(body.get("name"),80)
        description=field(body.get("description",""),400,False)
        gid=str(uuid4())
        db.execute("INSERT INTO dsa_study_groups(id,name,description,host_id) VALUES(?,?,?,?)",(gid,name,description,uid))
        db.execute("INSERT INTO dsa_study_group_members VALUES(?,?,'approved')",(gid,uid))
        return {"id":gid}
    gid=field(body.get("groupId"),80)
    g=group(db,gid)
    state=membership(db,gid,uid)
    manage=manager(db,g,uid)
    if action=="join":
        db.execute("INSERT OR IGNORE INTO dsa_study_group_members VALUES(?,?,'pending')",(gid,uid))
        return {"id":gid}
    if action in ("approve","decline","remove"):
        if not manage:
            fail(403,"Only the host or an admin can manage membership")
        target=body.get("userId")
        if type(target) is not int or abs(target)>2**53-1 or target==g["host_id"]:
            fail(422,"Invalid member")
        if action=="remove":
            db.execute("DELETE FROM dsa_study_group_questions WHERE group_id=? AND user_id=?",(gid,target))
            db.execute("DELETE FROM dsa_study_group_members WHERE group_id=? AND user_id=? AND status='approved'",(gid,target))
        else:
            db.execute("UPDATE dsa_study_group_members SET status=? WHERE group_id=? AND user_id=? AND status='pending' AND EXISTS(SELECT 1 FROM users WHERE id=? AND status='approved')",("approved" if action=="approve" else "declined",gid,target,target))
        return {"id":gid}
    if state!="approved":
        fail(403,"Your membership must be approved first")
    if action=="leave":
        if g["host_id"]==uid:
            fail(409,"The host cannot leave their group")
        db.execute("DELETE FROM dsa_study_group_questions WHERE group_id=? AND user_id=?",(gid,uid))
        db.execute("DELETE FROM dsa_study_group_members WHERE group_id=? AND user_id=?",(gid,uid))
    elif action in ("share","add"):
        if action=="add":
            tid="group-question-"+str(uuid4())
            db.execute("INSERT INTO dsa_topics(id,name,brief,category,difficulty,is_custom,owner_id) VALUES(?,?,?,'User Added','Medium',1,?)",(tid,field(body.get("name"),200),field(body.get("brief",""),2000,False),uid))
        else:
            tid=field(body.get("topicId"),200)
            if not one(db,"SELECT 1 FROM dsa_topics WHERE id=? AND owner_id=?",tid,uid):
                fail(404,"Your question was not found")
        db.execute("INSERT OR IGNORE INTO dsa_study_group_questions VALUES(?,?,?)",(gid,tid,uid))
    elif action=="unshare":
        db.execute("DELETE FROM dsa_study_group_questions WHERE group_id=? AND topic_id=? AND (user_id=? OR ?)",(gid,field(body.get("topicId"),200),uid,int(manage)))
    elif action=="complete":
        tid=field(body.get("topicId"),200)
        completed=body.get("completed")
        if type(completed) is not bool:
            fail(422,"Invalid completion state")
        if not one(db,"""SELECT 1 FROM dsa_topics t WHERE t.id=? AND (t.owner_id IS NULL OR EXISTS(
          SELECT 1 FROM dsa_study_group_questions s JOIN dsa_study_group_members m ON m.group_id=s.group_id AND m.user_id=s.user_id
          JOIN users u ON u.id=m.user_id AND u.status='approved' WHERE s.group_id=? AND s.topic_id=t.id AND s.user_id=t.owner_id AND m.status='approved'))""",tid,gid):
            fail(404,"Question not found in this group")
        if completed:
            db.execute("INSERT OR IGNORE INTO lab_page_progress(user_id,lab_name,topic_id,subtopic_id) VALUES(?,'dsa',?,'')",(uid,tid))
        else:
            db.execute("DELETE FROM lab_page_progress WHERE user_id=? AND lab_name='dsa' AND topic_id=? AND subtopic_id=''",(uid,tid))
    else:
        fail(422,"Unknown action")
    return {"id":gid}

def get_groups(uid, gid=None):
    with connection() as db:
        return detail(db,uid,gid) if gid else {"groups":cards(db,uid)}

def post_groups(uid, body):
    with connection() as db:
        return mutate(db,uid,body)
