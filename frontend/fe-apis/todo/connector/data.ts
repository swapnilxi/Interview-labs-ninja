import { withTodoDb, type Row } from '../_shared';
import { workspaceContext, schedulesContext } from '../agent/context';

// Constant table/field allowlist; all queries bind account IDs, never accept a table or SQL from a tool.
const sections = {
  tasks: 'id, parent_id, title, status, priority, due_date, time_estimate, context, intention, definition_of_done, is_recurring, recurrence_interval, recurrence_custom_days, remind_at, pinned, updated_at',
  task_notes: 'id, task_id, content, note_type, created_at',
  quick_tasks: 'id, title, date, done, quadrant, due_date, time_estimate, context, original_task_id, exported_task_id, exported_project_id',
  quick_tasks_archive: 'id, title, date, done, quadrant, archived_at, original_task_id',
  routine_groups: 'id, name, kind, description, days, active_on, order_index, updated_at',
  routine_items: 'id, group_id, title, priority, notes, done_on, order_index, updated_at',
  projects: 'id, title, description, status, priority, due_date, eisenhower_quadrant',
  project_nodes: 'id, project_id, parent_node_id, title, node_type, context, intention, definition_of_done, time_estimate, due_date, exported_task_id, order_index',
  goal_nodes: 'id, parent_id, title, description, level, status, priority, due_date, order_index',
  todo_schedules: 'id, title, kind, message, rule, timezone, enabled, agent_context, add_tasks, use_web, write_report, last_status, last_run_at, last_output',
  todo_schedule_runs: 'id, schedule_id, scheduled_for, status, title, output, report, started_at, finished_at',
  daily_plans: 'id, plan_date, available_hours, task_ids, reasoning, summary',
  inbox: 'id, content, created_at',
} as const;
export const sectionNames = Object.keys(sections);
type Section = keyof typeof sections;
const isSection = (s: unknown): s is Section => typeof s === 'string' && Object.prototype.hasOwnProperty.call(sections, s);
const safeInt = (v: unknown, min: number, max: number) => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
export function listRecords(user: number, args: Row) {
  if (!isSection(args.section)) throw new Error('Unknown section');
  const limit = args.limit ?? 20, after = args.after_id ?? 0;
  if (!safeInt(limit, 1, 50) || !safeInt(after, 0, Number.MAX_SAFE_INTEGER)) throw new Error('Invalid pagination');
  const table = args.section;
  return withTodoDb(db => {
    const rows = db.all(`SELECT ${sections[table]} FROM ${table} WHERE user_id = ? AND id > ? ORDER BY id LIMIT ?`, user, after, limit + 1);
    const items = rows.slice(0, limit);
    return { section: table, records: items, next_after_id: rows.length > limit ? items[items.length - 1].id : null };
  });
}

export function taskContext(user: number, id: unknown) {
  if (!safeInt(id, 1, Number.MAX_SAFE_INTEGER)) throw new Error('Invalid task id');
  return withTodoDb(db => {
    const task = db.get(`SELECT ${sections.tasks} FROM tasks WHERE id = ? AND user_id = ?`, id, user);
    if (!task) throw new Error('Task not found');
    const rows = db.all(`WITH RECURSIVE tree(id) AS (
      SELECT id FROM tasks WHERE id = ? AND user_id = ?
      UNION SELECT t.id FROM tasks t JOIN tree ON t.parent_id = tree.id WHERE t.user_id = ?
    ) SELECT ${sections.tasks} FROM tasks WHERE user_id = ? AND id IN (SELECT id FROM tree) ORDER BY id LIMIT 151`,
      id, user, user, user);
    const ancestors: Row[] = [];
    let parent = task.parent_id;
    const seen = new Set([id]);
    while (parent && !seen.has(parent) && ancestors.length < 100) {
      seen.add(parent);
      const row = db.get(`SELECT ${sections.tasks} FROM tasks WHERE id = ? AND user_id = ?`, parent, user);
      if (!row) break;
      ancestors.unshift(row); parent = row.parent_id;
    }
    const items = rows.slice(0, 150);
    const notes = db.all(`SELECT ${sections.task_notes} FROM task_notes WHERE user_id = ? AND task_id IN (${items.map(() => '?').join(',')}) ORDER BY id LIMIT 201`, user, ...items.map(t => t.id));
    return { task, ancestors, tasks: items, notes: notes.slice(0, 200), tasks_truncated: rows.length > 150, notes_truncated: notes.length > 200, attachment_contents_included: false };
  });
}

export function overview(user: number, timezone: unknown) {
  if (typeof timezone !== 'string' || timezone.length > 64) throw new Error('Provide an IANA time zone, such as Asia/Kolkata');
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  const get = (name: string) => parts.find(p => p.type === name)?.value;
  const date = `${get('year')}-${get('month')}-${get('day')}`;
  return { timezone, ...workspaceContext(user, date, Number(get('hour'))), schedules: schedulesContext(user),
    note: 'Workspace summary is bounded; use list_workspace_records for every row, including history and descriptions. Dailies reset at 8am local time. Weekdays use 0=Sunday.' };
}
