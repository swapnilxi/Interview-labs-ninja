import { withTodoDb } from '../todo/_shared';
import { NextResponse } from 'next/server';
import { withDurableVercelSnapshot, runSyncedWrite } from '@/lib/server/neonSync';
import { getUserFromAuthHeader } from '../_shared/db';
export const REVISION_DDL = `CREATE TABLE IF NOT EXISTS lms_lesson_revisions (
  lesson_id TEXT NOT NULL REFERENCES lms_lessons(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  version INTEGER NOT NULL CHECK(version >= 2),
  title TEXT NOT NULL, generated_html TEXT NOT NULL, summary TEXT NOT NULL,
  model TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY(lesson_id,user_id,version)
)`;
type Content = { title: string; generated_html: string; summary: string };
export function listRevisions(lessonId: string, userId: number) {
  return withTodoDb(db => {
    db.exec(REVISION_DDL);
    return db.all('SELECT version,title,model,created_at FROM lms_lesson_revisions WHERE lesson_id=? AND user_id=? ORDER BY version DESC',lessonId,userId);
  });
}
export function readRevision(lessonId:string,userId:number,version:number) {
  return withTodoDb(db => {
    db.exec(REVISION_DDL);
    return db.get('SELECT version,title,generated_html,summary,model,created_at FROM lms_lesson_revisions WHERE lesson_id=? AND user_id=? AND version=?',lessonId,userId,version);
  });
}
function save(lessonId:string,userId:number,content:Content,model:string) {
  return withTodoDb(db => {
    db.exec(REVISION_DDL);
    return db.transaction(() => {
      if(!db.get('SELECT 1 FROM lms_lessons WHERE id=?',lessonId)) return null;
      return db.get('INSERT INTO lms_lesson_revisions(lesson_id,user_id,version,title,generated_html,summary,model) SELECT ?,?,COALESCE(MAX(version),1)+1,?,?,?,? FROM lms_lesson_revisions WHERE lesson_id=? AND user_id=? RETURNING version,title,generated_html,summary,model,created_at',lessonId,userId,content.title,content.generated_html,content.summary,model,lessonId,userId);
    });
  });
}
const commit = async (req:Request,lessonId:string,userId:number,content:Content,model:string) => {
  const user=getUserFromAuthHeader(req.headers.get('authorization'));
  if(!user || user.id!==userId) return NextResponse.json({detail:'Log in again to save your revision.'},{status:401});
  const row=save(lessonId,userId,content,model);
  return row ? NextResponse.json(row,{headers:{'Cache-Control':'private, no-store'}}) : NextResponse.json({detail:'Lesson not found'},{status:404});
};
export const savePrivateRevision=withDurableVercelSnapshot(commit, (req,id,uid,content,model)=>runSyncedWrite(()=>commit(req,id,uid,content,model)),{updatedBy:'lms-lesson-revision'});
