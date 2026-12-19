import { randomUUID } from 'node:crypto';
import { field } from '../dsaLab/studyGroups';
import { UPDATES_DDL } from '../lms/updatesSchema';
import { HttpError, type Row, type TodoDb } from '../todo/_shared';
import { countWords } from './metrics';
import type { Preferences } from './types';
import { getSubject, groupActor, groupMembers, preferencesFor, workspace } from './workspace';

export type GroupPush = {
  id: string;
  title: string;
  body: string;
  link: string;
  recipientIds: number[];
};

export function groupLink(groupId: string, subjectId?: string, itemId?: string) {
  const query = new URLSearchParams({ group: groupId });
  if (subjectId) query.set('subject', subjectId);
  if (itemId) query.set('item', itemId);
  return '/study-groups?' + query;
}

function inQuietHours(prefs: Preferences, now: Date) {
  const { quietStart, quietEnd, timezone } = prefs;
  if (!quietStart || !quietEnd || quietStart === quietEnd) return false;
  const local = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(now);
  return quietStart < quietEnd
    ? local >= quietStart && local < quietEnd
    : local >= quietStart || local < quietEnd;
}

export function saveGroupNotice(
  db: TodoDb,
  uid: number,
  gid: string,
  recipientIds: number[],
  title: string,
  body: string,
  link: string,
  respectMute = true,
  now = new Date(),
  includeInstructors = false
): GroupPush[] {
  db.exec(UPDATES_DDL);
  const eligible = new Set(groupMembers(db, gid, uid).map((member) => member.id));
  if (includeInstructors) {
    for (const row of db.all<{ id: number }>(
      "SELECT id FROM users WHERE status='approved' AND role IN ('instructor','admin','superadmin')"
    )) {
      eligible.add(row.id);
    }
  }
  const push: GroupPush[] = [];
  for (const recipient of new Set(recipientIds)) {
    if (recipient === uid || !eligible.has(recipient)) continue;
    const prefs = preferencesFor(db, gid, recipient);
    if (respectMute && prefs.muted) continue;
    const quiet = inQuietHours(prefs, now);
    const id = (quiet ? 'sg-quiet-' : 'sg-') + randomUUID();
    // Existing inbox scope accepts module-wide entries without a class. The
    // notification id lets the shared centre label them as Study Groups.
    db.run(
      `INSERT INTO lms_notifications(id,scope,class_id,title,body,link,sender_id,created_at)
      VALUES(?,'ai-lms',NULL,?,?,?,?,?)`,
      id,
      title,
      body,
      link,
      uid,
      now.toISOString()
    );
    db.run(
      'INSERT INTO lms_notification_recipients(notification_id,user_id) VALUES(?,?)',
      id,
      recipient
    );
    push.push({ id, title, body, link, recipientIds: quiet ? [] : [recipient] });
  }
  return push;
}

export function savePreferences(db: TodoDb, gid: string, uid: number, body: Row) {
  if (!groupActor(db, gid, uid).isMember)
    throw new HttpError(403, 'Join this group to set reminder preferences.');
  const quietStart = body.quietStart ?? '',
    quietEnd = body.quietEnd ?? '';
  const timezone = field(body.timezone ?? 'Asia/Kolkata', 80);
  const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  if (
    typeof body.muted !== 'boolean' ||
    typeof body.optedIn !== 'boolean' ||
    typeof quietStart !== 'string' ||
    typeof quietEnd !== 'string' ||
    Boolean(quietStart) !== Boolean(quietEnd) ||
    (quietStart && (!clock.test(quietStart) || !clock.test(quietEnd) || quietStart === quietEnd))
  ) {
    throw new HttpError(422, 'Enter distinct start and end times for quiet hours, or clear both.');
  }
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone });
  } catch {
    throw new HttpError(422, 'Enter a valid time zone such as Asia/Kolkata.');
  }
  db.run(
    `INSERT INTO study_group_reminder_settings(group_id,user_id,muted,opted_in,quiet_start,quiet_end,timezone)
    VALUES(?,?,?,?,?,?,?) ON CONFLICT(group_id,user_id) DO UPDATE SET muted=excluded.muted,opted_in=excluded.opted_in,
      quiet_start=excluded.quiet_start,quiet_end=excluded.quiet_end,timezone=excluded.timezone`,
    gid,
    uid,
    body.muted,
    body.optedIn,
    quietStart || null,
    quietEnd || null,
    timezone
  );
  return { saved: true };
}

function cooldownMs() {
  const value = Number(process.env.STUDY_GROUP_NUDGE_COOLDOWN_MINUTES ?? 15);
  return (Number.isFinite(value) && value >= 1 && value <= 1440 ? value : 15) * 60_000;
}

export function nudge(db: TodoDb, gid: string, uid: number, body: Row, now = new Date()) {
  const actor = groupActor(db, gid, uid);
  const audience = body.audience ?? 'individual';
  if (audience === 'individual' ? !actor.isMember : !actor.canManage) {
    throw new HttpError(403, 'You do not have permission to send this reminder.');
  }
  const requestId = field(body.requestId, 64);
  if (!/^[\w-]{8,64}$/.test(requestId)) throw new HttpError(422, 'Invalid reminder request.');
  const replay = db.get(
    'SELECT recipients FROM study_group_nudge_requests WHERE sender_id=? AND request_id=?',
    uid,
    requestId
  );
  if (replay) return { sent: replay.recipients, push: [] };
  if (!['quick', 'personal'].includes(body.mode))
    throw new HttpError(422, 'Choose a quick or personal reminder.');
  const message = body.mode === 'personal' ? field(body.message, 2000) : '';
  if (body.mode === 'personal' && (countWords(message) < 1 || countWords(message) >= 80)) {
    throw new HttpError(422, 'Keep personal reminders between 1 and 79 words.');
  }
  const subject = body.subjectId ? getSubject(db, gid, field(body.subjectId, 80)) : null;
  const itemId = body.itemId ? field(body.itemId, 200) : null;
  if (itemId && !subject) throw new HttpError(422, 'Select a subject before attaching an item.');
  const view = workspace(db, gid, uid, subject?.id ?? null, itemId);
  if (subject && !view.subjects.some((row) => row.id === subject.id))
    throw new HttpError(404, 'Subject not available.');
  const item = itemId ? view.items.find((row) => row.id === itemId) : undefined;
  if (itemId && !item) throw new HttpError(404, 'Learning item not available.');
  const start = view.week[0];
  const candidates = view.members.filter(
    (member) =>
      member.id !== uid &&
      member.canNudge &&
      (!subject || member.subjects.some((row) => row.subjectId === subject.id)) &&
      (!item || item.assignedTo === null || item.assignedTo === member.id)
  );
  let recipients: number[];
  switch (audience) {
    case 'individual':
      if (!Number.isSafeInteger(body.userId) || body.userId === uid)
        throw new HttpError(422, 'Select another member.');
      recipients = candidates
        .filter((member) => member.id === body.userId)
        .map((member) => member.id);
      break;
    case 'selected':
      if (
        !Array.isArray(body.userIds) ||
        body.userIds.length > 100 ||
        !body.userIds.every(Number.isSafeInteger)
      ) {
        throw new HttpError(422, 'Select up to 100 members.');
      }
      recipients = candidates
        .filter((member) => body.userIds.includes(member.id))
        .map((member) => member.id);
      break;
    case 'weekly':
      recipients = candidates
        .filter((member) =>
          member.subjects.some(
            (row) =>
              row.target > 0 &&
              (!subject || row.subjectId === subject.id) &&
              Object.entries(row.days).reduce(
                (sum, [day, count]) => sum + (day >= start && day <= view.today ? count : 0),
                0
              ) < row.target
          )
        )
        .map((member) => member.id);
      break;
    case 'assignment':
      if (!subject) throw new HttpError(422, 'Choose a subject with assignments.');
      recipients = candidates
        .filter((member) =>
          view.items.some(
            (row) =>
              row.kind === 'assignment' &&
              (row.assignedTo === null || row.assignedTo === member.id) &&
              !row.doneBy.includes(member.id)
          )
        )
        .map((member) => member.id);
      break;
    case 'opted-in':
      recipients = candidates
        .filter((member) => preferencesFor(db, gid, member.id).optedIn)
        .map((member) => member.id);
      break;
    case 'all':
      recipients = candidates.map((member) => member.id);
      break;
    default:
      throw new HttpError(422, 'Choose a reminder audience.');
  }
  if (!recipients.length) throw new HttpError(409, 'Nobody is eligible for this reminder.');
  const stamp = now.getTime();
  const recent = db.all<{ recipient_id: number }>(
    'SELECT DISTINCT recipient_id FROM study_group_nudges WHERE sender_id=? AND sent_at>?',
    uid,
    stamp - cooldownMs()
  );
  const onCooldown = new Set(recent.map((row) => row.recipient_id));
  recipients = recipients.filter((id) => !onCooldown.has(id));
  if (!recipients.length)
    throw new HttpError(429, 'A reminder was sent recently. Try again after the cooldown.');
  const sentLastHour =
    db.get(
      'SELECT COUNT(*) AS count FROM study_group_nudges WHERE sender_id=? AND sent_at>?',
      uid,
      stamp - 60 * 60_000
    )?.count ?? 0;
  if (sentLastHour + recipients.length > 100)
    throw new HttpError(429, 'You reached the hourly reminder limit.');
  const sender =
    db.get('SELECT display_name FROM users WHERE id=?', uid)?.display_name?.trim() ||
    'A group organizer';
  const push = saveGroupNotice(
    db,
    uid,
    gid,
    recipients,
    'Study reminder from ' + sender,
    message || `${sender} sent you a study reminder. Keep your learning streak going!`,
    groupLink(gid, subject?.id, itemId ?? undefined),
    true,
    now
  );
  for (const recipient of recipients) {
    db.run(
      'INSERT INTO study_group_nudges(sender_id,recipient_id,request_id,sent_at) VALUES(?,?,?,?)',
      uid,
      recipient,
      requestId,
      stamp
    );
  }
  db.run(
    'INSERT INTO study_group_nudge_requests(sender_id,request_id,recipients) VALUES(?,?,?)',
    uid,
    requestId,
    push.length
  );
  return { sent: push.length, push };
}
