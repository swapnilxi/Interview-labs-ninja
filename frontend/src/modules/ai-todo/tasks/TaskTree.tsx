'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import Icon from '@/components/ui/AppIcon';
import TaskNode from './TaskNode';
import FilterBar, { type TaskFilters, clearNarrowingFilters, countActiveFilters } from './FilterBar';
import AddTaskModal from './AddTaskModal';
import ProgressStrip from './ProgressStrip';
import Modal from '@/components/ui/Modal';
import { isTopLayer, popLayer, pushLayer } from '@/lib/ui/layers';
import {
  type Task,
  STATUS_CONFIG, PRIORITY_CONFIG,
  type TodoStats,
  type ViewMode,
  buildDepthMap,
  flattenTree,
  getRelativeDueDate,
  todoService,
  withPeriod,
} from '@/lib/services/todoService';
import { aiQueryString } from '@/lib/services/settingsService';
import { apiFetch, parseApiError } from '@/lib/http/apiClient';

interface TaskTreeProps {
  model: 'ollama' | 'gemini';
  /** Bumped by the parent after it adds or re-scores tasks; reloads in place so search & filters survive. */
  refreshSignal?: number;
  /** Tree / List / Focus, when the page's view switch drives it (SmartTodo). Without it the list keeps its own. */
  layout?: ViewMode;
  onLayoutChange?: (layout: ViewMode) => void;
}

const DEFAULT_FILTERS: TaskFilters = {
  status: 'all',
  priority: 'all',
  time: 'all',
  genType: 'all',
  search: '',
  view: 'tree',
  top20: false,
};

function Spinner({ className = '' }: { className?: string }) {
  return (
    <span
      className={`inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent ${className}`}
      aria-hidden="true"
    />
  );
}

export default function TaskTree({ model, refreshSignal = 0, layout, onLayoutChange }: TaskTreeProps) {
  const [tasks, applyTasksRead] = useState<Task[]>([]);
  // A refresh may finish after a newer refresh or after a confirmed local edit.
  const readVersion = useRef(0);
  const setTasks = useCallback((update: Parameters<typeof applyTasksRead>[0]) => {
    readVersion.current += 1;
    applyTasksRead(update);
  }, []);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [addModalTitle, setAddModalTitle] = useState('');
  const [showBrainDumpModal, setShowBrainDumpModal] = useState(false);
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [quickAddTitle, setQuickAddTitle] = useState('');
  const [quickAddLoading, setQuickAddLoading] = useState(false);
  const [quickAddError, setQuickAddError] = useState<string | null>(null);
  const quickAddSubmittingRef = useRef(false);
  const quickAddInputRef = useRef<HTMLInputElement>(null);
  const [filterState, setFilterState] = useState<TaskFilters>(DEFAULT_FILTERS);
  // The layout can come from the page's one view switch; search and the narrowing filters always live here.
  const filters = useMemo<TaskFilters>(() => (layout ? { ...filterState, view: layout } : filterState), [filterState, layout]);
  const setFilters = useCallback(
    (next: TaskFilters) => {
      if (onLayoutChange && next.view !== filters.view) onLayoutChange(next.view);
      setFilterState(next);
    },
    [filters.view, onLayoutChange]
  );
  // The latest full tree (not the search-pruned one the rows draw), for handlers that must not trust what a row saw.
  const tasksRef = useRef<Task[]>([]);
  const [undoInfo, setUndoInfo] = useState<{ parentId: number; previousChildren: Task[] } | null>(null);
  const undoTimerRef = useRef<NodeJS.Timeout | null>(null);
  const [resumeTask, setResumeTask] = useState<Task | null>(null);
  const [stats, setStats] = useState<TodoStats | null>(null);
  const [statsFailed, setStatsFailed] = useState(false);
  // The "Due today & overdue" list starts folded: those tasks already show their date in the list below.
  const [showDue, setShowDue] = useState(false);
  // The floating "+" is a stand-in for the header's "New Todo": it only shows once that button has scrolled out of view.
  const newTodoRef = useRef<HTMLButtonElement>(null);
  const [newTodoInView, setNewTodoInView] = useState(true);
  useEffect(() => {
    const el = newTodoRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setNewTodoInView(entry.isIntersecting));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const loadStats = useCallback(async () => {
    const data = await todoService.getStats();
    // On failure keep whatever real numbers we had (or none) — never show made-up zeros. Only when there is nothing
    // earlier to keep showing does the strip say that progress is unavailable.
    if (data) {
      setStats(data);
      setStatsFailed(false);
    } else {
      setStatsFailed(true);
    }
  }, []);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  const [activePlan, setActivePlan] = useState<any | null>(null);
  const [showStartDayModal, setShowStartDayModal] = useState(false);
  const [showEndDayModal, setShowEndDayModal] = useState(false);

  const loadDailyPlan = useCallback(async () => {
    const res = await todoService.getDailyPlan();
    if (res && res.status === 'active') {
      setActivePlan(res.plan);
    } else {
      setActivePlan(null);
    }
  }, []);

  useEffect(() => {
    loadDailyPlan();
  }, [loadDailyPlan]);

  // ── Load tasks ──────────────────────────────────────────────────────────

  const loadTasks = useCallback(async ({ silent = false }: { silent?: boolean } = {}) => {
    const version = ++readVersion.current;
    if (!silent) setLoading(true);
    try {
      const list = await todoService.fetchTaskTreeStrict();
      if (version !== readVersion.current) return;
      applyTasksRead(list);
      setLoadError(null);
    } catch (err) {
      if (version === readVersion.current) setLoadError(err instanceof Error ? err.message : "Couldn't load your tasks.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadTasks(); }, [loadTasks]);

  // Parent-triggered refresh (AI Fast Capture, 80/20 analysis). The mount load is handled above.
  const lastRefreshSignalRef = useRef(refreshSignal);
  useEffect(() => {
    if (refreshSignal === lastRefreshSignalRef.current) return;
    lastRefreshSignalRef.current = refreshSignal;
    loadTasks({ silent: true });
    loadStats();
  }, [refreshSignal, loadTasks, loadStats]);

  tasksRef.current = tasks;

  // ── Task tree mutation helpers ──────────────────────────────────────────

  const updateTaskInTree = useCallback((taskId: number, updates: Partial<Task>) => {
    if ('status' in updates) {
      loadStats();
      setTimeout(() => {
        loadDailyPlan();
      }, 300);
    }
    setTasks(prev => {
      function walk(nodes: Task[]): Task[] {
        return nodes.map(n => {
          if (n.id === taskId) return { ...n, ...updates };
          if (n.children?.length) return { ...n, children: walk(n.children) };
          return n;
        });
      }
      return walk(prev);
    });
  }, [loadStats, loadDailyPlan]);

  const deleteTaskFromTree = useCallback((taskId: number) => {
    setTasks(prev => {
      function walk(nodes: Task[]): Task[] {
        return nodes
          .filter(n => n.id !== taskId)
          .map(n => n.children?.length ? { ...n, children: walk(n.children) } : n);
      }
      return walk(prev);
    });
  }, []);

  const addChildrenToTask = useCallback((parentId: number, newChildren: Task[]) => {
    setTasks(prev => {
      function walk(nodes: Task[]): Task[] {
        return nodes.map(n => {
          if (n.id === parentId) {
            // Never the same task twice, whatever calls this (a repeated callback, a refresh landing in between).
            const have = new Set((n.children || []).map(c => c.id));
            return { ...n, children: [...(n.children || []), ...newChildren.filter(c => !have.has(c.id))] };
          }
          if (n.children?.length) return { ...n, children: walk(n.children) };
          return n;
        });
      }
      return walk(prev);
    });
  }, []);

  /** A subtask added by hand (details dialog): append just that one — unlike AI generation, never replace siblings. */
  const handleChildAdded = useCallback((parentId: number, child: Task) => {
    addChildrenToTask(parentId, [child]);
  }, [addChildrenToTask]);

  const replaceChildrenOfTask = useCallback((parentId: number, newChildren: Task[]) => {
    setTasks(prev => {
      function walk(nodes: Task[]): Task[] {
        return nodes.map(n => {
          if (n.id === parentId) return { ...n, children: newChildren };
          if (n.children?.length) return { ...n, children: walk(n.children) };
          return n;
        });
      }
      return walk(prev);
    });
  }, []);

  // ── Undo handler (feedback #1) ──────────────────────────────────────────

  const handleUndoAvailable = useCallback((parentId: number, _previousChildrenInView: Task[]) => {
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    // What the parent had before is read from the full tree, not from the row: a search or filter shows a row only the
    // children that match, and undoing to that shorter list would delete the others from the database.
    const previousChildren = flattenTree(tasksRef.current).find(t => t.id === parentId)?.children ?? [];
    setUndoInfo({ parentId, previousChildren });
    undoTimerRef.current = setTimeout(() => setUndoInfo(null), 10000);
  }, []);

  const handleUndo = useCallback(async () => {
    if (!undoInfo) return;
    // Delete newly generated children from backend
    const currentTask = flattenTree(tasks).find(t => t.id === undoInfo.parentId);
    if (currentTask?.children) {
      for (const child of currentTask.children) {
        if (!undoInfo.previousChildren.find(pc => pc.id === child.id)) {
          await todoService.deleteTask(child.id);
        }
      }
    }
    replaceChildrenOfTask(undoInfo.parentId, undoInfo.previousChildren);
    setUndoInfo(null);
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
  }, [undoInfo, tasks, replaceChildrenOfTask]);

  // ── Event handlers from TaskNode ────────────────────────────────────────

  // Regenerate deletes the old children first, so only it replaces. Dive Deeper, Chunk It and "Definition of Done" add
  // new children next to the existing ones and return just the new rows: guessing "regenerate" from "none of these ids
  // are on screen" used to wipe the visible siblings (they stayed in the database and only came back after a reload).
  const handleChildrenGenerated = useCallback((parentId: number, children: Task[], _genType: string, mode: 'append' | 'replace' = 'append') => {
    if (mode === 'replace') replaceChildrenOfTask(parentId, children);
    else addChildrenToTask(parentId, children);
  }, [addChildrenToTask, replaceChildrenOfTask]);

  // ── Task creation ───────────────────────────────────────────────────────

  const openQuickAdd = useCallback(() => {
    setShowQuickAdd(true);
    setTimeout(() => quickAddInputRef.current?.focus(), 60);
  }, []);

  const closeQuickAdd = useCallback(() => {
    setShowQuickAdd(false);
    setQuickAddTitle('');
    setQuickAddError(null);
  }, []);

  const openAddModal = useCallback((title = '') => {
    setAddModalTitle(title);
    setShowAddModal(true);
  }, []);

  const handleTaskCreated = useCallback((task: Task) => {
    setTasks(prev => prev.some((row) => row.id === task.id) ? prev : [...prev, { ...task, children: [] }]);
    setShowAddModal(false);
    // Came from the quick-add row's "More details" — that draft is now saved.
    if (addModalTitle) setQuickAddTitle('');
    setAddModalTitle('');
    loadStats();
  }, [addModalTitle, loadStats]);

  const handleQuickAdd = useCallback(async () => {
    const title = quickAddTitle.trim();
    // The ref (not just quickAddLoading) blocks a second Enter landing before the re-render.
    if (!title || quickAddSubmittingRef.current) return;
    quickAddSubmittingRef.current = true;
    setQuickAddLoading(true);
    setQuickAddError(null);
    try {
      const task = await todoService.createTaskStrict({ title, parent_id: null });
      setTasks(prev => prev.some((row) => row.id === task.id) ? prev : [...prev, { ...task, children: [] }]);
      setQuickAddTitle('');
      loadStats();
    } catch (err) {
      // Keep the typed title so the user can retry without retyping.
      setQuickAddError(err instanceof Error ? err.message : "Couldn't add the task.");
    } finally {
      quickAddSubmittingRef.current = false;
      setQuickAddLoading(false);
    }
  }, [quickAddTitle, loadStats]);

  // ── Filtering ───────────────────────────────────────────────────────────

  // Does this task itself satisfy the search text and every narrowing filter? (Ancestors of a match are kept for
  // context by the tree walk below but are not "results": the result count uses this directly.)
  const taskMatches = useCallback((task: Task): boolean => {
    const { status, priority, time, genType, search, top20 } = filters;
    if (status !== 'all' && task.status !== status) return false;
    if (priority !== 'all' && task.priority !== priority) return false;
    if (genType !== 'all' && task.generation_type !== genType) return false;
    if (top20 && !task.is_top_20) return false;
    if (search && !task.title.toLowerCase().includes(search.toLowerCase()) &&
        !(task.context || '').toLowerCase().includes(search.toLowerCase())) return false;
    if (time !== 'all') {
      const est = task.time_estimate?.toLowerCase() || '';
      const mins = parseTimeMinutes(est);
      if (time === 'quick' && (mins === null || mins > 30)) return false;
      if (time === 'medium' && (mins === null || mins <= 30 || mins > 120)) return false;
      if (time === 'deep' && (mins === null || mins <= 120)) return false;
    }
    return true;
  }, [filters]);

  const filterTasks = useCallback((nodes: Task[]): Task[] => {
    const { status, priority, time, genType, search, top20 } = filters;
    const matches = taskMatches;

    function walkFilter(nodes: Task[]): Task[] {
      return nodes
        .map(n => {
          const filteredChildren = n.children?.length ? walkFilter(n.children) : [];
          const selfMatches = matches(n);
          const childrenMatch = filteredChildren.length > 0;

          if (selfMatches || childrenMatch) {
            // The copy only holds the matching children, so it also carries the real totals for its progress figure.
            const real = n.children ?? [];
            return { ...n, children: filteredChildren, child_total: real.length, child_done: real.filter(c => c.status === 'done').length };
          }
          return null;
        })
        .filter(Boolean) as Task[];
    }

    // Focus is a flat list of what is in progress or overdue. Search and the filters narrow it too: they used to be
    // ignored here, so a typed query (or a status chip) sat in the toolbar doing nothing.
    if (filters.view === 'focus') {
      const flat = flattenTree(nodes);
      return flat.filter(t =>
        (t.status === 'in_progress' || (getRelativeDueDate(t.due_date)?.isOverdue)) &&
        matches(t)
      );
    }

    const hasAnyFilter = status !== 'all' || priority !== 'all' || time !== 'all' || genType !== 'all' || search || top20;
    if (!hasAnyFilter) return nodes;

    return walkFilter(nodes);
  }, [filters, taskMatches]);

  function parseTimeMinutes(est: string): number | null {
    const hMatch = est.match(/(\d+)\s*h/);
    const mMatch = est.match(/(\d+)\s*m/);
    let total = 0;
    if (hMatch) total += parseInt(hMatch[1]) * 60;
    if (mMatch) total += parseInt(mMatch[1]);
    return total > 0 ? total : null;
  }

  const filteredTasks = filterTasks(tasks);
  const allTasks = flattenTree(tasks);
  // Level of each task (root = 1), from the full tree: the flat List / Focus layouts and filtered views show subsets, so
  // a row's level can't be read from where it happens to be drawn.
  const depthById = useMemo(() => buildDepthMap(tasks), [tasks]);
  // Title of each task's parent, from the real tree: the flat List / Focus layouts show it so a row keeps its context.
  const parentTitleById = useMemo(() => {
    const parents = new Map<number, string>();
    const walk = (nodes: Task[], parentTitle?: string) => {
      for (const node of nodes) {
        if (parentTitle) parents.set(node.id, parentTitle);
        if (node.children?.length) walk(node.children, node.title);
      }
    };
    walk(tasks);
    return parents;
  }, [tasks]);
  const openCount = allTasks.filter(t => t.status !== 'done').length;
  const hasNarrowingFilter = countActiveFilters(filters) > 0;
  // What the header counts: the tasks that really are results (a match, not the ancestors kept around it for context).
  const resultsNarrowed = hasNarrowingFilter || Boolean(filters.search);
  // The flat List layout has nothing nested, so the ancestors the tree keeps around a match for context would only show up
  // as rows that match nothing (a "Done" filter listing In Progress parents). A flat row already names its parent.
  const listTasks = flattenTree(filteredTasks).filter(t => !resultsNarrowed || taskMatches(t));
  const resultCount = filters.view === 'focus'
    ? filteredTasks.length
    : resultsNarrowed ? allTasks.filter(taskMatches).length : allTasks.length;
  // What the header says about the list, as plain text. Sighted users see it update on every keystroke; a screen reader is
  // only told once it has settled (see `spokenCount`), so typing in the search box doesn't read out a number per letter.
  const countSummary = resultsNarrowed || filters.view === 'focus'
    ? `${resultCount} of ${allTasks.length} tasks${filters.view === 'focus' ? ' in focus' : ''}`
    : `${openCount} open, ${allTasks.length} total`;
  const [spokenCount, setSpokenCount] = useState('');
  const spokenReady = useRef(false);
  useEffect(() => {
    if (loading || loadError) return;
    // The first figure is shown at once (there is nothing yet to settle); after that, wait for the typing to stop.
    if (!spokenReady.current) {
      spokenReady.current = true;
      setSpokenCount(countSummary);
      return;
    }
    const timer = setTimeout(() => setSpokenCount(countSummary), 700);
    return () => clearTimeout(timer);
  }, [countSummary, loading, loadError]);

  // ── Today section (feedback #6) ─────────────────────────────────────────

  const todayTasks = allTasks.filter(t => {
    if (t.status === 'done') return false;
    const due = getRelativeDueDate(t.due_date);
    return due?.isOverdue || due?.isDueToday;
  });

  const planDone = activePlan?.tasks ? activePlan.tasks.filter((t: any) => t.status === 'done').length : 0;

  const dueStripShown = todayTasks.length > 0 && filters.view !== 'focus';

  // The list as cards. Tree: a task with subtasks is a card of its own (it heads the card, its subtasks hang beneath it);
  // the tasks around it without subtasks share a card. List and Focus are flat: one card.
  const [groupBy, setGroupBy] = useState('none');
  const [sortBy, setSortBy] = useState('manual');
  const [folded, setFolded] = useState<string[]>([]);
  const listGroups = useMemo(() => {
    const source = filters.view === 'list' ? listTasks : filteredTasks;
    const ordered = [...source];
    if (sortBy === 'due') ordered.sort((a,b) => (a.due_date || '9999').localeCompare(b.due_date || '9999'));
    if (sortBy === 'priority') ordered.sort((a,b) => a.priority.localeCompare(b.priority));
    if (sortBy === 'updated') ordered.sort((a,b) => b.updated_at.localeCompare(a.updated_at));
    if (groupBy !== 'none') {
      const buckets = new Map<string, Task[]>();
      for (const task of ordered) {
        const due = getRelativeDueDate(task.due_date);
        const label = groupBy === 'status' ? STATUS_CONFIG[task.status].label :
          groupBy === 'priority' ? PRIORITY_CONFIG[task.priority].label :
          task.status === 'done' ? 'Completed' : due?.isOverdue ? 'Overdue' :
          due?.isDueToday ? 'Today' : task.due_date ? 'Upcoming' : 'No date';
        if (!buckets.has(label)) buckets.set(label, []);
        buckets.get(label)!.push(task);
      }
      const order = groupBy === 'due' ? ['Overdue','Today','Upcoming','No date','Completed'] :
        groupBy === 'priority' ? Object.values(PRIORITY_CONFIG).map(v => v.label) : Object.values(STATUS_CONFIG).map(v => v.label);
      return Array.from(buckets, ([key,tasks]) => ({key,tasks})).sort((a,b) => order.indexOf(a.key)-order.indexOf(b.key));
    }
    if (filters.view !== 'tree') return [{ key: 'flat', tasks: ordered }];
    const groups: { key: string; tasks: Task[] }[] = [];
    let loose: Task[] = [];
    const flush = () => {
      if (loose.length) groups.push({ key: `loose-${loose[0].id}`, tasks: loose });
      loose = [];
    };
    for (const task of ordered) {
      if (task.children?.length) {
        flush();
        groups.push({ key: `tree-${task.id}`, tasks: [task] });
      } else {
        loose.push(task);
      }
    }
    flush();
    return groups;
  }, [filters.view, listTasks, filteredTasks, groupBy, sortBy]);

  // ── Render ──────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col gap-[1.5rem] sm:gap-[2rem]">
      <section aria-labelledby="todo-tasks-heading" className="flex flex-col gap-[1rem]">
        {/* Section header: the list's title and counts, today's progress as one quiet line under them, and the actions */}
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <div className="min-w-0">
          <div className="flex items-baseline gap-2">
            <h2 id="todo-tasks-heading" className="font-heading text-lg font-semibold leading-tight text-foreground">
              Tasks
            </h2>
            {!loading && !loadError && allTasks.length > 0 && (
              <span className="text-xs text-muted-foreground">
                {resultsNarrowed || filters.view === 'focus' ? (
                  <>
                    <span className="font-medium tabular-nums text-foreground">{resultCount}</span> of {allTasks.length} tasks
                    {filters.view === 'focus' && ' in focus'}
                  </>
                ) : (
                  <>{openCount} open<span className="hidden sm:inline"> · {allTasks.length} total</span></>
                )}
              </span>
            )}
            {!loading && !loadError && allTasks.length > 0 && spokenCount && <span role="status" className="sr-only">{spokenCount}</span>}
          </div>
          {/* Progress: real numbers only; a placeholder while loading, a plain note if it can't load */}
          <div className="mt-2">
            <ProgressStrip stats={stats} failed={statsFailed} onRetry={loadStats} />
          </div>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setShowBrainDumpModal(true)}
              title="Paste a text dump and let AI turn it into structured tasks"
              className="todo-btn todo-btn-ghost h-9"
            >
              <Icon name="LightBulbIcon" size={14} />
              <span className="hidden sm:inline">Brain dump</span>
              <span className="sr-only sm:hidden">Brain dump</span>
            </button>
            {!activePlan ? (
              <button
                type="button"
                onClick={() => setShowStartDayModal(true)}
                title="Let AI pick today's focus tasks for the hours you have"
                className="todo-btn todo-btn-ghost h-9"
              >
                <Icon name="SunIcon" size={14} />
                <span className="hidden sm:inline">Start day</span>
                <span className="sr-only sm:hidden">Start day</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowEndDayModal(true)}
                title="Reschedule what's left and reflect on today"
                className="todo-btn todo-btn-ghost h-9"
              >
                <Icon name="MoonIcon" size={14} />
                <span className="hidden sm:inline">End day</span>
                <span className="sr-only sm:hidden">End day</span>
              </button>
            )}
            <button
              ref={newTodoRef}
              type="button"
              onClick={openQuickAdd}
              aria-expanded={showQuickAdd}
              aria-controls="todo-quick-add"
              title="Add a task without opening a form"
              className="todo-btn todo-btn-primary ml-1 h-9 px-4"
            >
              <Icon name="PlusIcon" size={14} variant="solid" />
              New task
            </button>
          </div>
        </div>

        {/* Inline quick-add row */}
        {showQuickAdd && (
          <div id="todo-quick-add" className="animate-fade-in">
            <form
              onSubmit={e => { e.preventDefault(); handleQuickAdd(); }}
              className="todo-capture gap-1 sm:gap-3"
              aria-label="Quick add task"
            >
              <label htmlFor="todo-quick-add-input" className="sr-only">New task title</label>
              <Icon name="PlusIcon" size={16} className="ml-2 shrink-0 text-muted-foreground" />
              <input
                id="todo-quick-add-input"
                ref={quickAddInputRef}
                autoFocus
                type="text"
                value={quickAddTitle}
                onChange={e => { setQuickAddTitle(e.target.value); if (quickAddError) setQuickAddError(null); }}
                onKeyDown={e => { if (e.key === 'Escape') closeQuickAdd(); }}
                placeholder="Task title — press Enter to add"
                readOnly={quickAddLoading}
                aria-busy={quickAddLoading}
                aria-invalid={quickAddError ? true : undefined}
                aria-describedby={quickAddError ? 'todo-quick-add-error' : undefined}
                autoComplete="off"
                className="min-w-0 flex-1 bg-transparent px-1 py-1.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
              />
              <button
                type="button"
                onClick={() => openAddModal(quickAddTitle.trim())}
                className="todo-btn todo-btn-ghost"
                title="Open the full form: priority, due date, context, recurrence"
                aria-label="More details: priority, due date, context, recurrence"
              >
                <Icon name="AdjustmentsHorizontalIcon" size={14} />
                <span className="hidden sm:inline">More details</span>
              </button>
              <button
                type="submit"
                disabled={!quickAddTitle.trim() || quickAddLoading}
                className="todo-btn todo-btn-primary"
              >
                {quickAddLoading ? <Spinner /> : <Icon name="CheckIcon" size={14} variant="solid" />}
                <span className="hidden sm:inline">Add</span>
                <span className="sr-only sm:hidden">Add task</span>
              </button>
              <button
                type="button"
                onClick={closeQuickAdd}
                className="todo-btn todo-btn-ghost px-2"
                aria-label="Close quick add (Esc)"
                title="Close (Esc)"
              >
                <Icon name="XMarkIcon" size={14} />
              </button>
            </form>
            {quickAddError && (
              <p id="todo-quick-add-error" role="alert" className="mt-1.5 flex items-start gap-1.5 px-1 text-xs leading-snug text-error">
                <Icon name="ExclamationCircleIcon" size={14} className="mt-px shrink-0" />
                <span>{withPeriod(quickAddError)} Your title is kept, so you can try again.</span>
              </p>
            )}
          </div>
        )}

        {/* Pinned Today's Focus Plan (Feature 1) */}
        {activePlan && activePlan.tasks && activePlan.tasks.length > 0 && (
          <div className="todo-surface px-[1.25rem] py-4">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <div className="flex items-baseline gap-2">
                <h3 className="font-heading text-sm font-semibold leading-tight text-foreground">Today’s focus</h3>
                <span className="text-xs text-muted-foreground">{activePlan.plan_date}</span>
              </div>
              <span className="text-xs font-medium tabular-nums text-muted-foreground">
                {planDone} / {activePlan.tasks.length} done
              </span>
            </div>
            <div
              className="mb-2 h-1 w-full overflow-hidden rounded-full mix-bg-foreground/10"
              role="progressbar"
              aria-label="Today's focus progress"
              aria-valuemin={0}
              aria-valuemax={activePlan.tasks.length}
              aria-valuenow={planDone}
            >
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-500 motion-reduce:transition-none"
                style={{ width: `${(planDone / activePlan.tasks.length) * 100}%` }}
              />
            </div>
            <ul>
              {activePlan.tasks.map((task: any) => (
                <li
                  key={task.id}
                  className="flex items-center justify-between gap-3 border-t py-2.5 first:border-t-0 mix-border-foreground/[0.08]"
                >
                  <label className="flex min-w-0 cursor-pointer items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={task.status === 'done'}
                      onChange={async () => {
                        const newStatus = task.status === 'done' ? 'in_progress' : 'done';
                        const updated = await todoService.updateTask(task.id, { status: newStatus });
                        if (updated) {
                          updateTaskInTree(task.id, { status: newStatus });
                          loadDailyPlan();
                        }
                      }}
                      className="todo-focus h-4 w-4 shrink-0 cursor-pointer rounded accent-[var(--color-primary)]"
                    />
                    <span className={`truncate text-xs font-medium ${task.status === 'done' ? 'line-through text-muted-foreground' : 'text-foreground'}`}>
                      {task.title}
                    </span>
                    {activePlan.reasoning[task.id] && (
                      <span className="hidden truncate text-xs text-muted-foreground md:inline">
                        · {activePlan.reasoning[task.id]}
                      </span>
                    )}
                  </label>
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                    {task.time_estimate || 'no est'}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Search, filters & layout */}
        <div className="todo-surface space-y-3 rounded-2xl p-3">
          <FilterBar filters={filters} onChange={setFilters} />
          <div className="flex flex-wrap items-center gap-2 border-t mix-border-foreground/10 pt-2 text-xs text-muted-foreground">
            <label className="flex min-h-[40px] items-center gap-1">Group by
              <select className="todo-focus rounded-lg border-0 bg-muted py-2 pl-2 pr-7 text-xs text-foreground" value={groupBy}
                onChange={e => { setGroupBy(e.target.value); setFolded([]); }}>
                <option value="none">None</option><option value="status">Status</option>
                <option value="priority">Priority</option><option value="due">Due date</option>
              </select>
            </label>
            <label className="flex min-h-[40px] items-center gap-1">Sort
              <select className="todo-focus rounded-lg border-0 bg-muted py-2 pl-2 pr-7 text-xs text-foreground" value={sortBy} onChange={e => setSortBy(e.target.value)}>
                <option value="manual">Default</option><option value="due">Due first</option>
                <option value="priority">Priority</option><option value="updated">Last updated</option>
              </select>
            </label>
            {groupBy !== 'none' && <button type="button" className="todo-btn todo-btn-quiet ml-auto" onClick={() => setFolded(folded.length ? [] : listGroups.map(g => g.key))}>
              {folded.length ? 'Expand all' : 'Collapse all'}
            </button>}
            {filters.view === 'tree' && (groupBy !== 'none' || sortBy !== 'manual') && <span className="w-full">Subtasks stay with their parent</span>}
          </div>
        </div>

        {/* Undo toast (feedback #1) */}
        {undoInfo && (
          <div role="status" className="todo-alert todo-alert-info items-center animate-fade-in">
            <Icon name="ArrowUturnLeftIcon" size={14} className="shrink-0 text-primary" />
            <span className="flex-1">Subtasks added</span>
            <button
              type="button"
              onClick={handleUndo}
              className="todo-focus rounded font-medium text-primary hover:underline"
            >
              Undo
            </button>
            <span className="text-xs text-muted-foreground">Expires in 10s</span>
          </div>
        )}

        {/* Due today & overdue: one quiet line; the list unfolds beneath it */}
        {dueStripShown && (
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => setShowDue(open => !open)}
              aria-expanded={showDue}
              aria-controls="todo-due-list"
              className="todo-focus -ml-1.5 inline-flex items-center gap-1.5 self-start rounded-md px-1.5 py-1 text-xs font-medium text-warning transition-smooth hover:mix-bg-warning/10"
            >
              <Icon name="ExclamationTriangleIcon" size={14} className="shrink-0" />
              Due today &amp; overdue ({todayTasks.length})
              <Icon name="ChevronDownIcon" size={12} className={`shrink-0 transition-transform ${showDue ? 'rotate-180' : ''}`} />
            </button>
            {showDue && (
              <ul id="todo-due-list" className="space-y-1.5 pl-[1.5rem] text-xs animate-fade-in">
                {todayTasks.map(t => {
                  const due = getRelativeDueDate(t.due_date);
                  return (
                    <li key={t.id} className="flex min-w-0 items-center gap-3">
                      <span className={`w-[5.5rem] shrink-0 font-medium ${due?.isOverdue ? 'text-error' : 'text-warning'}`}>
                        {due?.text}
                      </span>
                      <span className="truncate text-foreground">{t.title}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {/* Loading state */}
        {loading && (
          <div role="status" className="flex flex-col gap-2" aria-busy="true" aria-label="Loading tasks">
            {[1, 2, 3].map(i => (
              <div key={i} className="h-[3.75rem] rounded-xl mix-bg-foreground/[0.05] motion-safe:animate-pulse" />
            ))}
          </div>
        )}

        {/* Load failure — never disguised as an empty list */}
        {!loading && loadError && (
          <div role="alert" className="flex flex-col items-center gap-3 px-5 py-10 text-center">
            <span className="todo-alert-error flex h-10 w-10 items-center justify-center rounded-full border">
              <Icon name="ExclamationTriangleIcon" size={20} />
            </span>
            <div>
              <h3 className="font-heading text-sm font-semibold leading-tight text-foreground">Couldn&apos;t load your tasks</h3>
              <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">{loadError}</p>
            </div>
            <button type="button" onClick={() => loadTasks()} className="todo-btn todo-btn-quiet">
              <Icon name="ArrowPathIcon" size={14} />
              Try again
            </button>
          </div>
        )}

        {/* Task list */}
        {!loading && filteredTasks.length > 0 && (
          <div className="flex flex-col gap-3">
            {listGroups.map(group => (
              <div key={group.key} className="todo-group">
                {groupBy !== 'none' && <button type="button" className="todo-focus flex min-h-[44px] w-full items-center gap-2 rounded-xl px-3 text-left text-sm font-semibold hover:bg-muted"
                  aria-expanded={!folded.includes(group.key)} onClick={() => setFolded(keys => keys.includes(group.key) ? keys.filter(k => k !== group.key) : [...keys, group.key])}>
                  <Icon name={folded.includes(group.key) ? 'ChevronRightIcon' : 'ChevronDownIcon'} size={15} />
                  {group.key}<span className="text-xs font-normal tabular-nums text-muted-foreground">{group.tasks.length}</span>
                  <span className="ml-auto text-xs font-normal text-muted-foreground">{group.tasks.filter(t => t.status === 'done').length} done</span>
                </button>}
                {(groupBy === 'none' || !folded.includes(group.key)) && group.tasks.map(task => (
                  <TaskNode
                    key={task.id}
                    task={task}
                    depth={depthById.get(task.id) ?? 1}
                    model={model}
                    onUpdate={updateTaskInTree}
                    onDelete={deleteTaskFromTree}
                    onChildrenGenerated={handleChildrenGenerated}
                    onUndoAvailable={handleUndoAvailable}
                    onChildAdded={handleChildAdded}
                    searchQuery={filters.search}
                    autoExpand={resultsNarrowed}
                    parentTitle={filters.view !== 'tree' ? parentTitleById.get(task.id) : undefined}
                    onResumeTask={setResumeTask}
                    flat={filters.view !== 'tree'}
                  />
                ))}
              </div>
            ))}
          </div>
        )}

        {/* First-run empty state */}
        {!loading && !loadError && tasks.length === 0 && (
          <div className="flex flex-col items-center gap-4 px-5 py-10 text-center sm:py-[3rem]">
            <Icon name="ClipboardDocumentCheckIcon" size={28} className="text-muted-foreground" />
            <div>
              <h3 className="font-heading text-base font-semibold leading-tight text-foreground">
                No tasks yet
              </h3>
              <p className="mx-auto mt-1.5 max-w-sm text-sm text-muted-foreground">
                Add a task, paste a brain dump, or let AI break a bigger goal into steps.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button type="button" onClick={() => openAddModal()} className="todo-btn todo-btn-primary px-4 py-2 text-sm">
                <Icon name="PlusIcon" size={16} variant="solid" />
                Add your first task
              </button>
              <button type="button" onClick={() => setShowBrainDumpModal(true)} className="todo-btn todo-btn-quiet px-4 py-2 text-sm">
                <Icon name="LightBulbIcon" size={16} />
                Brain dump
              </button>
            </div>
          </div>
        )}

        {/* Nothing matches the current search / filters / layout */}
        {!loading && !loadError && tasks.length > 0 && filteredTasks.length === 0 && (
          <div className="flex flex-col items-center gap-3 px-5 py-8 text-center">
            <Icon
              name={filters.view === 'focus' ? 'PlayCircleIcon' : filters.search ? 'MagnifyingGlassIcon' : 'FunnelIcon'}
              size={22}
              className="text-muted-foreground"
            />
            <div>
              <h3 className="font-heading text-sm font-semibold leading-tight text-foreground">
                {filters.search
                  ? 'No matching tasks'
                  : filters.view === 'focus'
                    ? 'Nothing in focus'
                    : filters.top20 && !hasNarrowingFilterBesidesTop20(filters)
                      ? 'No Top 20% tasks yet'
                      : 'No tasks match these filters'}
              </h3>
              <p className="mx-auto mt-1 max-w-sm text-xs text-muted-foreground">
                {filters.search
                  ? `No tasks match "${filters.search}". Try a different search.`
                  : filters.view === 'focus'
                    ? hasNarrowingFilter
                      ? 'No in-progress or overdue tasks match these filters.'
                      : 'No tasks are in progress or overdue. Pick something from your backlog to get started.'
                    : filters.top20 && !hasNarrowingFilterBesidesTop20(filters)
                      ? 'Use Analyze 80/20 above to score your tasks and surface the high-leverage ones.'
                      : 'Try adjusting your filters to see more tasks.'}
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              {filters.search && (
                <button type="button" onClick={() => setFilters({ ...filters, search: '' })} className="todo-btn todo-btn-quiet">
                  Clear search
                </button>
              )}
              {hasNarrowingFilter && (
                <button
                  type="button"
                  onClick={() => setFilters(clearNarrowingFilters(filters))}
                  className="todo-btn todo-btn-quiet"
                >
                  Clear filters
                </button>
              )}
              {filters.view === 'focus' && (
                <button type="button" onClick={() => setFilters({ ...filters, view: 'tree' })} className="todo-btn todo-btn-quiet">
                  Show all tasks
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Add Task FAB — a shortcut to the full form while scrolling a long list; hidden while "New Todo" is on screen */}
      {!newTodoInView && (
        <button
          type="button"
          onClick={() => openAddModal()}
          className="todo-fab todo-fab-right max-lg:hidden bg-primary text-primary-foreground"
          aria-label="Add task with details"
          title="Add task with details"
        >
          <Icon name="PlusIcon" size={20} variant="solid" />
        </button>
      )}

      {/* Add Task Modal */}
      {showAddModal && (
        <AddTaskModal
          initialTitle={addModalTitle}
          onClose={() => { setShowAddModal(false); setAddModalTitle(''); }}
          onCreated={handleTaskCreated}
        />
      )}

      {/* Brain Dump Modal — paste free text, AI parses it into a task tree */}
      {showBrainDumpModal && (
        <BrainDumpModal
          model={model}
          onClose={() => setShowBrainDumpModal(false)}
          onTasksSaved={() => {
            setShowBrainDumpModal(false);
            loadTasks({ silent: true });
            loadStats();
          }}
        />
      )}

      {/* Resume Briefing Slide-in Panel (Feature 2) */}
      {resumeTask && (
        <ResumePanel
          task={resumeTask}
          model={model}
          onClose={() => setResumeTask(null)}
          onStartWorking={async () => {
            const updated = await todoService.updateTask(resumeTask.id, { status: 'in_progress' });
            if (updated) {
              updateTaskInTree(resumeTask.id, { status: 'in_progress' });
            }
            setResumeTask(null);
          }}
        />
      )}

      {/* Start Day Modal (Feature 1) */}
      {showStartDayModal && (
        <StartDayModal
          model={model}
          onClose={() => setShowStartDayModal(false)}
          onPlanAccepted={(plan) => {
            setActivePlan(plan);
            setShowStartDayModal(false);
            loadTasks({ silent: true });
          }}
        />
      )}

      {/* End Day Modal (Feature 1) */}
      {showEndDayModal && (
        <EndDayModal
          plan={activePlan}
          model={model}
          onClose={() => setShowEndDayModal(false)}
          onDayEnded={() => {
            setActivePlan(null);
            setShowEndDayModal(false);
            loadTasks({ silent: true });
          }}
        />
      )}
    </div>
  );
}

function hasNarrowingFilterBesidesTop20(f: TaskFilters): boolean {
  return f.status !== 'all' || f.priority !== 'all' || f.time !== 'all' || f.genType !== 'all';
}

// ────────────────────────────────────────────────────────────────────────────
// Daily plan sub-components (Feature 1)
// ────────────────────────────────────────────────────────────────────────────

interface StartDayModalProps {
  model: 'ollama' | 'gemini';
  onClose: () => void;
  onPlanAccepted: (plan: any) => void;
}

function StartDayModal({ model, onClose, onPlanAccepted }: StartDayModalProps) {
  // Kept as the raw text so the field can be cleared and retyped (a number state snapped back to 4).
  const [hoursInput, setHoursInput] = useState('4');
  const hours = parseFloat(hoursInput);
  const hoursValid = Number.isFinite(hours) && hours >= 0.5 && hours <= 24;
  const [loading, setLoading] = useState(false);
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [alternatives, setAlternatives] = useState<any[]>([]);
  const [selectedIds, setSelectedIds] = useState<Record<number, boolean>>({});
  const [reasons, setReasons] = useState<Record<number, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleCuratePlan = async () => {
    if (!hoursValid || loading) return;
    setLoading(true);
    setError(null);
    try {
      const data = await todoService.kickstartDaily(hours, model);
      if (!data.suggestions?.length && !data.alternatives?.length) {
        setError('No open tasks to plan from yet. Add a few tasks first.');
        return;
      }
      setSuggestions(data.suggestions);
      setAlternatives(data.alternatives);

      const initialSelected: Record<number, boolean> = {};
      const initialReasons: Record<number, string> = {};
      data.suggestions.forEach((s: any) => {
        initialSelected[s.task.id] = true;
        initialReasons[s.task.id] = s.reason;
      });
      setSelectedIds(initialSelected);
      setReasons(initialReasons);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't curate a plan.");
    } finally {
      setLoading(false);
    }
  };

  const handleAcceptPlan = async () => {
    if (saving) return;
    const acceptedIds = Object.keys(selectedIds)
      .map(Number)
      .filter(id => selectedIds[id]);

    if (acceptedIds.length === 0) {
      setError('Select at least one task for today.');
      return;
    }

    const reasoningMap: Record<number, string> = {};
    acceptedIds.forEach(id => {
      reasoningMap[id] = reasons[id] || 'Selected for today\'s focus';
    });

    setSaving(true);
    setError(null);
    const plan = await todoService.saveDailyPlan(hours, acceptedIds, reasoningMap);
    setSaving(false);
    if (plan) {
      onPlanAccepted(plan);
    } else {
      setError("Couldn't save today's plan. Please try again.");
    }
  };

  const handleToggleTask = (taskId: number, reason: string = 'Manually added') => {
    setSelectedIds(prev => ({
      ...prev,
      [taskId]: !prev[taskId]
    }));
    if (!reasons[taskId]) {
      setReasons(prev => ({
        ...prev,
        [taskId]: reason
      }));
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      labelledBy="todo-kickstart-title"
      closeOnEscape={!saving}
      className="bg-card border border-border rounded-xl w-full max-w-xl max-h-[85vh] flex flex-col shadow-2xl"
    >
      {/* Header */}
      <div className="p-4 border-b border-border flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="todo-icon-chip h-8 w-8"><Icon name="SunIcon" size={16} /></span>
          <span id="todo-kickstart-title" className="font-heading text-base font-semibold text-foreground">Plan your day</span>
        </div>
        <button onClick={onClose} className="todo-btn todo-btn-ghost p-1" aria-label="Close">
          <Icon name="XMarkIcon" size={16} />
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        {error && (
          <div role="alert" className="todo-alert todo-alert-error">
            <Icon name="ExclamationTriangleIcon" size={14} className="mt-px shrink-0" />
            <p className="flex-1 leading-relaxed">{error}</p>
          </div>
        )}
        {suggestions.length === 0 && !loading ? (
          <div className="space-y-4">
            <p className="text-xs text-muted-foreground leading-normal">
              How many focused hours do you have today? AI will suggest the tasks that fit.
            </p>
            <div>
              <label htmlFor="todo-kickstart-hours" className="block text-xs font-medium text-muted-foreground mb-1.5">Available hours</label>
              <input
                id="todo-kickstart-hours"
                type="number"
                inputMode="decimal"
                step="0.5"
                min="0.5"
                max="24"
                value={hoursInput}
                onChange={e => setHoursInput(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') handleCuratePlan(); }}
                aria-invalid={!hoursValid}
                aria-describedby={hoursValid ? undefined : 'todo-kickstart-hours-hint'}
                className="todo-input px-3 py-2 text-sm"
              />
              {!hoursValid && (
                <p id="todo-kickstart-hours-hint" className="mt-1.5 text-xs text-error">
                  Enter a number of hours between 0.5 and 24.
                </p>
              )}
            </div>
            <button
              onClick={handleCuratePlan}
              disabled={!hoursValid}
              className="todo-btn todo-btn-primary w-full py-2.5"
            >
              <Icon name="SparklesIcon" size={14} variant="solid" />
              Suggest a plan
            </button>
          </div>
        ) : loading ? (
          <div className="flex flex-col items-center justify-center py-[3rem] space-y-3">
            <span className="w-8 h-8 border-4 mix-border-primary/30 border-t-primary rounded-full animate-spin" />
            <p className="text-xs text-muted-foreground animate-pulse">Planning your day…</p>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Suggested tasks */}
            <div>
              <h4 className="text-xs font-medium text-foreground mb-2 flex items-center gap-1">
                <Icon name="SparklesIcon" size={14} variant="solid" />
                <span>Suggested tasks</span>
                <span className="text-xs text-muted-foreground normal-case font-normal">(Curated for {hours} hrs)</span>
              </h4>
              <div className="space-y-2">
                {suggestions.map(s => (
                  <label
                    key={s.task.id}
                    className={`p-3 rounded-lg border cursor-pointer transition-smooth flex items-start gap-3 focus-within:ring-2 focus-within:ring-ring ${
                      selectedIds[s.task.id] ? 'mix-bg-primary/5 mix-border-primary/45' : 'bg-card mix-border-border/70 hover:border-border'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={!!selectedIds[s.task.id]}
                      onChange={() => handleToggleTask(s.task.id, s.reason)}
                      className="h-4 w-4 mt-0.5 rounded border-border text-primary cursor-pointer"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium truncate text-foreground">{s.task.title}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">Coach: &ldquo;{s.reason}&rdquo;</p>
                    </div>
                    <span className="text-xs font-medium px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground self-start">
                      {s.task.time_estimate || 'no est'}
                    </span>
                  </label>
                ))}
              </div>
            </div>

            {/* Alternative tasks */}
            {alternatives.length > 0 && (
              <div>
                <h4 className="text-xs font-medium text-muted-foreground mb-2 flex items-center gap-1"><Icon name="InboxArrowDownIcon" size={14} /> Add alternatives from backlog</h4>
                <div className="space-y-2 max-h-[200px] overflow-y-auto scrollbar-clean pr-1">
                  {alternatives.map(t => (
                    <label
                      key={t.id}
                      className={`p-2.5 rounded-lg border cursor-pointer transition-smooth flex items-start gap-3 focus-within:ring-2 focus-within:ring-ring ${
                        selectedIds[t.id] ? 'mix-bg-primary/5 mix-border-primary/45' : 'bg-card mix-border-border/70 hover:border-border'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={!!selectedIds[t.id]}
                        onChange={() => handleToggleTask(t.id, 'Manually selected alternative')}
                        className="h-4 w-4 mt-0.5 rounded border-border text-primary cursor-pointer"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium truncate text-foreground">{t.title}</p>
                      </div>
                      <span className="text-xs font-medium px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground">
                        {t.time_estimate || 'no est'}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer */}
      {suggestions.length > 0 && (
        <div className="p-4 border-t border-border mix-bg-muted/20 flex gap-3">
          <button
            onClick={handleAcceptPlan}
            disabled={saving}
            className="todo-btn todo-btn-primary flex-1 py-2"
          >
            {saving && <Spinner />}
            Use this plan
          </button>
          <button
            onClick={() => { setSuggestions([]); setAlternatives([]); }}
            className="py-2 px-4 rounded-lg border border-border text-xs text-muted-foreground hover:bg-muted transition-smooth font-medium"
          >
            Back
          </button>
        </div>
      )}
    </Modal>
  );
}

interface EndDayModalProps {
  plan: any;
  model: 'ollama' | 'gemini';
  onClose: () => void;
  onDayEnded: () => void;
}

function EndDayModal({ plan, model, onClose, onDayEnded }: EndDayModalProps) {
  const [loading, setLoading] = useState(false);
  const [summary, setSummary] = useState('');
  const [top20Warning, setTop20Warning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [incompleteReschedule, setIncompleteReschedule] = useState<Record<number, 'tomorrow' | 'next_week' | 'remove'>>({});

  const completedTasks = plan.tasks.filter((t: any) => t.status === 'done');
  const incompleteTasks = plan.tasks.filter((t: any) => t.status !== 'done');

  useEffect(() => {
    const initial: Record<number, 'tomorrow' | 'next_week' | 'remove'> = {};
    incompleteTasks.forEach((t: any) => {
      initial[t.id] = 'tomorrow';
    });
    setIncompleteReschedule(initial);
  }, [plan]);

  const handleEndDay = async () => {
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      const completedIds = completedTasks.map((t: any) => t.id);
      const res = await todoService.endDaily(completedIds, incompleteReschedule, model);
      if (res) {
        setSummary(res.summary);
        setTop20Warning(res.top20_warning || null);
      } else {
        setError("Couldn't end the day. Please try again.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't end the day.");
    } finally {
      setLoading(false);
    }
  };

  // Once the summary is showing the day has already ended on the server, so closing by any route
  // (Esc, backdrop) must finish the same way the "Done" button does.
  const handleDismiss = () => (summary ? onDayEnded() : onClose());

  const handleActionChange = (taskId: number, action: 'tomorrow' | 'next_week' | 'remove') => {
    setIncompleteReschedule(prev => ({
      ...prev,
      [taskId]: action
    }));
  };

  return (
    <Modal
      isOpen
      onClose={handleDismiss}
      labelledBy="todo-endday-title"
      closeOnEscape={!loading}
      closeOnBackdrop={!loading}
      className="bg-card border border-border rounded-xl w-full max-w-xl max-h-[85vh] flex flex-col shadow-2xl"
    >
      {/* Header */}
      <div className="p-4 border-b border-border flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="todo-icon-chip h-8 w-8"><Icon name="MoonIcon" size={16} /></span>
          <span id="todo-endday-title" className="font-heading text-base font-semibold text-foreground">End day: reschedule and reflect</span>
        </div>
        {!summary && (
          <button onClick={onClose} className="todo-btn todo-btn-ghost p-1" aria-label="Close">
            <Icon name="XMarkIcon" size={16} />
          </button>
        )}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        {error && (
          <div role="alert" className="todo-alert todo-alert-error">
            <Icon name="ExclamationTriangleIcon" size={14} className="mt-px shrink-0" />
            <p className="flex-1 leading-relaxed">{error}</p>
          </div>
        )}
        {loading ? (
          <div className="flex flex-col items-center justify-center py-[3rem] space-y-3">
            <span className="w-8 h-8 border-4 mix-border-primary/30 border-t-primary rounded-full animate-spin" />
            <p className="text-xs text-muted-foreground animate-pulse">Summarizing your day…</p>
          </div>
        ) : summary ? (
          <div className="text-center py-[1.5rem] space-y-4">
            <span className="todo-icon-chip mx-auto h-14 w-14 rounded-2xl"><Icon name="TrophyIcon" size={28} variant="solid" /></span>
            <h3 className="font-heading text-lg font-semibold text-foreground">Day complete</h3>
            <div className="p-4 rounded-xl mix-bg-primary/5 border mix-border-primary/10 text-sm text-foreground leading-relaxed">
              &ldquo;{summary}&rdquo;
            </div>
            {top20Warning && (
              <div role="alert" className="todo-alert todo-alert-warning text-left">
                {top20Warning}
              </div>
            )}
            <button
              onClick={onDayEnded}
              className="w-full py-2.5 rounded-lg bg-primary text-primary-foreground font-medium text-xs hover:mix-bg-primary/95 transition-smooth"
            >
              Done
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Stats */}
            <div className="p-3 rounded-lg mix-bg-muted/40 border border-border flex items-center justify-around text-center">
              <div>
                <span className="block text-xl font-medium tabular-nums text-foreground">{completedTasks.length}</span>
                <span className="text-[12px] font-medium text-muted-foreground">Completed</span>
              </div>
              <div className="h-8 w-px bg-border" />
              <div>
                <span className="block text-xl font-medium tabular-nums text-foreground">{incompleteTasks.length}</span>
                <span className="text-[12px] font-medium text-muted-foreground">Incomplete</span>
              </div>
            </div>

            {/* Completed List */}
            {completedTasks.length > 0 && (
              <div>
                <h4 className="text-xs font-medium text-foreground mb-2 flex items-center gap-1"><Icon name="CheckCircleIcon" size={14} variant="solid" className="text-success" /> Done today</h4>
                <ul className="list-disc pl-4 text-xs space-y-1 text-muted-foreground">
                  {completedTasks.map((t: any) => (
                    <li key={t.id}>{t.title}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Incomplete / Rescheduling */}
            {incompleteTasks.length > 0 && (
              <div className="space-y-3">
                <h4 className="text-xs font-medium text-foreground flex items-center gap-1"><Icon name="CalendarDaysIcon" size={14} className="text-muted-foreground" /> Reschedule what’s left</h4>
                <div className="space-y-2 max-h-[220px] overflow-y-auto scrollbar-clean pr-1">
                  {incompleteTasks.map((t: any) => (
                    <div key={t.id} className="p-3 rounded-lg border border-border bg-card space-y-2">
                      <p className="text-xs font-medium truncate text-foreground">{t.title}</p>
                      <div className="flex gap-2">
                        {(['tomorrow', 'next_week', 'remove'] as const).map(act => (
                          <button
                            key={act}
                            type="button"
                            onClick={() => handleActionChange(t.id, act)}
                            className={`flex-1 py-1 rounded text-xs font-medium transition-smooth border ${
                              incompleteReschedule[t.id] === act
                                ? 'bg-primary text-primary-foreground border-primary'
                                : 'mix-bg-muted/30 text-muted-foreground border-border hover:bg-muted'
                            }`}
                          >
                            <Icon name={act === 'tomorrow' ? 'SunIcon' : act === 'next_week' ? 'CalendarDaysIcon' : 'TrashIcon'} size={11} className="inline -mt-px mr-1" />
                            {act === 'tomorrow' ? 'Tomorrow' : act === 'next_week' ? 'Next week' : 'Remove'}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer */}
      {!summary && !loading && (
        <div className="p-4 border-t border-border mix-bg-muted/20">
          <button
            onClick={handleEndDay}
            className="todo-btn todo-btn-primary w-full py-2"
          >
            <Icon name="MoonIcon" size={14} />
            Finish day
          </button>
        </div>
      )}
    </Modal>
  );
}

interface ResumePanelProps {
  task: Task;
  model: 'ollama' | 'gemini';
  onClose: () => void;
  onStartWorking: () => void;
}

function ResumePanel({ task, model, onClose, onStartWorking }: ResumePanelProps) {
  const [briefing, setBriefing] = useState('');
  const [loading, setLoading] = useState(true);

  // A side panel has no backdrop to click, so Esc is the quick way out. It joins the overlay stack,
  // so with a dialog opened over it one Esc closes the dialog, not both (registration order alone
  // would decide that).
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const layerId = pushLayer();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && isTopLayer(layerId)) onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      popLayer(layerId);
    };
  }, []);

  useEffect(() => {
    let active = true;
    setBriefing('');
    setLoading(true);

    async function streamBriefing() {
      try {
        // apiFetch, not fetch(): /todo/* requires the Bearer token (a bare fetch 401s).
        const response = await apiFetch(`/todo/tasks/${task.id}/resume?${aiQueryString(model)}`);
        if (!response.ok) throw new Error(await parseApiError(response));
        
        const reader = response.body?.getReader();
        const decoder = new TextDecoder('utf-8');
        if (!reader) return;

        setLoading(false);
        while (active) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = decoder.decode(value, { stream: true });
          if (active) {
            setBriefing(prev => prev + chunk);
          }
        }
      } catch (err) {
        console.error(err);
        if (active) {
          setBriefing(`Couldn't load the briefing. ${err instanceof Error ? err.message : ''}`.trim());
          setLoading(false);
        }
      }
    }

    streamBriefing();
    return () => {
      active = false;
    };
  }, [task.id, model]);

  return (
    <div role="complementary" aria-label="Task briefing" className="fixed top-[var(--chrome-top)] right-0 bottom-[var(--mobile-tab-h,0px)] w-full sm:w-[450px] bg-card border-l border-border shadow-2xl z-50 flex flex-col animate-slide-in">
      {/* Panel Header */}
      <div className="p-4 border-b border-border flex items-center justify-between mix-bg-muted/30">
        <div className="flex items-center gap-2">
          <Icon name="BoltIcon" size={18} className="text-muted-foreground" variant="solid" />
          <span className="font-heading text-sm font-semibold text-foreground">Task briefing</span>
        </div>
        <button onClick={onClose} className="todo-btn todo-btn-ghost p-1" aria-label="Close briefing">
          <Icon name="XMarkIcon" size={16} />
        </button>
      </div>

      {/* Briefing Text */}
      <div className="flex-1 p-5 overflow-y-auto scrollbar-clean space-y-4">
        <h3 className="font-heading text-base font-semibold text-foreground">{task.title}</h3>
        
        {task.intention && (
          <div className="p-3 rounded-lg mix-bg-primary/5 border mix-border-primary/10 text-xs">
            <span className="font-medium text-primary mb-1 flex items-center gap-1"><Icon name="FlagIcon" size={12} variant="solid" /> Why this matters:</span>
            <p className="text-muted-foreground leading-normal">{task.intention}</p>
          </div>
        )}

        {task.definition_of_done && (
          <div className="rounded-lg p-3 text-xs mix-bg-foreground/[0.04]">
            <span className="font-medium text-success mb-1 flex items-center gap-1"><Icon name="CheckCircleIcon" size={12} variant="solid" /> Done when:</span>
            <p className="text-muted-foreground leading-normal">{task.definition_of_done}</p>
          </div>
        )}

        <div className="border-t border-border pt-4">
          {loading ? (
            <div className="space-y-2.5">
              <p className="text-xs text-muted-foreground animate-pulse">Writing the briefing…</p>
              <div className="h-3 rounded bg-muted animate-pulse w-full" />
              <div className="h-3 rounded bg-muted animate-pulse w-5/6" />
              <div className="h-3 rounded bg-muted animate-pulse w-4/5" />
            </div>
          ) : (
            <div className="text-xs leading-relaxed whitespace-pre-wrap text-foreground">
              {briefing.split('\n').map((line, idx) => {
                if (line.startsWith('1.') || line.startsWith('2.') || line.startsWith('3.')) {
                  return <p key={idx} className="font-medium text-primary mt-3 mb-1">{line}</p>;
                }
                return <p key={idx} className={idx > 0 ? 'mt-1' : ''}>{line}</p>;
              })}
            </div>
          )}
        </div>
      </div>

      {/* Action Footer */}
      <div className="p-4 border-t border-border mix-bg-muted/20 flex gap-3">
        <button
          onClick={onStartWorking}
          className="flex-1 py-2 px-4 rounded-lg bg-primary text-primary-foreground font-medium text-xs hover:mix-bg-primary/95 transition-smooth flex items-center justify-center gap-1.5"
        >
          <Icon name="PlayIcon" size={14} variant="solid" />
          Start working
        </button>
        <button
          onClick={onClose}
          className="py-2 px-4 rounded-lg border border-border text-xs text-muted-foreground hover:bg-muted transition-smooth font-medium"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}


interface BrainDumpModalProps {
  model: 'ollama' | 'gemini';
  onClose: () => void;
  onTasksSaved: () => void;
}

function BrainDumpModal({ model, onClose, onTasksSaved }: BrainDumpModalProps) {
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [parsedTasks, setParsedTasks] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);

  const handleAnalyze = async () => {
    if (!text.trim() || loading) return;
    setLoading(true);
    setError(null);
    try {
      const data = await todoService.brainDump(text, model);
      if (data?.tasks?.length) {
        setParsedTasks(data.tasks);
      } else {
        setError("AI didn't find any tasks in that text. Try listing them more explicitly.");
      }
    } catch (err) {
      // The dump stays in the textarea, so nothing is lost on failure.
      setError(err instanceof Error ? err.message : "Couldn't analyze your brain dump.");
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (saving) return;
    if (parsedTasks.some(t => !String(t.title || '').trim())) {
      setError('Every task needs a title — fill in or remove the empty ones.');
      return;
    }
    setSaving(true);
    setError(null);
    const payload = parsedTasks.map(t => ({
      temp_id: t.temp_id,
      parent_temp_id: t.parent_temp_id,
      title: String(t.title).trim(),
      priority: t.priority || 'p3',
      time_estimate: t.time_estimate || null,
      context: t.context || null
    }));

    try {
      const res = await todoService.bulkSaveTasksStrict(payload);
      if (res && res.status === 'success') {
        onTasksSaved();
      } else {
        setError("The tasks weren't saved. Please try again.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the tasks.");
    } finally {
      setSaving(false);
    }
  };

  const handleEditField = (index: number, field: string, value: any) => {
    setParsedTasks(prev => {
      const updated = [...prev];
      updated[index] = {
        ...updated[index],
        [field]: value
      };
      return updated;
    });
  };

  const handleDeleteTask = (index: number) => {
    setParsedTasks(prev => prev.filter((_, idx) => idx !== index));
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      labelledBy="todo-braindump-title"
      closeOnEscape={!saving}
      // A pasted dump or an edited review list shouldn't vanish because of a stray click outside.
      closeOnBackdrop={!text.trim() && parsedTasks.length === 0}
      className="bg-card border border-border rounded-xl w-full max-w-2xl max-h-[85vh] flex flex-col shadow-2xl"
    >
      {/* Header */}
      <div className="p-4 border-b border-border flex items-center justify-between mix-bg-muted/30">
        <div className="flex items-center gap-2">
          <span className="todo-icon-chip h-8 w-8"><Icon name="LightBulbIcon" size={16} /></span>
          <span id="todo-braindump-title" className="font-heading text-base font-semibold text-foreground">Brain dump</span>
        </div>
        <button onClick={onClose} className="todo-btn todo-btn-ghost p-1" aria-label="Close">
          <Icon name="XMarkIcon" size={16} />
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        {error && (
          <div role="alert" className="todo-alert todo-alert-error">
            <Icon name="ExclamationTriangleIcon" size={14} className="mt-px shrink-0" />
            <p className="flex-1 leading-relaxed">{error}</p>
          </div>
        )}
        {parsedTasks.length === 0 && !loading ? (
          <div className="space-y-4">
            <p className="text-xs text-muted-foreground leading-normal">
              Paste a messy text dump or list of things on your mind. AI will parse them into structured, prioritized tasks.
            </p>
            <textarea
              value={text}
              onChange={e => setText(e.target.value)}
              aria-label="Brain dump text"
              placeholder="e.g. Need to build migration scripts for db by Friday, also call Sarah to schedule meeting on Mon (about 30 mins) and buy groceries. Also design the landing page prototype first."
              rows={8}
              className="todo-input px-3 py-2 text-sm resize-none"
            />
            <button
              onClick={handleAnalyze}
              disabled={!text.trim()}
              className="todo-btn todo-btn-primary w-full py-2.5"
            >
              <Icon name="SparklesIcon" size={14} variant="solid" />
              Turn into tasks
            </button>
          </div>
        ) : loading ? (
          <div className="flex flex-col items-center justify-center py-16 space-y-3">
            <span className="w-8 h-8 border-4 mix-border-primary/30 border-t-primary rounded-full animate-spin" />
            <p className="text-xs text-muted-foreground animate-pulse font-medium">Turning your dump into tasks…</p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-medium text-foreground flex items-center gap-1"><Icon name="ClipboardDocumentListIcon" size={14} /> Review tasks ({parsedTasks.length})</h4>
              <button
                onClick={() => { setParsedTasks([]); setError(null); }}
                className="todo-focus rounded text-xs text-primary hover:underline font-medium"
                title="Go back and edit your text (it's kept)"
              >
                Edit text
              </button>
            </div>

            <div className="space-y-2.5 max-h-[40vh] overflow-y-auto pr-1 scrollbar-clean">
              {parsedTasks.map((t, idx) => (
                <div key={idx} className="p-3 border border-border rounded-lg mix-bg-muted/20 space-y-2 relative group">
                  <button
                    onClick={() => handleDeleteTask(idx)}
                    className="todo-focus absolute top-2 right-2 rounded text-muted-foreground hover:text-error opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-smooth"
                    aria-label={`Remove "${t.title || 'untitled task'}"`}
                  >
                    <Icon name="TrashIcon" size={14} />
                  </button>
                  <input
                    type="text"
                    value={t.title}
                    onChange={e => handleEditField(idx, 'title', e.target.value)}
                    className="w-full text-xs font-medium bg-transparent border-b border-transparent hover:border-border focus:border-primary focus:outline-none text-foreground py-0.5"
                  />
                  <div className="flex flex-wrap gap-2 items-center">
                    <select
                      value={t.priority || 'p3'}
                      onChange={e => handleEditField(idx, 'priority', e.target.value)}
                      className="bg-input border border-border rounded px-1.5 py-0.5 text-xs text-foreground focus-ring font-medium"
                    >
                      <option value="p1">P1 (High)</option>
                      <option value="p2">P2</option>
                      <option value="p3">P3</option>
                      <option value="p4">P4 (Low)</option>
                    </select>
                    <input
                      type="text"
                      value={t.time_estimate || ''}
                      placeholder="Estimate (e.g. 1h)"
                      onChange={e => handleEditField(idx, 'time_estimate', e.target.value)}
                      className="bg-input border border-border rounded px-1.5 py-0.5 text-xs text-foreground focus-ring w-[6rem] placeholder:text-muted-foreground"
                    />
                    {t.parent_temp_id && (
                      <span className="text-xs text-muted-foreground bg-muted px-1.5 py-0.5 rounded font-medium">
                        Subtask of #{t.parent_temp_id}
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={t.context || ''}
                    placeholder="Add context notes"
                    onChange={e => handleEditField(idx, 'context', e.target.value)}
                    className="w-full text-xs text-muted-foreground bg-transparent border-b border-transparent hover:border-border focus:border-primary focus:outline-none py-0.5 placeholder:text-muted-foreground"
                  />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      {parsedTasks.length > 0 && (
        <div className="p-4 border-t border-border mix-bg-muted/20 flex gap-3">
          <button
            onClick={handleSave}
            disabled={saving}
            className="todo-btn todo-btn-primary flex-1 py-2"
          >
            {saving ? (
              <span className="w-4 h-4 border-2 mix-border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" />
            ) : (
              <Icon name="CheckIcon" size={14} variant="solid" />
            )}
            Save tasks ({parsedTasks.length})
          </button>
          <button
            onClick={onClose}
            className="py-2 px-4 rounded-lg border border-border text-xs text-muted-foreground hover:bg-muted transition-smooth font-medium"
          >
            Cancel
          </button>
        </div>
      )}
    </Modal>
  );
}

