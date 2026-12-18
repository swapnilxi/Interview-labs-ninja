import { admin, group, legacyQuestions, membership } from '../dsaLab/studyGroups';
import { HttpError, type TodoDb } from '../todo/_shared';
import { canReadClass, classAccess, classResources, labResourceMap, tableExists } from './catalog';
import { learningCalendar } from './metrics';
import type { Item, Member, MemberMetrics, Preferences, Subject, Workspace } from './types';

export function groupActor(db: TodoDb, gid: string, uid: number) {
  const g = group(db, gid);
  const isMember = membership(db, gid, uid) === 'approved';
  const canManage = g.host_id === uid || admin(db, uid);
  if (!isMember && !canManage) throw new HttpError(403, 'Your membership must be approved first.');
  const role: string = db.get('SELECT role FROM users WHERE id=?', uid)?.role;
  return { g, isMember, canManage, role };
}

const subjectColumns = `id,title,description,source,source_id AS sourceId,position,archived,weekly_target AS weeklyTarget`;
export function subjectsForGroup(db: TodoDb, gid: string) {
  return db.all<Subject>(
    `SELECT ${subjectColumns} FROM study_group_subjects WHERE group_id=? ORDER BY position,id`,
    gid
  );
}

export function getSubject(db: TodoDb, gid: string, subjectId: string, includeArchived = false) {
  const subject = db.get<Subject>(
    `SELECT ${subjectColumns} FROM study_group_subjects WHERE group_id=? AND id=? AND (archived=0 OR ?)`,
    gid,
    subjectId,
    includeArchived
  );
  if (!subject) throw new HttpError(404, 'Subject not available.');
  return subject;
}

export function groupMembers(db: TodoDb, gid: string, uid: number): Member[] {
  return db
    .all<Member & { muted: number }>(
      `
    SELECT u.id,COALESCE(NULLIF(TRIM(u.display_name),''),'Member ' || u.id) AS name,
      u.role, g.host_id=u.id AS isHost,COALESCE(p.muted,0) AS muted
    FROM dsa_study_group_members m JOIN users u ON u.id=m.user_id AND u.status='approved'
    JOIN dsa_study_groups g ON g.id=m.group_id
    LEFT JOIN study_group_reminder_settings p ON p.group_id=m.group_id AND p.user_id=u.id
    WHERE m.group_id=? AND m.status='approved' ORDER BY name,u.id`,
      gid
    )
    .map(({ muted, ...member }) => ({ ...member, canNudge: member.id !== uid && !muted }));
}

export function preferencesFor(db: TodoDb, gid: string, uid: number): Preferences {
  const row = db.get(
    'SELECT * FROM study_group_reminder_settings WHERE group_id=? AND user_id=?',
    gid,
    uid
  );
  return {
    muted: Boolean(row?.muted),
    optedIn: Boolean(row?.opted_in),
    quietStart: row?.quiet_start ?? '',
    quietEnd: row?.quiet_end ?? '',
    timezone: row?.timezone ?? 'Asia/Kolkata',
  };
}

const itemColumns = `id,subject_id AS subjectId,resource_id AS resourceId,title,description,topic,
  difficulty,kind,href,due_on AS dueOn,added_by AS addedBy,assigned_to AS assignedTo`;
type StoredItem = Omit<Item, 'doneBy' | 'eligibleCount'> & { subjectId: string };
export function storedItem(db: TodoDb, subjectId: string, itemId: string) {
  return db.get<StoredItem>(
    `SELECT ${itemColumns} FROM study_group_items WHERE subject_id=? AND id=?`,
    subjectId,
    itemId
  );
}

type Completion = { source: string; item: string; uid: number; day: string | null };
function completionIndex(db: TodoDb, gid: string) {
  const roster = `JOIN dsa_study_group_members m ON m.user_id=p.user_id AND m.group_id=? AND m.status='approved'`;
  const lab = db.all<Completion>(
    `SELECT p.lab_name AS source,p.topic_id AS item,p.user_id AS uid,
      date(p.completed_at,'+05:30') AS day
    FROM lab_page_progress p ${roster} WHERE p.subtopic_id='' AND (
      (p.lab_name='dsa' AND EXISTS(SELECT 1 FROM study_group_subjects WHERE group_id=? AND source='legacy' AND archived=0))
      OR EXISTS(SELECT 1 FROM study_group_items i JOIN study_group_subjects s ON s.id=i.subject_id
        WHERE s.group_id=? AND s.archived=0 AND s.source='lab' AND s.source_id=p.lab_name AND i.resource_id=p.topic_id)
    )`,
    gid,
    gid,
    gid
  );
  const custom = db.all<Completion>(
    `SELECT 'custom' AS source,p.item_id AS item,p.user_id AS uid,
      date(p.completed_at,'+05:30') AS day
    FROM study_group_completion p ${roster}
    JOIN study_group_items i ON i.id=p.item_id JOIN study_group_subjects s ON s.id=i.subject_id
    WHERE s.group_id=? AND s.archived=0`,
    gid,
    gid
  );
  const lessons = tableExists(db, 'lms_user_progress')
    ? db.all<Completion>(
        `
    SELECT 'lms' AS source,p.lesson_id AS item,p.user_id AS uid,date(MAX(p.last_viewed_at),'+05:30') AS day
    FROM lms_user_progress p ${roster}
    WHERE p.completed=1 AND EXISTS(SELECT 1 FROM study_group_items i JOIN study_group_subjects s ON s.id=i.subject_id
      WHERE s.group_id=? AND s.archived=0 AND s.source='lms' AND i.resource_id=p.lesson_id)
    GROUP BY p.lesson_id,p.user_id`,
        gid,
        gid
      )
    : [];
  const index = new Map<string, Map<number, string | null>>();
  for (const row of [...lab, ...custom, ...lessons]) {
    const key = JSON.stringify([row.source, row.item]);
    const byMember = index.get(key) ?? new Map();
    byMember.set(row.uid, row.day);
    index.set(key, byMember);
  }
  return index;
}

export function learningRequests(
  db: TodoDb,
  uid: number,
  role: string,
  gid?: string,
  canManage = false
) {
  const canReview = ['instructor', 'admin', 'superadmin'].includes(role);
  if (!gid && !canReview) throw new HttpError(403, 'Instructor access is required.');
  const where = gid
    ? `r.group_id=? AND (r.user_id=? OR ? OR (r.kind='class' AND ?))`
    : `r.kind='class' AND r.status IN ('pending','changes','approved')`;
  return db.all<Workspace['requests'][number]>(
    `
    SELECT r.id,r.group_id AS groupId,g.name AS groupName,r.user_id AS userId,r.kind,r.title,r.description,
      r.objectives,r.context,r.response,r.status,r.subject_id AS subjectId
    FROM study_group_requests r JOIN dsa_study_groups g ON g.id=r.group_id
    WHERE ${where} ORDER BY r.created_at DESC,r.id LIMIT 100`,
    ...(gid ? [gid, uid, canManage, canReview] : [])
  );
}

export function workspace(
  db: TodoDb,
  gid: string,
  uid: number,
  selected: string | null,
  itemId: string | null
): Workspace {
  const actor = groupActor(db, gid, uid);
  const roster = groupMembers(db, gid, uid);
  const classes = classAccess(db);
  const subjects = subjectsForGroup(db, gid).filter(
    (subject) =>
      (actor.canManage || !subject.archived) &&
      (subject.source !== 'lms' || canReadClass(classes, subject.sourceId, uid, actor.role))
  );
  const memberMetrics: MemberMetrics[] = roster.map((member) => ({ ...member, subjects: [] }));
  const activeSubjects = subjects.filter((subject) => !subject.archived);
  const selectedId =
    selected ||
    (activeSubjects.find((subject) => subject.source === 'legacy') ?? activeSubjects[0])?.id;
  const targetByMember = new Map(
    db
      .all(
        `SELECT t.subject_id,t.user_id,t.weekly_target FROM study_group_targets t
    JOIN study_group_subjects s ON s.id=t.subject_id WHERE s.group_id=?`,
        gid
      )
      .map((row) => [JSON.stringify([row.subject_id, row.user_id]), Number(row.weekly_target)])
  );
  const stored = db.all<StoredItem>(
    `SELECT ${itemColumns} FROM study_group_items
    WHERE subject_id IN (SELECT id FROM study_group_subjects WHERE group_id=? AND archived=0)
    ORDER BY due_on IS NULL,due_on,topic,title,id`,
    gid
  );
  const itemsBySubject = new Map<string, StoredItem[]>();
  for (const item of stored) {
    const list = itemsBySubject.get(item.subjectId) ?? [];
    list.push(item);
    itemsBySubject.set(item.subjectId, list);
  }
  const done = completionIndex(db, gid);
  const items: Item[] = [];
  for (const subject of subjects) {
    if (subject.archived) continue;
    const eligible = memberMetrics.filter(
      (member) =>
        subject.source !== 'lms' || canReadClass(classes, subject.sourceId, member.id, member.role)
    );
    const counts = new Map(
      eligible.map((member) => {
        const metrics = {
          subjectId: subject.id,
          total: 0,
          completed: 0,
          days: {} as Record<string, number>,
          target:
            targetByMember.get(JSON.stringify([subject.id, member.id])) ?? subject.weeklyTarget,
        };
        member.subjects.push(metrics);
        return [member.id, metrics];
      })
    );
    const source =
      subject.source === 'legacy'
        ? 'dsa'
        : subject.source === 'lab'
          ? subject.sourceId
          : subject.source;
    const resources =
      subject.source === 'lms'
        ? classResources(db, subject.sourceId)
        : subject.source === 'lab'
          ? (labResourceMap(db, subject.sourceId)?.resources ?? [])
          : [];
    const canonical = new Map(resources.map((resource) => [resource.id, resource]));
    const entries: StoredItem[] =
      subject.source === 'legacy'
        ? legacyQuestions(db, gid).map((row) => ({
            id: row.id,
            subjectId: subject.id,
            resourceId: row.id,
            title: row.name,
            description: row.brief,
            topic: row.category,
            difficulty: row.difficulty,
            kind: 'question',
            href: '',
            addedBy: row.addedBy,
            dueOn: null,
            assignedTo: null,
          }))
        : (itemsBySubject.get(subject.id) ?? []);
    for (const entry of entries) {
      const resource = entry.resourceId ? canonical.get(entry.resourceId) : undefined;
      if (entry.resourceId && subject.source !== 'legacy' && !resource) continue;
      const byMember = done.get(
        JSON.stringify([entry.resourceId ? source : 'custom', entry.resourceId ?? entry.id])
      );
      const doneBy: number[] = [];
      let eligibleCount = 0;
      for (const [memberId, metric] of counts) {
        if (entry.assignedTo !== null && entry.assignedTo !== memberId) continue;
        eligibleCount++;
        metric.total++;
        if (!byMember?.has(memberId)) continue;
        metric.completed++;
        doneBy.push(memberId);
        const day = byMember.get(memberId);
        if (day) metric.days[day] = (metric.days[day] ?? 0) + 1;
      }
      if (
        subject.id === selectedId &&
        (subject.source !== 'legacy' || actor.isMember) &&
        (entry.assignedTo === null || entry.assignedTo === uid || actor.canManage)
      ) {
        items.push({
          ...entry,
          ...(resource
            ? {
                title: resource.title,
                topic: resource.topic,
                difficulty: resource.difficulty,
                href: resource.href,
              }
            : {}),
          doneBy,
          eligibleCount,
        });
      }
    }
  }
  const discussion = items.some((item) => item.id === itemId)
    ? db
        .all<Workspace['discussion'][number]>(
          `
    SELECT d.id,d.body,d.user_id AS userId,u.display_name AS name,d.created_at AS createdAt
    FROM study_group_discussion d JOIN users u ON u.id=d.user_id
    WHERE d.item_id=? ORDER BY d.created_at DESC,d.rowid DESC LIMIT 100`,
          itemId
        )
        .reverse()
    : [];
  return {
    subjects,
    members: memberMetrics,
    me: uid,
    isMember: actor.isMember,
    canManage: actor.canManage,
    preferences: preferencesFor(db, gid, uid),
    items,
    discussion,
    requests: learningRequests(db, uid, actor.role, gid, actor.canManage),
    ...learningCalendar(),
  };
}
