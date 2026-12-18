import type { TodoDb } from '../todo/_shared';

export function migrateStudyGroups(db: TodoDb) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS study_group_subjects (
      id TEXT PRIMARY KEY,
      group_id TEXT NOT NULL REFERENCES dsa_study_groups(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL CHECK(source IN ('legacy','lab','lms','custom')),
      source_id TEXT NOT NULL DEFAULT '',
      position INTEGER NOT NULL,
      archived INTEGER NOT NULL DEFAULT 0,
      weekly_target INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS study_group_subject_order
      ON study_group_subjects(group_id, archived, position, id);
    CREATE UNIQUE INDEX IF NOT EXISTS study_group_legacy_subject
      ON study_group_subjects(group_id) WHERE source='legacy';
    CREATE TABLE IF NOT EXISTS study_group_items (
      id TEXT PRIMARY KEY,
      subject_id TEXT NOT NULL REFERENCES study_group_subjects(id) ON DELETE CASCADE,
      resource_id TEXT,
      title TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      topic TEXT NOT NULL DEFAULT '',
      difficulty TEXT NOT NULL DEFAULT '',
      kind TEXT NOT NULL DEFAULT 'topic',
      href TEXT NOT NULL DEFAULT '',
      due_on TEXT,
      added_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      assigned_to INTEGER REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE(subject_id, resource_id)
    );
    CREATE INDEX IF NOT EXISTS study_group_item_subject ON study_group_items(subject_id, due_on);
    CREATE TABLE IF NOT EXISTS study_group_completion (
      item_id TEXT NOT NULL REFERENCES study_group_items(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      completed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY(item_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS study_group_discussion (
      id TEXT PRIMARY KEY,
      item_id TEXT NOT NULL REFERENCES study_group_items(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS study_group_discussion_item ON study_group_discussion(item_id, created_at);
    CREATE TABLE IF NOT EXISTS study_group_targets (
      subject_id TEXT NOT NULL REFERENCES study_group_subjects(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      weekly_target INTEGER NOT NULL,
      PRIMARY KEY(subject_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS study_group_requests (
      id TEXT PRIMARY KEY,
      group_id TEXT NOT NULL REFERENCES dsa_study_groups(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK(kind IN ('class','subject','resource')),
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      objectives TEXT NOT NULL,
      context TEXT NOT NULL,
      subject_id TEXT REFERENCES study_group_subjects(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','changes','rejected','approved','linked')),
      reviewer_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      response TEXT NOT NULL DEFAULT '',
      class_id TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS study_group_request_queue ON study_group_requests(kind, status, created_at);
    CREATE INDEX IF NOT EXISTS study_group_request_group ON study_group_requests(group_id, user_id, created_at);
    CREATE TABLE IF NOT EXISTS study_group_reminder_settings (
      group_id TEXT NOT NULL REFERENCES dsa_study_groups(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      muted INTEGER NOT NULL DEFAULT 0,
      opted_in INTEGER NOT NULL DEFAULT 0,
      quiet_start TEXT,
      quiet_end TEXT,
      timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
      PRIMARY KEY(group_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS study_group_nudges (
      sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      request_id TEXT NOT NULL,
      sent_at INTEGER NOT NULL,
      PRIMARY KEY(sender_id, recipient_id, request_id)
    );
    CREATE INDEX IF NOT EXISTS study_group_nudge_cooldown ON study_group_nudges(sender_id, recipient_id, sent_at);
    CREATE INDEX IF NOT EXISTS study_group_nudge_rate ON study_group_nudges(sender_id, sent_at);
    CREATE TABLE IF NOT EXISTS study_group_nudge_requests (
      sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      request_id TEXT NOT NULL,
      recipients INTEGER NOT NULL,
      PRIMARY KEY(sender_id, request_id)
    );
    INSERT INTO study_group_subjects(id, group_id, title, source, position)
      SELECT 'dsa-' || g.id, g.id, 'DSA Lab', 'legacy', 0
      FROM dsa_study_groups g
      WHERE NOT EXISTS (SELECT 1 FROM study_group_subjects s WHERE s.group_id=g.id AND s.source='legacy')
      ON CONFLICT DO NOTHING;
  `);
}
