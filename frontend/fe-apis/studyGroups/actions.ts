import { randomUUID } from 'node:crypto';
import { field } from '../dsaLab/studyGroups';
import { markLessonCompleted } from '../lms/db';
import { HttpError, type Row, type TodoDb } from '../todo/_shared';
import {
  canReadClass,
  classAccess,
  classResources,
  labResourceMap,
  sourceResources,
} from './catalog';
import { groupLink, nudge, saveGroupNotice, savePreferences } from './notifications';
import { getSubject, groupActor, groupMembers, storedItem, subjectsForGroup } from './workspace';
import type { Subject } from './types';

function requireManage(canManage: boolean) {
  if (!canManage)
    throw new HttpError(403, 'Only the host or an administrator can manage subjects.');
}

function dateField(value: unknown) {
  const date = field(value ?? '', 10, false);
  if (!date) return null;
  const parsed = new Date(date + 'T00:00:00Z');
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== date
  ) {
    throw new HttpError(422, 'Enter a valid due date.');
  }
  return date;
}

function validResourceLink(value: unknown) {
  const href = field(value ?? '', 1000, false);
  if (!href) return '';
  if (/^\/(?!\/)[^\\\s]*$/.test(href)) return href;
  try {
    if (new URL(href).protocol === 'https:') return href;
  } catch {
    /* handled below */
  }
  throw new HttpError(422, 'Use an HTTPS link or an in-app path.');
}

function insertSubject(
  db: TodoDb,
  gid: string,
  title: string,
  description: string,
  source: string,
  sourceId = ''
) {
  const id = randomUUID();
  db.run(
    `INSERT INTO study_group_subjects(id,group_id,title,description,source,source_id,position)
    SELECT ?,?,?,?,?,?,COALESCE(MAX(position),-1)+1 FROM study_group_subjects WHERE group_id=?`,
    id,
    gid,
    title,
    description,
    source,
    sourceId,
    gid
  );
  return id;
}

function insertLinks(db: TodoDb, subjectId: string, source: string, ids: string[]) {
  for (const id of ids) {
    db.run(
      `INSERT OR IGNORE INTO study_group_items(id,subject_id,resource_id,kind) VALUES(?,?,?,?)`,
      randomUUID(),
      subjectId,
      id,
      source === 'lms' ? 'lesson' : 'topic'
    );
  }
}

function subjectImport(db: TodoDb, gid: string, uid: number, role: string, body: Row) {
  const source = field(body.source, 10);
  const sourceId = field(body.sourceId, 200);
  const listing = sourceResources(db, uid, role, source, sourceId);
  const available = new Set(listing.resources.map((resource) => resource.id));
  const ids = body.resourceIds === undefined ? [...available] : body.resourceIds;
  if (
    !Array.isArray(ids) ||
    ids.length === 0 ||
    ids.length > 5000 ||
    !ids.every((id) => available.has(id))
  ) {
    throw new HttpError(422, 'Select at least one available topic or lesson.');
  }
  const title = field(body.title ?? '', 120, false) || listing.title;
  const subjectId = insertSubject(db, gid, title, '', source === 'plan' ? 'lab' : source, sourceId);
  insertLinks(db, subjectId, source, [...new Set<string>(ids)]);
  return { subjectId };
}

function reviewRequest(db: TodoDb, uid: number, body: Row) {
  const id = field(body.requestId, 80);
  const request = db.get('SELECT * FROM study_group_requests WHERE id=?', id);
  if (!request) throw new HttpError(404, 'Request not available.');
  const gid = request.group_id;
  const role = db.get('SELECT role FROM users WHERE id=?', uid)?.role;
  if (request.kind === 'class') {
    if (!['instructor', 'admin', 'superadmin'].includes(role))
      throw new HttpError(403, 'Instructor access is required.');
  } else {
    requireManage(groupActor(db, gid, uid).canManage);
  }
  const status = body.status;
  const response = field(body.response ?? '', 1000, status === 'changes');
  let subjectId: string | undefined;
  let classId: string | null = null;
  if (status === 'linked') {
    if (request.kind !== 'class' || request.status !== 'approved')
      throw new HttpError(409, 'Approve the class request before linking it.');
    const classKey = field(body.classId, 200);
    classId = db.get(
      'SELECT id FROM lms_classes WHERE id=? OR slug=? ORDER BY id=? DESC LIMIT 1',
      classKey,
      classKey,
      classKey
    )?.id;
    if (!classId) throw new HttpError(404, 'Class not available.');
    const source = sourceResources(db, uid, role, 'lms', classId);
    subjectId = insertSubject(db, gid, source.title, '', 'lms', classId);
    insertLinks(
      db,
      subjectId,
      'lms',
      source.resources.map((item) => item.id)
    );
  } else {
    if (request.status !== 'pending' || !['approved', 'changes', 'rejected'].includes(status)) {
      throw new HttpError(409, 'This request has already been reviewed.');
    }
    if (status === 'approved' && request.kind === 'subject') {
      subjectId = insertSubject(db, gid, request.title, request.description, 'custom');
    }
    if (status === 'approved' && request.kind === 'resource') {
      const subject = getSubject(db, gid, request.subject_id);
      db.run(
        `INSERT INTO study_group_items(id,subject_id,title,description,kind,href,added_by)
        VALUES(?,?,?,?,'resource',?,?)`,
        randomUUID(),
        subject.id,
        request.title,
        request.description,
        request.context,
        request.user_id
      );
    }
  }
  db.run(
    'UPDATE study_group_requests SET status=?, reviewer_id=?, response=?, class_id=? WHERE id=?',
    status,
    uid,
    response,
    classId,
    id
  );
  const recipients =
    status === 'linked' ? groupMembers(db, gid, uid).map((member) => member.id) : [request.user_id];
  const push = saveGroupNotice(
    db,
    uid,
    gid,
    recipients,
    status === 'linked'
      ? 'A study group class is available'
      : 'Your study group request was reviewed',
    status === 'linked'
      ? 'Open the group to see the linked class if you have access.'
      : response || `Your request was ${status}.`,
    groupLink(gid, status === 'linked' ? subjectId : undefined),
    false
  );
  return { subjectId, push };
}

export function mutateWorkspace(db: TodoDb, uid: number, body: Row) {
  if (!body || typeof body !== 'object' || Array.isArray(body))
    throw new HttpError(422, 'Invalid request.');
  if (body.action === 'review') return reviewRequest(db, uid, body);
  const gid = field(body.groupId, 80);
  const actor = groupActor(db, gid, uid);
  if (body.action === 'nudge') return nudge(db, gid, uid, body);
  if (body.action === 'preferences') return savePreferences(db, gid, uid, body);
  if (body.action === 'create-subject') {
    requireManage(actor.canManage);
    return {
      subjectId: insertSubject(
        db,
        gid,
        field(body.title, 120),
        field(body.description ?? '', 2000, false),
        'custom'
      ),
    };
  }
  if (body.action === 'import') {
    requireManage(actor.canManage);
    return subjectImport(db, gid, uid, actor.role, body);
  }
  if (body.action === 'request' || body.action === 'revise-request') {
    if (!actor.isMember) throw new HttpError(403, 'Join the group to make requests.');
    const kind = body.kind;
    if (!['class', 'subject', 'resource'].includes(kind))
      throw new HttpError(422, 'Choose a request type.');
    const title = field(body.title, 120);
    const description = field(body.description ?? '', 2000, kind === 'class');
    const objectives = field(body.objectives ?? '', 2000, kind === 'class');
    const context =
      kind === 'resource'
        ? validResourceLink(body.context)
        : field(body.context ?? '', 2000, false);
    const subjectId =
      kind === 'resource' ? getSubject(db, gid, field(body.subjectId, 80)).id : null;
    if (subjectId) {
      const subject = getSubject(db, gid, subjectId);
      if (
        subject.source === 'legacy' ||
        (subject.source === 'lms' &&
          !canReadClass(classAccess(db), subject.sourceId, uid, actor.role))
      ) {
        throw new HttpError(404, 'Subject not available.');
      }
    }
    const id = body.action === 'revise-request' ? field(body.requestId, 80) : randomUUID();
    if (body.action === 'revise-request') {
      const changed = db.run(
        `UPDATE study_group_requests SET title=?,description=?,objectives=?,context=?,status='pending',response=''
        WHERE id=? AND group_id=? AND user_id=? AND kind=? AND subject_id IS ? AND status='changes'`,
        title,
        description,
        objectives,
        context,
        id,
        gid,
        uid,
        kind,
        subjectId
      );
      if (!changed.changes) throw new HttpError(409, 'This request is no longer open for edits.');
    } else {
      db.run(
        `INSERT INTO study_group_requests(id,group_id,user_id,kind,title,description,objectives,context,subject_id)
        VALUES(?,?,?,?,?,?,?,?,?)`,
        id,
        gid,
        uid,
        kind,
        title,
        description,
        objectives,
        context,
        subjectId
      );
    }
    if (kind === 'class') {
      const reviewers = db
        .all<{ id: number }>(
          `SELECT id FROM users WHERE status='approved'
        AND role IN ('instructor','admin','superadmin') ORDER BY id`
        )
        .map((row) => row.id);
      const push = saveGroupNotice(
        db,
        uid,
        gid,
        reviewers,
        'New AI LMS class request',
        'A study group member submitted a class request for review.',
        '/study-groups?review=classes',
        true,
        new Date(),
        true
      );
      return { requestId: id, push };
    }
    return { requestId: id };
  }
  const subject = getSubject(
    db,
    gid,
    field(body.subjectId, 80),
    actor.canManage && body.action === 'organize'
  );
  if (
    subject.source === 'lms' &&
    !canReadClass(classAccess(db), subject.sourceId, uid, actor.role)
  ) {
    throw new HttpError(404, 'Subject not available.');
  }
  if (body.action === 'organize') {
    requireManage(actor.canManage);
    if (body.title !== undefined) {
      db.run(
        'UPDATE study_group_subjects SET title=? WHERE id=?',
        field(body.title, 120),
        subject.id
      );
    }
    if (typeof body.archived === 'boolean') {
      db.run('UPDATE study_group_subjects SET archived=? WHERE id=?', body.archived, subject.id);
    }
    if (body.direction === -1 || body.direction === 1) {
      const list = subjectsForGroup(db, gid).filter((row) => row.archived === subject.archived);
      const index = list.findIndex((row) => row.id === subject.id);
      const other = list[index + body.direction];
      if (other) {
        db.run('UPDATE study_group_subjects SET position=? WHERE id=?', subject.position, other.id);
        db.run('UPDATE study_group_subjects SET position=? WHERE id=?', other.position, subject.id);
      }
    }
    return { saved: true };
  }
  if (body.action === 'target') {
    if (!Number.isSafeInteger(body.target) || body.target < 0 || body.target > 1000)
      throw new HttpError(422, 'Enter a target from 0 to 1,000 items.');
    if (body.scope === 'group') {
      requireManage(actor.canManage);
      db.run('UPDATE study_group_subjects SET weekly_target=? WHERE id=?', body.target, subject.id);
    } else {
      if (!actor.isMember) throw new HttpError(403, 'Join the group to set a personal target.');
      db.run(
        `INSERT INTO study_group_targets(subject_id,user_id,weekly_target) VALUES(?,?,?)
        ON CONFLICT(subject_id,user_id) DO UPDATE SET weekly_target=excluded.weekly_target`,
        subject.id,
        uid,
        body.target
      );
    }
    return { saved: true };
  }
  if (subject.source === 'legacy')
    throw new HttpError(422, 'Use the DSA workspace to manage DSA questions.');
  if (body.action === 'add-item') {
    if (!actor.isMember && !actor.canManage)
      throw new HttpError(403, 'Join the group to contribute.');
    const kind = body.kind;
    if (
      ![
        'topic',
        'question',
        'resource',
        'objective',
        'assignment',
        'plan',
        'challenge',
        'note',
        'doubt',
      ].includes(kind)
    ) {
      throw new HttpError(422, 'Choose a learning item type.');
    }
    const assignedTo = body.assignedTo ?? null;
    if (assignedTo !== null || kind === 'assignment' || kind === 'challenge')
      requireManage(actor.canManage);
    if (
      assignedTo !== null &&
      (!Number.isSafeInteger(assignedTo) ||
        !groupMembers(db, gid, uid).some(
          (row) =>
            row.id === assignedTo &&
            (subject.source !== 'lms' ||
              canReadClass(classAccess(db), subject.sourceId, row.id, row.role))
        ))
    ) {
      throw new HttpError(422, 'Choose a member who can access this subject.');
    }
    const id = randomUUID();
    db.run(
      `INSERT INTO study_group_items(id,subject_id,title,description,topic,difficulty,kind,href,due_on,added_by,assigned_to)
      VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
      id,
      subject.id,
      field(body.title, 200),
      field(body.description ?? '', 5000, false),
      field(body.topic ?? '', 120, false),
      field(body.difficulty ?? '', 40, false),
      kind,
      validResourceLink(body.href),
      dateField(body.dueOn),
      uid,
      assignedTo
    );
    return { itemId: id };
  }
  const item = storedItem(db, subject.id, field(body.itemId, 80));
  if (!item || (item.assignedTo !== null && item.assignedTo !== uid && !actor.canManage)) {
    throw new HttpError(404, 'Learning item not available.');
  }
  if (body.action === 'comment') {
    if (!actor.isMember) throw new HttpError(403, 'Join the group to discuss this item.');
    ensureResource(db, subject, item.resourceId);
    db.run(
      'INSERT INTO study_group_discussion(id,item_id,user_id,body) VALUES(?,?,?,?)',
      randomUUID(),
      item.id,
      uid,
      field(body.message, 2000)
    );
  } else if (body.action === 'remove-comment') {
    db.run(
      'DELETE FROM study_group_discussion WHERE id=? AND item_id=? AND (user_id=? OR ?)',
      field(body.commentId, 80),
      item.id,
      uid,
      actor.canManage
    );
  } else if (body.action === 'complete') {
    if (!actor.isMember || (item.assignedTo !== null && item.assignedTo !== uid))
      throw new HttpError(403, 'This item is not assigned to you.');
    if (typeof body.completed !== 'boolean') throw new HttpError(422, 'Invalid completion state.');
    ensureResource(db, subject, item.resourceId);
    if (!item.resourceId) {
      if (body.completed)
        db.run(
          'INSERT OR IGNORE INTO study_group_completion(item_id,user_id) VALUES(?,?)',
          item.id,
          uid
        );
      else db.run('DELETE FROM study_group_completion WHERE item_id=? AND user_id=?', item.id, uid);
    } else if (subject.source === 'lab') {
      if (body.completed)
        db.run(
          "INSERT OR IGNORE INTO lab_page_progress(user_id,lab_name,topic_id,subtopic_id) VALUES(?,?,?,'')",
          uid,
          subject.sourceId,
          item.resourceId
        );
      else
        db.run(
          "DELETE FROM lab_page_progress WHERE user_id=? AND lab_name=? AND topic_id=? AND subtopic_id=''",
          uid,
          subject.sourceId,
          item.resourceId
        );
    } else {
      const previous = db.get(
        'SELECT completed FROM lms_user_progress WHERE user_id=? AND lesson_id=?',
        uid,
        item.resourceId
      );
      if (Boolean(previous?.completed) !== body.completed)
        markLessonCompleted(item.resourceId, body.completed, uid, db);
    }
  } else {
    throw new HttpError(422, 'Unknown action.');
  }
  return { saved: true };
}

function ensureResource(db: TodoDb, subject: Subject, resourceId: string | null) {
  if (!resourceId) return;
  const resources =
    subject.source === 'lms'
      ? classResources(db, subject.sourceId)
      : labResourceMap(db, subject.sourceId)?.resources;
  if (!resources?.some((resource) => resource.id === resourceId))
    throw new HttpError(404, 'Learning item not available.');
}
