'use client';

/**
 * Todo API service — mirrors the backend /todo/* endpoints.
 * Follows the same pattern as questionsService.ts.
 */

import { aiRequestFields, aiQueryString } from './settingsService';
import { apiFetch, parseApiError } from '../http/apiClient';
import { isLoggedIn } from '../auth/tokenStore';
import { localTodoAdapter } from './local/localTodoAdapter';
import { reportFailure } from './mutationFeedback';

export { parseApiError };

// ── Types ────────────────────────────────────────────────────────────────────

export interface Task {
  id: number;
  parent_id: number | null;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  time_estimate: string | null;
  due_date: string | null;
  generation_type: GenerationType;
  depth_level: number;
  context: string | null;
  attachments: string[];
  created_at: string;
  updated_at: string;
  children: Task[];
  intention: string | null;
  definition_of_done: string | null;
  is_recurring: boolean;
  recurrence_interval: string | null;
  recurrence_custom_days: string | null;
  recurrence_template_id: number | null;
  last_activity_at: string | null;
  pareto_score?: number | null;
  is_top_20?: boolean;
  pareto_reason?: string | null;
  pareto_locked?: boolean;
  eisenhower_quadrant?: string | null;
  /** When to remind (UTC ISO 8601, e.g. 2026-11-15T11:30:00.000Z); null = no reminder. */
  remind_at?: string | null;
  /** Pinned to the top of Today (sorted there by priority). */
  pinned?: boolean;
  /**
   * Set only on the copy of a task that a search or filter has pruned: `children` then holds just the matches, so these
   * carry the real number of subtasks and how many are done. Progress is a fact about the task, not about the view.
   */
  child_total?: number;
  child_done?: number;
}

export interface TodoStats {
  completed_today: number;
  streak: number;
  last_7_days: number[];
  last_7_dates: string[];
}

export type TaskStatus = 'backlog' | 'in_progress' | 'delayed' | 'done' | 'not_done';
export type TaskPriority = 'p1' | 'p2' | 'p3' | 'p4';
export type GenerationType = 'manual' | 'dive_deeper' | 'chunk';
export type ViewMode = 'tree' | 'list' | 'focus';

export interface TaskCreatePayload {
  title: string;
  parent_id?: number | null;
  status?: TaskStatus;
  priority?: TaskPriority;
  time_estimate?: string | null;
  due_date?: string | null;
  context?: string | null;
  attachments?: string[];
  intention?: string | null;
  definition_of_done?: string | null;
  is_recurring?: number;
  recurrence_interval?: string | null;
  recurrence_custom_days?: string | null;
  eisenhower_quadrant?: string | null;
  remind_at?: string | null;
}

export interface TaskUpdatePayload {
  title?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  time_estimate?: string | null;
  due_date?: string | null;
  context?: string | null;
  attachments?: string[];
  intention?: string | null;
  definition_of_done?: string | null;
  is_recurring?: number;
  recurrence_interval?: string | null;
  recurrence_custom_days?: string | null;
  eisenhower_quadrant?: string | null;
  is_top_20?: boolean;
  pareto_score?: number | null;
  pareto_reason?: string | null;
  remind_at?: string | null;
  /** Pinned tasks sit at the top of Today, highest priority first. */
  pinned?: boolean;
}

/** One task the AI read out of a spoken note. `remind_at` is LOCAL time ("YYYY-MM-DDTHH:MM"). */
export interface VoiceCaptureTask {
  title: string;
  priority: TaskPriority;
  due_date: string | null;
  remind_at: string | null;
  time_estimate: string | null;
  context: string | null;
}

// ── Status & Priority config ─────────────────────────────────────────────────

export const STATUS_CONFIG: Record<TaskStatus, { label: string; color: string; bgClass: string }> = {
  backlog:      { label: 'Backlog',     color: '#9ca3af', bgClass: 'bg-gray-400/15 text-gray-500 dark:text-gray-400' },
  in_progress:  { label: 'In progress', color: '#3b82f6', bgClass: 'bg-blue-500/15 text-blue-600 dark:text-blue-400' },
  delayed:      { label: 'Delayed',     color: '#f59e0b', bgClass: 'bg-amber-500/15 text-amber-600 dark:text-amber-400' },
  done:         { label: 'Done',        color: '#22c55e', bgClass: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' },
  not_done:     { label: 'Not done',    color: '#ef4444', bgClass: 'bg-red-500/15 text-red-600 dark:text-red-400' },
};

export const PRIORITY_CONFIG: Record<TaskPriority, { label: string; color: string; dotClass: string }> = {
  p1: { label: 'P1 Critical', color: '#ef4444', dotClass: 'bg-red-500' },
  p2: { label: 'P2 High',     color: '#f59e0b', dotClass: 'bg-amber-500' },
  p3: { label: 'P3 Medium',   color: '#eab308', dotClass: 'bg-yellow-500' },
  p4: { label: 'P4 Low',      color: '#9ca3af', dotClass: 'bg-gray-400' },
};

/**
 * Task-tree depth. Level 1 is a root task (no parent); each parent → child link adds one; anything from level 5 down
 * shares the last entry ("L5+"). The tones are CSS tokens (--color-depth-1 … -5 in styles/tailwind.css, one neutral ramp
 * that fades with depth: depth is an order, not a category) so the rails, branch lines and the depth legend draw
 * exactly the same tones, in light and dark.
 */
export const DEPTH_COLORS = [
  'var(--color-depth-1)',
  'var(--color-depth-2)',
  'var(--color-depth-3)',
  'var(--color-depth-4)',
  'var(--color-depth-5)',
];
/** What each level is called in tooltips and for screen readers: the tone is never the only cue. */
export const DEPTH_NAMES = ['Parent', 'Breakdown', 'Subtask', 'Nested subtask', 'Deep task'];

function depthIndex(depth: number): number {
  return Math.min(Math.max(Math.floor(depth) || 1, 1) - 1, DEPTH_COLORS.length - 1);
}

export function getDepthColor(depth: number): string {
  return DEPTH_COLORS[depthIndex(depth)];
}

export function getDepthName(depth: number): string {
  return DEPTH_NAMES[depthIndex(depth)];
}

/**
 * Level of every task in a nested tree, keyed by id: roots are 1, each child is its parent + 1. Read from the real
 * parent → child structure (the same value as the backend's `depth_level`), so it stays right when a view shows a
 * filtered or flattened subset of the tree.
 */
export function buildDepthMap(tasks: Task[]): Map<number, number> {
  const depths = new Map<number, number>();
  const walk = (nodes: Task[], depth: number) => {
    for (const node of nodes) {
      depths.set(node.id, depth);
      if (node.children?.length) walk(node.children, depth + 1);
    }
  };
  walk(tasks, 1);
  return depths;
}

// ── Due date helpers ─────────────────────────────────────────────────────────

export function getRelativeDueDate(dueDateStr: string | null): { text: string; isOverdue: boolean; isDueToday: boolean } | null {
  if (!dueDateStr) return null;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  // A stored due date is a calendar day ("2026-10-16"), not a moment. `new Date("2026-10-16")` reads it as midnight UTC, which
  // is the evening of the 15th west of UTC: every label was a day early there ("due today" read "1d overdue").
  const day = /^(\d{4})-(\d{2})-(\d{2})/.exec(dueDateStr);
  const due = day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])) : new Date(dueDateStr);
  due.setHours(0, 0, 0, 0);
  const diffMs = due.getTime() - now.getTime();
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays < 0) return { text: `${Math.abs(diffDays)}d overdue`, isOverdue: true, isDueToday: false };
  if (diffDays === 0) return { text: 'Due today', isOverdue: false, isDueToday: true };
  if (diffDays === 1) return { text: 'Due tomorrow', isOverdue: false, isDueToday: false };
  if (diffDays <= 7) return { text: `Due in ${diffDays}d`, isOverdue: false, isDueToday: false };
  return { text: due.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), isOverdue: false, isDueToday: false };
}

// ── Tree helpers ─────────────────────────────────────────────────────────────

export function flattenTree(tasks: Task[]): Task[] {
  const result: Task[] = [];
  function walk(nodes: Task[]) {
    for (const node of nodes) {
      result.push(node);
      if (node.children?.length) walk(node.children);
    }
  }
  walk(tasks);
  return result;
}

export function computeProgress(task: Task): number {
  // A pruned copy (search / filters) carries the real totals; its `children` is only the visible matches.
  if (task.child_total) return Math.round(((task.child_done ?? 0) / task.child_total) * 100);
  if (!task.children?.length) return task.status === 'done' ? 100 : 0;
  const done = task.children.filter(c => c.status === 'done').length;
  return Math.round((done / task.children.length) * 100);
}

export function parseTimeEstimateMinutes(est: string | null): number | null {
  if (!est) return null;
  const lower = est.toLowerCase().trim();
  const hMatch = lower.match(/(\d+)\s*h/);
  const mMatch = lower.match(/(\d+)\s*m/);
  let total = 0;
  if (hMatch) total += parseInt(hMatch[1]) * 60;
  if (mMatch) total += parseInt(mMatch[1]);
  if (total === 0 && /^\d+$/.test(lower)) total = parseInt(lower);
  return total > 0 ? total : null;
}

// ── Error helpers ────────────────────────────────────────────────────────────

/**
 * Turn a failed /todo/* response into a message the user can act on. A 404 that
 * isn't FastAPI's JSON means the route doesn't exist on this server at all — what
 * the nextjs-api deployment returns, since ai_todo has no fe-apis equivalent.
 */
export async function todoApiError(res: Response): Promise<string> {
  const contentType = res.headers.get('content-type') || '';
  if (res.status === 404 && !contentType.includes('application/json')) {
    return "This server doesn't include the To-Do backend (HTTP 404), so tasks can't be loaded or saved for your account here.";
  }
  return parseApiError(res);
}

/**
 * A JSON 404 on a DELETE means the row is already gone (a double-click, another tab) — which is the
 * outcome the user asked for, so it isn't an error. A non-JSON 404 is the nextjs-api "this server has
 * no To-Do backend" case and stays one (see todoApiError).
 */
export function isAlreadyGone(res: Response): boolean {
  return res.status === 404 && (res.headers.get('content-type') || '').includes('application/json');
}

/** apiFetch, but a network failure becomes a readable Error instead of "Failed to fetch". */
export async function todoFetch(path: string, options: RequestInit = {}): Promise<Response> {
  try {
    return await apiFetch(path, options);
  } catch {
    throw new Error("Couldn't reach the server. Check your connection and try again.");
  }
}

/** Server messages don't always end in punctuation; this lets UI copy follow them cleanly. */
export function withPeriod(message: string): string {
  return /[.!?]$/.test(message.trim()) ? message.trim() : `${message.trim()}.`;
}

// ── API Service ──────────────────────────────────────────────────────────────

/**
 * Tells the rest of the app (the reminder scheduler, the Today view) that tasks changed in this tab, so a new or moved
 * reminder is scheduled at once instead of on the next poll. Other tabs pick changes up when they come back to the front.
 */
export const TASKS_CHANGED_EVENT = 'todo:tasks-changed';
function emitTasksChanged() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(TASKS_CHANGED_EVENT));
}

export const todoService = {
  /** Like fetchTaskTree, but throws an actionable Error instead of returning []. */
  async fetchTaskTreeStrict(): Promise<Task[]> {
    if (!isLoggedIn()) return localTodoAdapter.fetchTaskTree();
    const res = await todoFetch('/todo/tasks/tree');
    if (!res.ok) throw new Error(await todoApiError(res));
    return await res.json();
  },

  async fetchTaskTree(): Promise<Task[]> {
    try {
      return await this.fetchTaskTreeStrict();
    } catch (error) {
      console.error('Failed to fetch task tree:', error);
      return [];
    }
  },

  async fetchTask(id: number): Promise<Task | null> {
    if (!isLoggedIn()) return localTodoAdapter.fetchTask(id);
    try {
      const res = await apiFetch(`/todo/tasks/${id}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (error) {
      console.error(`Failed to fetch task ${id}:`, error);
      return null;
    }
  },

  async fetchTasks(): Promise<Task[]> {
    try {
      return await this.fetchTasksStrict();
    } catch (error) {
      console.error('Failed to fetch tasks:', error);
      return [];
    }
  },

  async fetchTasksStrict(): Promise<Task[]> {
    const tree = await this.fetchTaskTreeStrict();
    const flat: Task[] = [];
    const walk = (nodes: Task[]) => {
      for (const n of nodes) {
        flat.push(n);
        if (n.children && n.children.length > 0) walk(n.children);
      }
    };
    walk(tree);
    return flat;
  },

  /** Like createTask, but throws an actionable Error instead of returning null. */
  async createTaskStrict(data: TaskCreatePayload): Promise<Task> {
    if (!isLoggedIn()) {
      const task = await localTodoAdapter.createTask(data);
      if (!task) throw new Error("Couldn't save the task in this browser's storage.");
      emitTasksChanged();
      return task;
    }
    const res = await todoFetch('/todo/tasks', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error(await todoApiError(res));
    const task = await res.json();
    task.children = [];
    emitTasksChanged();
    return task;
  },

  async createTask(data: TaskCreatePayload): Promise<Task | null> {
    try {
      return await this.createTaskStrict(data);
    } catch (error) {
      console.error('Failed to create task:', error);
      reportFailure('add the task', error);
      return null;
    }
  },

  async updateTask(taskId: number, data: TaskUpdatePayload): Promise<Task | null> {
    if (!isLoggedIn()) {
      const local = await localTodoAdapter.updateTask(taskId, data);
      if (local) emitTasksChanged();
      return local;
    }
    try {
      const res = await todoFetch(`/todo/tasks/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error(await todoApiError(res));
      const updated = await res.json();
      emitTasksChanged();
      return updated;
    } catch (error) {
      console.error(`Failed to update task ${taskId}:`, error);
      reportFailure('save that change', error);
      return null;
    }
  },

  async deleteTask(taskId: number): Promise<boolean> {
    if (!isLoggedIn()) {
      const removed = await localTodoAdapter.deleteTask(taskId);
      if (removed) emitTasksChanged();
      return removed;
    }
    try {
      const res = await todoFetch(`/todo/tasks/${taskId}`, { method: 'DELETE' });
      if (!res.ok && !isAlreadyGone(res)) throw new Error(await todoApiError(res));
      emitTasksChanged();
      return true;
    } catch (error) {
      console.error(`Failed to delete task ${taskId}:`, error);
      reportFailure('delete the task', error);
      return false;
    }
  },

  async diveDeeper(taskId: number, model: 'ollama' | 'gemini' = 'gemini'): Promise<Task[]> {
    const res = await apiFetch(`/todo/tasks/${taskId}/dive-deeper`, {
      method: 'POST',
      body: JSON.stringify(aiRequestFields(model)),
    });
    if (!res.ok) throw new Error(await parseApiError(res));
    const data = await res.json();
    return (data.subtasks || []).map((s: Task) => ({ ...s, children: [] }));
  },

  async chunkIt(taskId: number, model: 'ollama' | 'gemini' = 'gemini'): Promise<Task[]> {
    const res = await apiFetch(`/todo/tasks/${taskId}/chunk`, {
      method: 'POST',
      body: JSON.stringify(aiRequestFields(model)),
    });
    if (!res.ok) throw new Error(await parseApiError(res));
    const data = await res.json();
    return (data.subtasks || []).map((s: Task) => ({ ...s, children: [] }));
  },

  async aiWeeklyPlan(model: 'ollama' | 'gemini'): Promise<any> {
    const res = await apiFetch('/todo/tasks/ai-weekly-plan', {
      method: 'POST',
      body: JSON.stringify(aiRequestFields(model)),
    });
    if (!res.ok) throw new Error(await parseApiError(res));
    return await res.json();
  },

  async moveToQuick(taskId: number): Promise<any> {
    if (!isLoggedIn()) return localTodoAdapter.moveToQuick(taskId);
    try {
      const res = await todoFetch(`/todo/tasks/${taskId}/move-to-quick`, { method: 'POST' });
      if (!res.ok) throw new Error(await todoApiError(res));
      return await res.json();
    } catch (error) {
      console.error(`Failed to move task ${taskId} to quick`, error);
      reportFailure('move the task', error);
      return null;
    }
  },

  async moveToPlan(taskId: number, projectId?: number | null): Promise<any> {
    if (!isLoggedIn()) return localTodoAdapter.moveToPlan(taskId, projectId);
    try {
      const res = await todoFetch(`/todo/tasks/${taskId}/move-to-plan`, {
        method: 'POST',
        body: JSON.stringify({ project_id: projectId ?? null }),
      });
      if (!res.ok) throw new Error(await todoApiError(res));
      return await res.json();
    } catch (error) {
      console.error(`Failed to move task ${taskId} to plan`, error);
      reportFailure('move the task', error);
      return null;
    }
  },

  async regenerate(taskId: number, model: 'ollama' | 'gemini' = 'gemini'): Promise<Task[]> {
    const res = await apiFetch(`/todo/tasks/${taskId}/regenerate`, {
      method: 'POST',
      body: JSON.stringify(aiRequestFields(model)),
    });
    if (!res.ok) throw new Error(await parseApiError(res));
    const data = await res.json();
    return (data.subtasks || []).map((s: Task) => ({ ...s, children: [] }));
  },

  async uploadContext(file: File, model: 'ollama' | 'gemini' = 'gemini'): Promise<{ filename: string; extracted_text: string } | null> {
    try {
      const formData = new FormData();
      formData.append('file', file);
      const { model: visionModel, ...rest } = aiRequestFields(model);
      formData.append('vision_model', visionModel);
      Object.entries(rest).forEach(([key, value]) => formData.append(key, value));
      const res = await todoFetch('/todo/tasks/upload-context', {
        method: 'POST',
        body: formData,
      });
      if (!res.ok) throw new Error(await todoApiError(res));
      return await res.json();
    } catch (error) {
      console.error('Failed to upload context:', error);
      reportFailure('read that file', error);
      return null;
    }
  },

  async askCopilot(question: string, model: 'ollama' | 'gemini' = 'gemini'): Promise<string> {
    try {
      const res = await apiFetch('/todo/copilot/ask', {
        method: 'POST',
        body: JSON.stringify({ question, ...aiRequestFields(model) }),
      });
      if (!res.ok) throw new Error(await parseApiError(res));
      const data = await res.json();
      return data.answer || '';
    } catch (error) {
      console.error('Failed to ask copilot:', error);
      return `Couldn’t answer that: ${error instanceof Error ? error.message : 'the backend did not respond. Check that it is running.'}`;
    }
  },

  // ── Notes Operations ───────────────────────────────────────────────────────
  
  async fetchNotes(taskId: number): Promise<Note[]> {
    if (!isLoggedIn()) return localTodoAdapter.fetchNotes(taskId);
    try {
      const res = await apiFetch(`/todo/tasks/${taskId}/notes`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (error) {
      console.error(`Failed to fetch notes for task ${taskId}:`, error);
      return [];
    }
  },

  async createNote(taskId: number, content: string): Promise<Note | null> {
    if (!isLoggedIn()) return localTodoAdapter.createNote(taskId, content);
    try {
      const res = await todoFetch(`/todo/tasks/${taskId}/notes`, {
        method: 'POST',
        body: JSON.stringify({ content }),
      });
      if (!res.ok) throw new Error(await todoApiError(res));
      return await res.json();
    } catch (error) {
      console.error(`Failed to create note for task ${taskId}:`, error);
      reportFailure('add the note', error);
      return null;
    }
  },

  async explainTask(taskId: number, model: 'ollama' | 'gemini' = 'gemini'): Promise<Note | null> {
    const res = await apiFetch(`/todo/tasks/${taskId}/notes/explain`, {
      method: 'POST',
      body: JSON.stringify(aiRequestFields(model)),
    });
    if (!res.ok) throw new Error(await parseApiError(res));
    return await res.json();
  },

  async expandNote(taskId: number, noteId: number, model: 'ollama' | 'gemini' = 'gemini'): Promise<Note | null> {
    const res = await apiFetch(`/todo/tasks/${taskId}/notes/${noteId}/expand`, {
      method: 'POST',
      body: JSON.stringify(aiRequestFields(model)),
    });
    if (!res.ok) throw new Error(await parseApiError(res));
    return await res.json();
  },

  async summarizeNotes(taskId: number, model: 'ollama' | 'gemini' = 'gemini'): Promise<string> {
    const res = await apiFetch(`/todo/tasks/${taskId}/notes/summarize`, {
      method: 'POST',
      body: JSON.stringify(aiRequestFields(model)),
    });
    if (!res.ok) throw new Error(await parseApiError(res));
    const data = await res.json();
    return data.summary || '';
  },

  async suggestIntention(taskId: number, model: 'ollama' | 'gemini' = 'gemini'): Promise<{ intention: string; definition_of_done: string } | null> {
    const res = await apiFetch(`/todo/tasks/${taskId}/suggest-intention`, {
      method: 'POST',
      body: JSON.stringify(aiRequestFields(model)),
    });
    if (!res.ok) throw new Error(await parseApiError(res));
    return await res.json();
  },

  async suggestIntentionGeneral(title: string, context?: string | null, model: 'ollama' | 'gemini' = 'gemini'): Promise<{ intention: string; definition_of_done: string } | null> {
    const res = await apiFetch('/todo/tasks/suggest-intention', {
      method: 'POST',
      body: JSON.stringify({ title, context, ...aiRequestFields(model) }),
    });
    if (!res.ok) throw new Error(await parseApiError(res));
    return await res.json();
  },

  async getDailyPlan(): Promise<{ status: 'none' | 'active'; plan: any | null }> {
    if (!isLoggedIn()) return localTodoAdapter.getDailyPlan();
    try {
      const res = await apiFetch('/todo/daily/plan');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (error) {
      console.error('Failed to fetch daily plan:', error);
      return { status: 'none', plan: null };
    }
  },

  async kickstartDaily(availableHours: number, model: 'ollama' | 'gemini' = 'gemini'): Promise<{ suggestions: any[]; alternatives: any[] }> {
    const res = await apiFetch('/todo/daily/kickstart', {
      method: 'POST',
      body: JSON.stringify({ available_hours: availableHours, ...aiRequestFields(model) }),
    });
    if (!res.ok) throw new Error(await parseApiError(res));
    return await res.json();
  },

  async saveDailyPlan(availableHours: number, taskIds: number[], reasoning: Record<number, string>): Promise<any> {
    if (!isLoggedIn()) return localTodoAdapter.saveDailyPlan(availableHours, taskIds, reasoning);
    try {
      const res = await apiFetch('/todo/daily/plan', {
        method: 'POST',
        body: JSON.stringify({ available_hours: availableHours, task_ids: taskIds, reasoning }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (error) {
      console.error('Failed to save daily plan:', error);
      return null;
    }
  },

  async endDaily(completedTaskIds: number[], incompleteReschedule: Record<number, 'tomorrow' | 'next_week' | 'remove'>, model: 'ollama' | 'gemini' = 'gemini'): Promise<any> {
    if (!isLoggedIn()) return localTodoAdapter.endDaily(completedTaskIds, incompleteReschedule);
    const res = await apiFetch('/todo/daily/end', {
      method: 'POST',
      body: JSON.stringify({ completed_task_ids: completedTaskIds, incomplete_reschedule: incompleteReschedule, ...aiRequestFields(model) }),
    });
    if (!res.ok) throw new Error(await parseApiError(res));
    return await res.json();
  },

  async brainDump(text: string, model: 'ollama' | 'gemini' = 'gemini'): Promise<{ tasks: any[] }> {
    const res = await apiFetch('/todo/brain-dump', {
      method: 'POST',
      body: JSON.stringify({ text, ...aiRequestFields(model) }),
    });
    if (!res.ok) throw new Error(await parseApiError(res));
    return await res.json();
  },

  /** Like bulkSaveTasks, but throws an actionable Error instead of returning null. */
  async bulkSaveTasksStrict(tasks: any[]): Promise<any> {
    if (!isLoggedIn()) return localTodoAdapter.bulkSaveTasks(tasks);
    const res = await todoFetch('/todo/tasks/bulk', {
      method: 'POST',
      body: JSON.stringify({ tasks }),
    });
    if (!res.ok) throw new Error(await todoApiError(res));
    return await res.json();
  },

  async bulkSaveTasks(tasks: any[]): Promise<any> {
    try {
      return await this.bulkSaveTasksStrict(tasks);
    } catch (error) {
      console.error('Failed to bulk save tasks:', error);
      return null;
    }
  },

  async createInboxItem(content: string): Promise<any> {
    if (!isLoggedIn()) return localTodoAdapter.createInboxItem(content);
    try {
      const res = await apiFetch('/todo/inbox', {
        method: 'POST',
        body: JSON.stringify({ content }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (error) {
      console.error('Failed to create inbox item:', error);
      return null;
    }
  },

  async getInboxItems(): Promise<any[]> {
    if (!isLoggedIn()) return localTodoAdapter.getInboxItems();
    try {
      const res = await apiFetch('/todo/inbox');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (error) {
      console.error('Failed to get inbox items:', error);
      return [];
    }
  },

  async deleteInboxItem(id: number): Promise<any> {
    if (!isLoggedIn()) return localTodoAdapter.deleteInboxItem(id);
    try {
      const res = await todoFetch(`/todo/inbox/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(await todoApiError(res));
      return await res.json();
    } catch (error) {
      console.error(`Failed to delete inbox item ${id}:`, error);
      reportFailure('remove that item', error);
      return null;
    }
  },

  /** Returns null when stats can't be loaded — callers must not render zeros as if they were real. */
  async getStats(): Promise<TodoStats | null> {
    if (!isLoggedIn()) return localTodoAdapter.getStats();
    try {
      const res = await apiFetch('/todo/stats');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (error) {
      console.error('Failed to get stats:', error);
      return null;
    }
  },

  async parseTaskWithAI(rawText: string, model: string = 'gemini'): Promise<any> {
    const res = await apiFetch('/todo/ai/parse-task', {
      method: 'POST',
      body: JSON.stringify({ raw_text: rawText, ...aiRequestFields(model) }),
    });
    if (!res.ok) throw new Error(await parseApiError(res));
    return await res.json();
  },

  /**
   * AI assigns an Eisenhower quadrant (do_now / schedule / delegate / eliminate — the matrix's own ids) to every open task.
   * Only quadrants change. (`prioritizeAllWithAI` is the 80/20 sweep: it rewrites priorities and Pareto scores and stores
   * quadrants as q1_do…q4_eliminate, which the matrix can't place.)
   */
  async eisenhowerAuto(model: string = 'gemini'): Promise<{ assignments: { task_id: number; quadrant: string }[] }> {
    const res = await apiFetch('/todo/tasks/eisenhower-auto', {
      method: 'POST',
      body: JSON.stringify(aiRequestFields(model)),
    });
    if (!res.ok) throw new Error(await parseApiError(res));
    return await res.json();
  },

  /**
   * A spoken (or typed) note to tasks with due dates and reminder times. Login + an AI model required, like every
   * AI call; `now` is the person's local clock so "tomorrow at 5" resolves in their own timezone.
   */
  async voiceCapture(text: string, model: string = 'gemini'): Promise<VoiceCaptureTask[]> {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const now = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const res = await apiFetch('/todo/ai/voice-capture', {
      method: 'POST',
      body: JSON.stringify({ text, now, ...aiRequestFields(model) }),
    });
    if (!res.ok) throw new Error(await parseApiError(res));
    const data = await res.json();
    return Array.isArray(data?.tasks) ? data.tasks : [];
  },

  async prioritizeAllWithAI(model: string = 'gemini'): Promise<any> {
    const res = await apiFetch('/todo/ai/prioritize-all', {
      method: 'POST',
      body: JSON.stringify(aiRequestFields(model)),
    });
    if (!res.ok) throw new Error(await parseApiError(res));
    return await res.json();
  },

  async generateTaskDoD(taskId: number, model: string = 'gemini'): Promise<any> {
    const res = await apiFetch(`/todo/tasks/${taskId}/generate-dod`, {
      method: 'POST',
      body: JSON.stringify(aiRequestFields(model)),
    });
    if (!res.ok) throw new Error(await parseApiError(res));
    return await res.json();
  },

  async getSmartDailySchedule(availableHours: number = 6, energyLevel: string = 'medium', model: string = 'gemini'): Promise<any> {
    const res = await apiFetch('/todo/ai/smart-schedule', {
      method: 'POST',
      body: JSON.stringify({ available_hours: availableHours, energy_level: energyLevel, ...aiRequestFields(model) }),
    });
    if (!res.ok) throw new Error(await parseApiError(res));
    return await res.json();
  },
};

export function triggerConfetti(x: number, y: number) {
  // A burst of flying particles is exactly the motion the OS setting asks to avoid. The task still shows as done (filled
  // checkbox, struck-through title), so nothing is lost by skipping it.
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const colors = ['#f59e0b', '#10b981', '#3b82f6', '#ec4899', '#8b5cf6', '#ef4444'];
  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = `${x}px`;
  container.style.top = `${y}px`;
  container.style.pointerEvents = 'none';
  container.style.zIndex = '99999';
  document.body.appendChild(container);

  for (let i = 0; i < 30; i++) {
    const el = document.createElement('div');
    const color = colors[Math.floor(Math.random() * colors.length)];
    const size = Math.random() * 6 + 4;
    const angle = Math.random() * Math.PI * 2;
    const speed = Math.random() * 100 + 50;
    const dx = Math.cos(angle) * speed;
    const dy = Math.sin(angle) * speed - 50;

    el.style.position = 'absolute';
    el.style.width = `${size}px`;
    el.style.height = `${size}px`;
    el.style.backgroundColor = color;
    el.style.borderRadius = Math.random() > 0.5 ? '50%' : '0%';
    el.style.transform = `rotate(${Math.random() * 360}deg)`;
    container.appendChild(el);

    el.animate([
      { transform: 'translate3d(0, 0, 0) rotate(0deg)', opacity: 1 },
      { transform: `translate3d(${dx}px, ${dy + 150}px, 0) rotate(${Math.random() * 720}deg)`, opacity: 0 }
    ], {
      duration: Math.random() * 600 + 600,
      easing: 'cubic-bezier(0.1, 0.8, 0.3, 1)',
      fill: 'forwards'
    });
  }

  setTimeout(() => {
    document.body.removeChild(container);
  }, 1500);
}


export interface Note {
  id: number;
  task_id: number;
  content: string;
  note_type: 'manual' | 'ai_explanation' | 'ai_expansion' | 'ai_summary';
  created_at: string;
}
