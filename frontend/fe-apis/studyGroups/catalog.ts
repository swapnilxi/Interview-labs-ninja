import { LAB_CATALOG } from '@/modules/labs/common/labCatalog';
import { LABS } from '../labs';
import { HttpError, parseJson, type TodoDb } from '../todo/_shared';

const labSources = LAB_CATALOG.flatMap((entry) => {
  const config = Object.values(LABS).find((lab) => lab.sectionLab === entry.key);
  return config ? [{ ...entry, table: config.table }] : [];
});

export type Resource = {
  id: string;
  title: string;
  topic: string;
  difficulty: string;
  href: string;
};
export type ClassAccess = Map<string, { id: string; name: string; members: Set<number> | null }>;

export function tableExists(db: TodoDb, table: string) {
  return Boolean(db.get("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", table));
}

export function classAccess(db: TodoDb): ClassAccess {
  if (!tableExists(db, 'lms_classes')) return new Map();
  // Older built-in classes have no owner. For owned classes, use class-level
  // enrollment and ownership independently of Study Groups membership.
  const ownerColumn = db
    .all<{ name: string }>('PRAGMA table_info(lms_classes)')
    .some((col) => col.name === 'owner_id');
  const classes = db.all<{ id: string; name: string; owner_id: number | null }>(
    `SELECT id, name, ${ownerColumn ? 'owner_id' : 'NULL AS owner_id'} FROM lms_classes ORDER BY name, id`
  );
  const result: ClassAccess = new Map(
    classes.map((row) => [
      row.id,
      {
        id: row.id,
        name: row.name,
        members: row.owner_id === null ? null : new Set([row.owner_id]),
      },
    ])
  );
  if (tableExists(db, 'lms_class_members')) {
    for (const row of db.all(
      "SELECT class_id, user_id FROM lms_class_members WHERE status='enrolled'"
    )) {
      result.get(row.class_id)?.members?.add(row.user_id);
    }
  }
  return result;
}

export function canReadClass(classes: ClassAccess, classId: string, uid: number, role: string) {
  const source = classes.get(classId);
  return Boolean(
    source &&
    (source.members === null || source.members.has(uid) || ['admin', 'superadmin'].includes(role))
  );
}

export function sourceOptions(db: TodoDb, uid: number, role: string) {
  const classes = classAccess(db);
  return {
    labs: labSources.map((lab) => ({ id: lab.key, title: lab.label })),
    classes: [...classes.values()]
      .filter((cls) => canReadClass(classes, cls.id, uid, role))
      .map((cls) => ({ id: cls.id, title: cls.name })),
  };
}

export function labResourceMap(db: TodoDb, sourceId: string) {
  const lab = labSources.find((entry) => entry.key === sourceId);
  if (!lab) return null;
  return {
    title: lab.label,
    resources: db
      .all<Omit<Resource, 'href'>>(
        `SELECT id, name AS title, category AS topic, difficulty FROM ${lab.table} WHERE owner_id IS NULL ORDER BY category, name, id`
      )
      .map((row) => ({ ...row, href: lab.path + '?' + new URLSearchParams({ topic: row.id }) })),
  };
}

export function classResources(db: TodoDb, classId: string) {
  if (!tableExists(db, 'lms_lessons')) return [];
  return db
    .all(
      `SELECT l.id,l.title,COALESCE(s.name,'Lessons') AS topic,'' AS difficulty,
    c.slug AS classSlug,s.slug AS subjectSlug,l.slug AS lessonSlug
    FROM lms_lessons l JOIN lms_classes c ON c.id=l.class_id
    LEFT JOIN lms_subjects s ON s.id=l.subject_id AND s.class_id=c.id
    WHERE l.class_id=? ORDER BY s.order_index,s.name,l.order_index,l.title,l.id`,
      classId
    )
    .map(({ id, title, topic, difficulty, classSlug, subjectSlug, lessonSlug }): Resource => ({
      id,
      title,
      topic,
      difficulty,
      href:
        '/ai-lms/classes/' +
        (subjectSlug ? [classSlug, subjectSlug, lessonSlug] : [classSlug, 'lesson', lessonSlug])
          .map(encodeURIComponent)
          .join('/'),
    }));
}

export function sourceResources(
  db: TodoDb,
  uid: number,
  role: string,
  source: string,
  sourceId: string
) {
  if (source === 'plan' && sourceId === 'dsa') {
    const profile = tableExists(db, 'dsa_week_plan_profiles')
      ? db.get<{ plan_json: string }>(
          'SELECT plan_json FROM dsa_week_plan_profiles WHERE user_id=? AND is_active=1',
          uid
        )
      : null;
    const plan = parseJson<{ assignments?: Record<string, unknown> }>(profile?.plan_json, {});
    const assigned = new Set(Object.keys(plan?.assignments ?? {}));
    const lab = labResourceMap(db, sourceId);
    return {
      title: 'DSA study plan',
      resources: lab?.resources.filter((resource) => assigned.has(resource.id)) ?? [],
    };
  }
  if (source === 'lab') {
    const lab = labResourceMap(db, sourceId);
    if (lab) return lab;
  }
  if (source === 'lms') {
    const classes = classAccess(db);
    if (canReadClass(classes, sourceId, uid, role)) {
      return { title: classes.get(sourceId)!.name, resources: classResources(db, sourceId) };
    }
  }
  throw new HttpError(404, 'Learning source not available.');
}
