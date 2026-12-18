import { randomUUID } from 'node:crypto';
import { HttpError, withTodoDb, parseJson, type TodoDb, type Row } from '../todo/_shared';
import { compileRoutes, dispatch, type TodoRoute } from '../todo/router';
import { ensureLabSchema, insertPrivateDsaQuestion } from '../labs';
import { ensureLabSectionsSchema } from '../labSections/schema';
import { withNeonRead, withNeonSync, withDurableVercelSnapshot } from '@/lib/server/neonSync';

export function schema(db: TodoDb) {
  ensureLabSchema(db);
  ensureLabSectionsSchema(db);
  db.exec(`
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
  `);
}
function inDb<T>(fn: (db: TodoDb) => T) {
  return withTodoDb(db => { schema(db); return db.transaction(() => fn(db)); });
}
const nameSql = "COALESCE(NULLIF(TRIM(u.display_name),''), 'Member ' || u.id)";
export const admin = (db: TodoDb, uid: number) => ['admin','superadmin'].includes(db.get('SELECT role FROM users WHERE id=?',uid)?.role);
export const membership = (db: TodoDb, gid: string, uid: number) =>
  db.get('SELECT status FROM dsa_study_group_members WHERE group_id=? AND user_id=?',gid,uid)?.status ?? 'none';
export function group(db: TodoDb, gid: string) {
  const g = db.get('SELECT g.*, ' + nameSql + ' AS hostName FROM dsa_study_groups g JOIN users u ON u.id=g.host_id WHERE g.id=? AND u.status=\'approved\'',gid);
  if (!g) throw new HttpError(404,'Study group not found');
  return g;
}
function cards(db: TodoDb, uid: number) {
  return db.all(`SELECT g.id,g.name,g.description,g.host_id AS hostId, ${nameSql} AS hostName,
    (SELECT COUNT(*) FROM dsa_study_group_members m JOIN users a ON a.id=m.user_id WHERE m.group_id=g.id AND m.status='approved' AND a.status='approved') AS memberCount,
    COALESCE((SELECT status FROM dsa_study_group_members WHERE group_id=g.id AND user_id=?),'none') AS status
    FROM dsa_study_groups g JOIN users u ON u.id=g.host_id WHERE u.status='approved' ORDER BY g.name,g.id`,uid);
}
export function legacyQuestions(db: TodoDb, gid: string) {
  return db.all(`SELECT t.id,t.name,t.brief,t.category,t.difficulty,NULL AS addedBy FROM dsa_topics t WHERE t.owner_id IS NULL
    UNION ALL SELECT t.id,t.name,t.brief,t.category,t.difficulty,s.user_id AS addedBy FROM dsa_study_group_questions s
    JOIN dsa_topics t ON t.id=s.topic_id AND t.owner_id=s.user_id JOIN dsa_study_group_members m ON m.group_id=s.group_id AND m.user_id=s.user_id AND m.status='approved'
    JOIN users u ON u.id=m.user_id AND u.status='approved' WHERE s.group_id=? ORDER BY addedBy,category,name`,gid);
}
function detail(db: TodoDb, uid: number, gid: string) {
  const g=group(db,gid), status=membership(db,gid,uid), canManage=g.host_id===uid || admin(db,uid);
  const people = (state: string) => db.all(`SELECT u.id, ${nameSql} AS name FROM dsa_study_group_members m JOIN users u ON u.id=m.user_id
    WHERE m.group_id=? AND m.status=? AND u.status='approved' ORDER BY name,u.id`,gid,state);
  const pending = canManage ? people('pending') : [];
  const result = { group: { id:g.id,name:g.name,description:g.description,hostId:g.host_id,hostName:g.hostName }, status,canManage,pending,me:uid };
  if(status!=='approved') return {...result,members:[],questions:[],shareable:[],myPlanIds:[]};
  const members=people('approved');
  const questions=legacyQuestions(db,gid);
  // Match the FastAPI week boundaries and use IST dates for completion cells.
  const weeks = db.get(`WITH clock(today) AS (SELECT date('now', '+05:30'))
    SELECT today, date(today, 'weekday 0', '-6 days') AS thisWeekStart,
           date(today, 'weekday 0', '-13 days') AS lastWeekStart FROM clock`)!;
  const done=db.all(`SELECT p.topic_id,p.user_id,date(p.completed_at, '+05:30') AS completedOn
    FROM lab_page_progress p JOIN dsa_study_group_members m ON m.user_id=p.user_id
    JOIN users u ON u.id=m.user_id AND u.status='approved' WHERE m.group_id=? AND m.status='approved' AND p.lab_name='dsa' AND p.subtopic_id=''`,gid);
  const visibleTopics = new Set(questions.map(question => question.id));
  const byTopic = new Map<string, number[]>();
  const byMember: Record<number, Record<string, number>> = {};
  for (const row of done) {
    if (!visibleTopics.has(row.topic_id)) continue;
    const users = byTopic.get(row.topic_id) ?? [];
    users.push(row.user_id);
    byTopic.set(row.topic_id, users);
    const day = row.completedOn;
    if (day && day >= weeks.lastWeekStart && day <= weeks.today) {
      const days = byMember[row.user_id] ??= {};
      days[day] = (days[day] ?? 0) + 1;
    }
  }
  const shareable=db.all('SELECT id,name FROM dsa_topics WHERE owner_id=? AND id NOT IN (SELECT topic_id FROM dsa_study_group_questions WHERE group_id=?) ORDER BY name',uid,gid);
  const hasPlan=db.get("SELECT 1 FROM sqlite_master WHERE type='table' AND name='dsa_week_plan_profiles'");
  const plan=hasPlan ? parseJson<Row>(db.get('SELECT plan_json FROM dsa_week_plan_profiles WHERE user_id=? AND is_active=1',uid)?.plan_json,{}) : {};
  return {...result,members,questions:questions.map(q=>({...q,doneBy:byTopic.get(q.id)??[]})),shareable,
    myPlanIds:Object.keys(plan.assignments??{}),weeklyActivity:{...weeks,byMember}};
}
export function field(value: unknown, max: number, required=true): string {
  if(typeof value!=='string' || value.trim().length>max || (required&&!value.trim())) throw new HttpError(422,'Invalid text field');
  return value.trim();
}
function mutate(db: TodoDb, uid: number, body: Row) {
  if(!body || typeof body!=='object' || Array.isArray(body)) throw new HttpError(422,'Invalid request');
  if(body.action==='create') {
    const name=field(body.name,80), description=field(body.description??'',400,false), id=randomUUID();
    db.run('INSERT INTO dsa_study_groups(id,name,description,host_id) VALUES(?,?,?,?)',id,name,description,uid);
    db.run("INSERT INTO dsa_study_group_members VALUES(?,?,'approved')",id,uid);
    return {id};
  }
  const gid=field(body.groupId,80), g=group(db,gid), state=membership(db,gid,uid), manage=g.host_id===uid||admin(db,uid);
  if(body.action==='join') {
    db.run("INSERT OR IGNORE INTO dsa_study_group_members VALUES(?,?,'pending')",gid,uid);
    return {id:gid};
  }
  if(body.action==='approve'||body.action==='decline'||body.action==='remove') {
    if(!manage) throw new HttpError(403,'Only the host or an admin can manage membership');
    const target=body.userId;
    if(!Number.isSafeInteger(target)||target===g.host_id) throw new HttpError(422,'Invalid member');
    if(body.action==='remove') {
      db.run('DELETE FROM dsa_study_group_questions WHERE group_id=? AND user_id=?',gid,target);
      db.run("DELETE FROM dsa_study_group_members WHERE group_id=? AND user_id=? AND status='approved'",gid,target);
    } else {
      db.run("UPDATE dsa_study_group_members SET status=? WHERE group_id=? AND user_id=? AND status='pending' AND EXISTS(SELECT 1 FROM users WHERE id=? AND status='approved')",body.action==='approve'?'approved':'declined',gid,target,target);
    }
    return {id:gid};
  }
  if(state!=='approved') throw new HttpError(403,'Your membership must be approved first');
  if(body.action==='leave') {
    if(g.host_id===uid) throw new HttpError(409,'The host cannot leave their group');
    db.run('DELETE FROM dsa_study_group_questions WHERE group_id=? AND user_id=?',gid,uid);
    db.run('DELETE FROM dsa_study_group_members WHERE group_id=? AND user_id=?',gid,uid);
  } else if(body.action==='share'||body.action==='add') {
    let id: string;
    if(body.action==='add') {
      id='group-question-'+randomUUID();
      insertPrivateDsaQuestion(db,uid,id,field(body.name,200),field(body.brief??'',2000,false));
    } else {
      id=field(body.topicId,200);
      if(!db.get('SELECT 1 FROM dsa_topics WHERE id=? AND owner_id=?',id,uid)) throw new HttpError(404,'Your question was not found');
    }
    db.run('INSERT OR IGNORE INTO dsa_study_group_questions VALUES(?,?,?)',gid,id,uid);
  } else if(body.action==='unshare') {
    db.run('DELETE FROM dsa_study_group_questions WHERE group_id=? AND topic_id=? AND (user_id=? OR ?)',gid,field(body.topicId,200),uid,manage?1:0);
  } else if(body.action==='complete') {
    const id=field(body.topicId,200);
    if(typeof body.completed!=='boolean') throw new HttpError(422,'Invalid completion state');
    if(!db.get(`SELECT 1 FROM dsa_topics t WHERE t.id=? AND (t.owner_id IS NULL OR EXISTS(
      SELECT 1 FROM dsa_study_group_questions s JOIN dsa_study_group_members m ON m.group_id=s.group_id AND m.user_id=s.user_id
      JOIN users u ON u.id=m.user_id AND u.status='approved' WHERE s.group_id=? AND s.topic_id=t.id AND s.user_id=t.owner_id AND m.status='approved'))`,id,gid)) throw new HttpError(404,'Question not found in this group');
    if(body.completed) db.run("INSERT OR IGNORE INTO lab_page_progress(user_id,lab_name,topic_id,subtopic_id) VALUES(?,'dsa',?,'')",uid,id);
    else db.run("DELETE FROM lab_page_progress WHERE user_id=? AND lab_name='dsa' AND topic_id=? AND subtopic_id=''",uid,id);
  } else throw new HttpError(422,'Unknown action');
  return {id:gid};
}
const routes: TodoRoute[]=[
  {method:'GET',path:'/study-groups',handler:({userId,query})=>inDb(db=>{const id=query.get('group');return id?detail(db,userId,id):{groups:cards(db,userId)};})},
  {method:'POST',path:'/study-groups',handler:async ({userId,json})=>{const body=await json();return inDb(db=>mutate(db,userId,body));}}
];
const compiled=compileRoutes(routes);
const direct=(req:Request,path:string[])=>dispatch(compiled,req,path);
const read=withNeonRead(direct),write=withNeonSync(direct);
const local=(req:Request,path:string[])=>req.method==='GET'?read(req,path):write(req,path);
export const handleStudyGroups=withDurableVercelSnapshot(direct,local,{updatedBy:'dsa-study-groups'});
