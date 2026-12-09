'use client';

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Icon from '@/components/ui/AppIcon';
import { useUrlState } from '@/lib/navigation/urlState';
import { toast } from '@/lib/ui/toast';
import { useLabProgress, type LabProgressApi } from '@/modules/labs/common/useLabProgress';
import { sendDsaPlanNativeTest, syncDsaPlanNotification } from '@/lib/reminders/nativeReminders';
import AutoOrganizerWizard from './AutoOrganizerWizard';
import PlanProfileMenu from './PlanProfileMenu';
import AddQuestionDialog from './plan/AddQuestionDialog';
import type { DSATopic } from './types';
import { DifficultyTag, LcTag } from './ui';
import { useSettledSelect } from './useSettledSelect';
import type { WeekPlanApi } from './useWeekPlan';
import {
  WEEK_CAP,
  MAX_WEEKS,
  blockCount,
  blockLabel,
  blockWeeks,
  lcNumber,
  patternGroups,
  weekCounts,
  weekTheme,
  type SprintLength,
} from './weekPlan';
import {
  computeQuestionDates,
  formatDateLabel,
  formatDateRange,
  formatDateShort,
  orderedPlanTopicIds,
  readWeekSchedule,
  saveTodayPlanSnapshot,
  skipDateInSchedule,
  subscribeWeekSchedule,
  todayDateKey,
  triggerDsaPlanAlert,
  unskipDateInSchedule,
  writeWeekSchedule,
  type DsaWeekSchedule,
} from './weekSchedule';

/** Which Organize button opened the organizer: Back returns focus to it (DSALabModule finds it by `data-organize-trigger`). */
export type OrganizeTrigger = 'header' | 'toolbar';

/**
 * Where a jumped-to week lands: below the sticky toolbar (3.5rem, plus a little room) and, on phones, below the Topics bar
 * above it (7.5rem). A control focused with Tab is kept clear of the same strips by `.dsa-plan-page` in tailwind.css.
 */
const WEEK_SCROLL_MARGIN = 'scroll-mt-[7.5rem] md:scroll-mt-[4.5rem]';

/** Content-pane widths (px) at which the sticky toolbar sheds its button labels, then its plan menu. */
const TOOLBAR_LABELS_MIN = 760;
const TOOLBAR_MENU_MIN = 560;
const CHECKLIST_FILTERS = { all: 'All', remaining: 'To do', done: 'Done' } as const;
type ChecklistFilter = keyof typeof CHECKLIST_FILTERS;

/** "Week 3 (5/7)" options for every week (a full week can't be picked unless it is the question's own), then "Not in a week". */
function WeekSelect({
  topic,
  week,
  counts,
  onMove,
}: {
  topic: DSATopic;
  week: number | null;
  counts: number[];
  onMove: (topic: DSATopic, week: number | null, from: HTMLElement) => void;
}) {
  // An arrow key on a closed select only previews a week; Enter or leaving the select moves the question (see the hook).
  const select = useSettledSelect(String(week ?? 0), (next, from) =>
    onMove(topic, Number(next) || null, from)
  );
  return (
    <select
      aria-label={`Week for ${topic.name}`}
      {...select}
      className="todo-input todo-input-quiet min-h-[44px] w-auto min-w-0 max-w-full cursor-pointer px-2 text-xs"
    >
      {counts.map((count, i) => {
        const w = i + 1;
        const full = w !== week && count >= WEEK_CAP;
        return (
          <option key={w} value={w} disabled={full}>
            {`Week ${w} (${count}/${WEEK_CAP})${full ? ' · full' : ''}`}
          </option>
        );
      })}
      <option value={0}>{week === null ? 'Not in a week' : 'Remove from plan'}</option>
    </select>
  );
}

/** One question: name (opens it), pattern and LeetCode number, scheduled date, skip button, difficulty, done mark and the week select. */
function QuestionRow({
  topic,
  week,
  counts,
  scheduledDate,
  todayKey,
  onOpen,
  onMove,
  onSkipDay,
  progress,
}: {
  topic: DSATopic;
  week: number | null;
  counts: number[];
  scheduledDate?: string;
  todayKey?: string;
  onOpen: (id: string) => void;
  onMove: (topic: DSATopic, week: number | null, from: HTMLElement) => void;
  onSkipDay?: (dateKey: string) => void;
  progress?: LabProgressApi;
}) {
  const checked = progress?.isDone(topic.id) ?? false;
  const pending = progress?.isPending(topic.id) ?? false;
  const saveError = progress?.errorFor(topic.id);
  const isToday = !!scheduledDate && scheduledDate === todayKey;
  return (
    <li className="todo-row flex min-w-0 items-start gap-2 px-2 py-2.5">
      {progress && (
        <label className="relative flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full hover:mix-bg-foreground/[0.06] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring">
          <input
            type="checkbox"
            aria-label={`Complete ${topic.name}`}
            aria-busy={pending}
            checked={checked}
            disabled={!progress.loaded || progress.loadFailed || pending}
            onChange={() => void progress.toggle(topic.id)}
            className="peer sr-only"
          />
          <span aria-hidden="true" className="flex h-[1.5rem] w-[1.5rem] items-center justify-center rounded-full border-2 border-muted-foreground text-transparent transition-colors peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-foreground peer-disabled:opacity-50">
            <Icon name="CheckIcon" size={14} />
          </span>
        </label>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 flex-wrap items-start gap-x-3 gap-y-1.5">
          <div className="min-w-0 flex-1 basis-[12rem] pt-1">
            <button
              type="button"
              onClick={() => onOpen(topic.id)}
              className="todo-focus dsa-heading block max-w-full rounded text-left text-sm font-medium leading-snug text-foreground transition-colors hover:lab-ink [overflow-wrap:anywhere]"
            >
              {topic.name}
            </button>
            <p className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 text-[13px] font-medium leading-snug mix-text-foreground/[0.74]">
              <span className="break-words">{topic.category}</span>
              {lcNumber(topic.brief) !== null && <span aria-hidden="true">·</span>}
              <LcTag brief={topic.brief} className="flex-shrink-0" />
            </p>
          </div>
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-x-2 gap-y-1">
            {scheduledDate && (
              <span
                title={`Scheduled for ${scheduledDate}`}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums ${
                  isToday ? 'lab-tint lab-ink' : 'mix-bg-foreground/[0.06] text-muted-foreground'
                }`}
              >
                {formatDateLabel(scheduledDate, todayKey)}
              </span>
            )}
            {scheduledDate && onSkipDay && (
              <button
                type="button"
                onClick={() => onSkipDay(scheduledDate)}
                title={`Skip ${formatDateShort(scheduledDate)} and push remaining dates 1 day ahead`}
                className="todo-focus min-h-[44px] rounded-md px-1.5 text-xs font-medium text-muted-foreground transition-colors hover:mix-bg-foreground/[0.06] hover:text-foreground"
              >
                Skip +1d
              </button>
            )}
            <DifficultyTag difficulty={topic.difficulty} />
            <WeekSelect topic={topic} week={week} counts={counts} onMove={onMove} />
          </div>
        </div>
        {saveError && (
          <p role="alert" className="mt-1 break-words text-xs text-error">
            {saveError}
          </p>
        )}
      </div>
    </li>
  );
}

/**
 * "Jump to week": scrolls to a week and puts focus on it. Jumping moves focus out of the select, so it waits for Enter or a
 * click on an option instead of acting on every arrow key (and leaving the select without choosing does nothing).
 */
function JumpSelect({
  weeks,
  sprint,
  counts,
  onJump,
}: {
  weeks: number;
  /** The plan's sprint length: the options are grouped by sprint instead of by four weeks. */
  sprint?: SprintLength;
  counts: number[];
  onJump: (week: number) => void;
}) {
  const select = useSettledSelect(
    '',
    (next) => {
      const w = Number(next);
      if (w) onJump(w);
    },
    { commitOnBlur: false }
  );
  return (
    <select
      aria-label="Jump to week"
      {...select}
      className="todo-input todo-input-quiet h-8 w-auto max-w-[9rem] cursor-pointer px-2 text-xs"
    >
      <option value="">Jump to week</option>
      {Array.from({ length: blockCount(weeks, sprint) }, (_, b) => (
        <optgroup key={b} label={blockLabel(b, weeks, sprint)}>
          {blockWeeks(b, weeks, sprint).map((w) => (
            <option key={w} value={w}>
              {`Week ${w} (${counts[w - 1] ?? 0}/${WEEK_CAP})`}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

/** The plan's controls: profile menu, Jump to week, Organize and AI organize. `compact` is the sticky toolbar's version. */
function PlanActions({
  weekPlan,
  counts,
  compact = false,
  hidden = false,
  paneWidth = 0,
  onJump,
  onOrganize,
  onAIOrganize,
}: {
  weekPlan: WeekPlanApi;
  counts: number[];
  compact?: boolean;
  /** The sticky toolbar is out of sight: its plan menu must not stay open over the header. */
  hidden?: boolean;
  /** Width of the lab's content pane (0 = not measured yet). The compact toolbar sheds labels, then the plan menu, to fit it. */
  paneWidth?: number;
  onJump: (week: number) => void;
  onOrganize: (trigger: OrganizeTrigger) => void;
  onAIOrganize: () => void;
}) {
  const { weeks, sprintWeeks } = weekPlan.plan;
  // The compact toolbar never wraps, so it must fit the pane: below TOOLBAR_LABELS_MIN the buttons are icon-only, below
  // TOOLBAR_MENU_MIN the plan menu goes too (the header above still has it).
  const iconOnly = compact && paneWidth > 0 && paneWidth < TOOLBAR_LABELS_MIN;
  const showMenu = !compact || paneWidth === 0 || paneWidth >= TOOLBAR_MENU_MIN;
  return (
    <div className={`flex items-center gap-2 ${compact ? 'ml-auto flex-shrink-0' : 'flex-wrap'}`}>
      <div className={showMenu ? 'flex flex-wrap items-center gap-2' : 'hidden'}>
        <PlanProfileMenu weekPlan={weekPlan} compact suspended={hidden} showNewButton={!compact} />
      </div>
      {compact && <JumpSelect weeks={weeks} sprint={sprintWeeks} counts={counts} onJump={onJump} />}
      <div className={`flex min-w-0 items-center gap-2 ${compact ? 'shrink-0' : 'flex-wrap'}`}>
        <button
          type="button"
          onClick={() => onOrganize(compact ? 'toolbar' : 'header')}
          data-organize-trigger={compact ? 'toolbar' : 'header'}
          className="todo-btn todo-btn-secondary min-h-[44px]"
          title="Open the week organizer: drag questions between weeks, add and reorder weeks"
        >
          <Icon name="ViewColumnsIcon" size={14} />
          <span className={compact && iconOnly ? 'sr-only' : undefined}>Organize</span>
        </button>
        <button type="button" onClick={onAIOrganize} className="todo-btn todo-btn-secondary min-h-[44px]" title="AI organize">
          <Icon name="SparklesIcon" size={16} />
          <span className={compact && iconOnly ? 'sr-only' : undefined}>AI organize</span>
        </button>
      </div>
    </div>
  );
}

/** One week: "Week N", its focus label, n/7 with a capacity bar, what is done, then its questions. */
function WeekCard({
  week,
  label,
  questions,
  count,
  counts,
  doneCount,
  filter,
  progress,
  canFill,
  questionDates,
  todayKey,
  onOpen,
  onMove,
  onFill,
  onAdd,
  canEdit,
  onOrganize,
  onSkipDay,
}: {
  week: number;
  label: string;
  questions: DSATopic[];
  count: number;
  counts: number[];
  doneCount: number;
  filter: ChecklistFilter;
  progress: LabProgressApi;
  canFill: boolean;
  questionDates?: Map<string, string>;
  todayKey?: string;
  onOpen: (id: string) => void;
  onMove: (topic: DSATopic, week: number | null, from: HTMLElement) => void;
  onFill: (week: number) => void;
  onAdd: (week: number) => void;
  canEdit: boolean;
  onOrganize: () => void;
  onSkipDay?: (dateKey: string) => void;
}) {
  const visibleQuestions =
    filter === 'all'
      ? questions
      : questions.filter((question) => {
          const done = progress.isDone(question.id);
          // Keep the row visible until the server confirms the change, in case it rolls back.
          const confirmed = progress.isPending(question.id) ? !done : done;
          return confirmed === (filter === 'done');
        });
  const full = count >= WEEK_CAP; // a full week is the goal, so it gets no warning colour
  const focus = label || weekTheme(questions.map((q) => q.category));
  const firstDate = questions.length ? questionDates?.get(questions[0].id) : undefined;
  const lastDate = questions.length
    ? questionDates?.get(questions[questions.length - 1].id)
    : undefined;
  const rangeLabel = firstDate && lastDate ? formatDateRange(firstDate, lastDate) : null;
  return (
    <section
      id={`week-${week}`}
      data-week-list
      tabIndex={-1}
      aria-labelledby={`week-${week}-title`}
      className={`flex flex-col rounded-lg border outline-none mix-bg-foreground/[0.03] focus-visible:ring-2 focus-visible:ring-ring ${WEEK_SCROLL_MARGIN}`}
    >
      <header className="px-4 pb-3 pt-3.5">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
          <h4 id={`week-${week}-title`} className="flex-shrink-0 text-sm font-semibold lab-ink">
            Week {week}
          </h4>
          {rangeLabel && (
            <span className="flex-shrink-0 text-xs font-medium tabular-nums text-muted-foreground">
              {rangeLabel}
            </span>
          )}
          {/* The week's focus is a name: it wraps instead of ending in an ellipsis. */}
          <span
            data-week-focus
            className="min-w-0 flex-1 basis-[6rem] break-words text-[13px] font-medium leading-snug mix-text-foreground/[0.74]"
            title={focus || undefined}
          >
            {focus}
          </span>
          <span
            className={`flex-shrink-0 text-xs font-semibold tabular-nums ${full ? 'text-foreground' : 'text-muted-foreground'}`}
          >
            {count}/{WEEK_CAP}
            {full && <span className="sr-only"> (full)</span>}
          </span>
        </div>
        <div className="mt-2 flex items-center gap-3">
          <div
            aria-hidden="true"
            className="h-1.5 flex-1 overflow-hidden rounded-full mix-bg-foreground/10"
          >
            <div
              className="h-full rounded-full bg-primary transition-all duration-500 motion-reduce:transition-none"
              style={{ width: `${Math.min(100, (count / WEEK_CAP) * 100)}%` }}
            />
          </div>
          {questions.length > 0 && (
            <span className="flex-shrink-0 text-xs font-medium tabular-nums text-muted-foreground">
              {doneCount}/{questions.length} complete
            </span>
          )}
        </div>
      </header>

      {questions.length === 0 ? (
        <div className="px-4 pb-4">
          <p className="text-[13px] font-medium mix-text-foreground/[0.74]">
            No questions in this week yet.
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1">
            <button
              type="button"
              onClick={() => onOrganize()}
              className="todo-focus rounded text-xs font-semibold lab-ink hover:underline"
            >
              Open the organizer
            </button>
            {canFill && (
              <button
                type="button"
                onClick={() => onFill(week)}
                className="todo-focus rounded text-xs font-semibold text-muted-foreground hover:text-foreground hover:underline"
              >
                Fill with suggestions
              </button>
            )}
          </div>
        </div>
      ) : visibleQuestions.length === 0 ? (
        <p className="px-4 pb-4 text-sm text-muted-foreground">
          {filter === 'done'
            ? 'No completed questions yet.'
            : 'All questions in this week are complete.'}
        </p>
      ) : (
        <ul className="px-1.5 pb-1.5">
          {visibleQuestions.map((t) => (
            <QuestionRow
              key={t.id}
              topic={t}
              week={week}
              counts={counts}
              scheduledDate={questionDates?.get(t.id)}
              todayKey={todayKey}
              onOpen={onOpen}
              onMove={onMove}
              onSkipDay={onSkipDay}
              progress={progress}
            />
          ))}
        </ul>
      )}
      {!full && (
        <div className="px-4 pb-3">
          <button
            type="button"
            disabled={!canEdit}
            onClick={() => onAdd(week)}
            aria-label={`Add questions to Week ${week}`}
            className="todo-btn todo-btn-quiet min-h-[44px]"
          >
            <Icon name="PlusIcon" size={14} />
            Add questions
          </button>
        </div>
      )}
    </section>
  );
}

/**
 * The Wiki's week-wise view: the plan in blocks of four weeks, each week a card with a move select on every question,
 * and the questions in no week in a collapsible pool at the end. The organizer (?organize=1) is the drag-and-drop
 * board for the same plan; the wizard plans it from a few answers.
 */
export default function WeekPlanView({
  topics,
  weekPlan,
  onOpen,
  onBeforeOrganize,
}: {
  topics: DSATopic[];
  weekPlan: WeekPlanApi;
  onOpen: (id: string) => void;
  /** Called as the organizer opens (this view is replaced by it): the lab remembers the scroll position and the button. */
  onBeforeOrganize?: (trigger: OrganizeTrigger) => void;
}) {
  const { update } = useUrlState();
  const progress = useLabProgress('dsa');
  const [filter, setFilter] = useState<ChecklistFilter>('all');
  const visibleFilter = progress.loaded && !progress.loadFailed ? filter : 'all';
  const [poolOpen, setPoolOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [addWeek, setAddWeek] = useState<number | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [barShown, setBarShown] = useState(false);
  const [paneWidth, setPaneWidth] = useState(0);
  const headerRef = useRef<HTMLElement>(null);
  const { plan } = weekPlan;

  const byId = useMemo(() => new Map(topics.map((t) => [t.id, t])), [topics]);
  const profileId = weekPlan.activeProfile?.id ?? null;
  const scheduleTick = useSyncExternalStore(
    subscribeWeekSchedule,
    () => JSON.stringify(readWeekSchedule(profileId)),
    () => ''
  );
  const schedule: DsaWeekSchedule = useMemo(
    () => readWeekSchedule(profileId),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [profileId, scheduleTick]
  );
  const todayKey = todayDateKey();

  const knownIds = useMemo(() => new Set(topics.map((t) => t.id)), [topics]);
  const orderedIds = useMemo(() => orderedPlanTopicIds(plan, knownIds), [plan, knownIds]);
  const questionDates = useMemo(
    () => computeQuestionDates(orderedIds, schedule),
    [orderedIds, schedule]
  );

  // Keep today's scheduled question snapshot + native OS alarm in sync with the active schedule.
  useEffect(() => {
    const todayId =
      orderedIds.find((id) => questionDates.get(id) === todayKey) ?? orderedIds[0] ?? null;
    const todayTopic = todayId ? byId.get(todayId) : undefined;
    if (!todayTopic) {
      saveTodayPlanSnapshot(null);
      void syncDsaPlanNotification(null);
      return;
    }
    const targetDate = questionDates.get(todayTopic.id) ?? todayKey;
    saveTodayPlanSnapshot({
      dateKey: targetDate,
      topicId: todayTopic.id,
      topicName: todayTopic.name,
      profileId,
    });
    const [hh, mm] = schedule.notifyTime.split(':').map(Number);
    const [y, m, d] = targetDate.split('-').map(Number);
    const at = new Date(y, m - 1, d, hh, mm, 0, 0);
    if (at.getTime() <= Date.now() + 1000) {
      at.setDate(at.getDate() + 1);
    }
    void syncDsaPlanNotification({
      enabled: schedule.notifyEnabled,
      at,
      dateKey: targetDate,
      topicId: todayTopic.id,
      topicName: todayTopic.name,
      profileId,
    });
  }, [
    orderedIds,
    questionDates,
    todayKey,
    byId,
    profileId,
    schedule.notifyEnabled,
    schedule.notifyTime,
  ]);

  const updateSchedule = (next: DsaWeekSchedule) => {
    writeWeekSchedule(profileId, next);
  };

  const handleSkipDay = (dateKey: string) => {
    const next = skipDateInSchedule(schedule, dateKey);
    updateSchedule(next);
    toast.success(`Skipped ${formatDateShort(dateKey)} — pushed remaining dates 1 day ahead.`, {
      action: {
        label: 'Undo',
        onClick: () => updateSchedule(unskipDateInSchedule(next, dateKey)),
      },
    });
  };

  const handleTestNotification = () => {
    const targetId = orderedIds.find((id) => questionDates.get(id) === todayKey) ?? orderedIds[0];
    const targetTopic = targetId ? byId.get(targetId) : undefined;
    if (!targetTopic) {
      toast.info('Add at least one question to your plan to test notifications.');
      return;
    }
    const dateKey = questionDates.get(targetTopic.id) ?? todayKey;
    const alert = { dateKey, topicId: targetTopic.id, topicName: targetTopic.name, profileId };
    triggerDsaPlanAlert(alert);
    void sendDsaPlanNativeTest(alert);
  };
  const counts = weekCounts(plan);
  const weeks = Array.from({ length: plan.weeks }, (_, i) => i + 1);
  const lists = weeks.map((w) =>
    weekPlan
      .weekQuestions(w)
      .map((id) => byId.get(id))
      .filter((t): t is DSATopic => !!t)
  );
  const canEdit = weekPlan.loaded && !weekPlan.loadError && !weekPlan.switching;
  const plannedIds = lists.flat().map((t) => t.id);
  const doneTotal = progress.countDone(plannedIds);
  const progressReady = progress.loaded && !progress.loadFailed;
  const completionPercent = plannedIds.length ? Math.min(100, Math.round(doneTotal / plannedIds.length * 100)) : 0;
  const pool = weekPlan.queue.map((id) => byId.get(id)).filter((t): t is DSATopic => !!t);
  const poolGroups = patternGroups(pool);
  const planName =
    weekPlan.activeProfile?.name ?? (weekPlan.isCustom ? 'My plan' : 'Suggested plan');

  // The sticky toolbar shows once the header (and its buttons) has scrolled out of the lab's content pane.
  useEffect(() => {
    const el = headerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      ([entry]) => {
        const top = entry.rootBounds?.top ?? 0;
        setBarShown(!entry.isIntersecting && entry.boundingClientRect.bottom <= top + 1);
      },
      { root: el.closest('.lab-main'), rootMargin: '-56px 0px 0px 0px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // The lab's content pane is only 400-650px wide on a small laptop with both side panels open: the toolbar adapts to it.
  useEffect(() => {
    const pane = headerRef.current?.closest<HTMLElement>('.lab-main');
    if (!pane || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setPaneWidth(pane.clientWidth));
    ro.observe(pane);
    return () => ro.disconnect();
  }, []);

  // Move toasts offer Undo for that move only: once the plan changes again (another move, an undo, a plan switch) they go away.
  const undoToasts = useRef(new Map<number, number>()); // toast id -> plan version right after its move
  useEffect(() => {
    const version = weekPlan.getVersion();
    for (const [id, at] of undoToasts.current) {
      if (at === version) continue;
      toast.dismiss(id);
      undoToasts.current.delete(id);
    }
  });

  const openOrganizer = (trigger: OrganizeTrigger = 'header') => {
    onBeforeOrganize?.(trigger);
    update({ organize: 1 });
  };
  const openWizard = () => setWizardOpen(true);

  const jumpTo = (w: number) => {
    const el = document.getElementById(`week-${w}`);
    if (!el) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
    el.focus({ preventScroll: true });
  };

  const moveTo = (t: DSATopic, week: number | null, from: HTMLElement) => {
    // The row leaves this list, taking the focused select with it: keep keyboard focus on the list it left.
    const list = from.closest<HTMLElement>('[data-week-list]');
    const message = weekPlan.move(t.id, week);
    if (message) {
      toast.error(message);
      return;
    }
    // The hook has one undo stack, so this Undo only counts while this move is still the latest change (see the effect above).
    const version = weekPlan.getVersion();
    let id = -1;
    id = toast.info(
      week ? `${t.name} moved to Week ${week}.` : `${t.name} removed from this plan.`,
      {
        action: {
          label: 'Undo',
          onClick: () => {
            undoToasts.current.delete(id);
            if (weekPlan.getVersion() === version) weekPlan.undo();
          },
        },
      }
    );
    if (id >= 0) undoToasts.current.set(id, version);
    requestAnimationFrame(() => list?.focus({ preventScroll: true }));
  };

  const fill = (w: number) => {
    const message = weekPlan.fillWeek(w);
    if (message) {
      toast.error(message);
      return;
    }
    // The "Fill with suggestions" button is gone once the week has questions: keep keyboard focus on the week.
    requestAnimationFrame(() =>
      document.getElementById(`week-${w}`)?.focus({ preventScroll: true })
    );
  };

  const addQuestion = (topic: DSATopic): string | null => {
    if (!canEdit || addWeek === null) return 'Wait for the plan to finish loading.';
    if (weekPlan.weekOf(topic.id) !== null) return 'This question is already in your plan.';
    return weekPlan.move(topic.id, addWeek);
  };

  const addAnotherWeek = () => {
    const message = weekPlan.addWeek();
    if (message) toast.error(message);
    else requestAnimationFrame(() => jumpTo(plan.weeks + 1));
  };

  const actions = {
    weekPlan,
    counts,
    onJump: jumpTo,
    onOrganize: openOrganizer,
    onAIOrganize: openWizard,
  };

  return (
    <div className="dsa-plan-page relative">
      {/* Slim sticky toolbar with the plan's key actions, shown once the header has scrolled away. The wrapper has no
          height, so it never pushes the weeks down; its glass strip floats over them as they scroll under it. */}
      <div className="sticky top-[3.5rem] z-20 -mx-5 h-0 sm:-mx-8 md:top-0">
        <div
          inert={!barShown ? true : undefined}
          className={`dsa-glass-bar absolute inset-x-0 top-0 transition-[opacity,transform,visibility] duration-200 motion-reduce:transition-none ${
            barShown ? 'visible translate-y-0 opacity-100' : 'invisible -translate-y-1 opacity-0'
          }`}
        >
          <div className="flex items-center gap-2 px-5 py-2 sm:px-8">
            <p
              title={`My Plan · ${planName}`}
              className={`min-w-0 flex-1 truncate text-[13px] font-medium mix-text-foreground/[0.74] ${paneWidth > 0 && paneWidth < TOOLBAR_MENU_MIN ? 'hidden' : ''}`}
            >
              <span className="font-semibold text-foreground">My Plan</span> · {planName}
            </p>
            <PlanActions {...actions} compact hidden={!barShown} paneWidth={paneWidth} />
          </div>
        </div>
      </div>

      {/* Plan overview, checklist navigation and optional schedule settings. */}
      <header
        ref={headerRef}
        className="rounded-xl border border-border bg-card p-4 sm:p-[1.5rem]"
      >
        <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
          <div className="min-w-0 flex-1 basis-[15rem]">
            <div className="flex flex-wrap items-baseline gap-x-2.5">
              <h2 className="text-lg font-semibold leading-snug tracking-tight text-foreground">
                My Plan
              </h2>
              <span role="status" className="text-xs font-medium text-muted-foreground">
                {weekPlan.switching ? 'Updating plans…' : weekPlan.saving ? 'Saving changes…' : ''}
              </span>
            </div>
            <p className="mt-1 break-words text-xl font-semibold tracking-tight text-foreground">
              {!weekPlan.loaded
                ? 'Loading your plan…'
                : weekPlan.loadError && !weekPlan.activeProfile
                  ? 'Suggested plan preview'
                  : planName}
            </p>
            {weekPlan.loaded && (
              <p className="mt-0.5 text-sm text-muted-foreground">
                {plan.weeks} {plan.weeks === 1 ? 'week' : 'weeks'}
                {plan.sprintWeeks ? ` · ${plan.sprintWeeks}-week sprints` : ''}
              </p>
            )}
            {weekPlan.hiddenCount > 0 && (
              <p className="mt-0.5 text-[13px] font-medium mix-text-foreground/[0.74]">
                {weekPlan.hiddenCount} saved{' '}
                {weekPlan.hiddenCount === 1 ? 'question is' : 'questions are'} not in the
                lab&rsquo;s question list right now. They stay in your plan and still count toward
                each week&rsquo;s limit of {WEEK_CAP}.
              </p>
            )}
          </div>
          <PlanActions {...actions} />
        </div>

        <div className="mt-5 rounded-xl border border-border p-3.5 sm:p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-muted-foreground">Your progress</p>
              <p className="mt-1 text-sm text-foreground">
                {progressReady ? (
                  <><span className="text-2xl font-semibold tabular-nums">{doneTotal}</span> of {plannedIds.length} questions complete</>
                ) : progress.loadFailed ? 'Progress unavailable' : 'Loading checklist progress…'}
              </p>
            </div>
            {progressReady && <span className="shrink-0 text-lg font-semibold tabular-nums lab-ink">{completionPercent}%</span>}
            {progress.loadFailed && (
              <button type="button" onClick={progress.retry} className="todo-btn todo-btn-secondary min-h-[44px]">
                Retry progress
              </button>
            )}
          </div>
          {progressReady && (
            <div role="progressbar" aria-label="Questions complete" aria-valuemin={0} aria-valuemax={100} aria-valuenow={completionPercent} className="mt-3 h-2 overflow-hidden rounded-full mix-bg-foreground/[0.08]">
              <div className="h-full rounded-full bg-primary transition-[width] motion-reduce:transition-none" style={{ width: `${completionPercent}%` }} />
            </div>
          )}
          <p className="mt-2 text-xs text-muted-foreground">Completion syncs across your DSA plans.</p>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div role="group" aria-label="Filter checklist" className="todo-segmented todo-segmented-quiet flex w-full sm:w-auto">
            {(Object.keys(CHECKLIST_FILTERS) as ChecklistFilter[]).map((value) => (
              <button key={value} type="button" aria-pressed={visibleFilter === value} disabled={!progressReady} onClick={() => setFilter(value)} className="todo-segment min-h-[44px] flex-1 whitespace-nowrap">
                {CHECKLIST_FILTERS[value]}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <JumpSelect weeks={plan.weeks} sprint={plan.sprintWeeks} counts={counts} onJump={jumpTo} />
          </div>
        </div>

        <div className="mt-3 border-t pt-2">
          <button
            type="button"
            aria-expanded={toolsOpen}
            aria-controls="my-plan-tools"
            onClick={() => setToolsOpen((value) => !value)}
            className="todo-btn todo-btn-quiet flex min-h-[44px] w-full justify-between"
          >
            <span className="flex items-center gap-2"><Icon name="BellAlertIcon" size={16} /> Schedule &amp; reminders</span>
            <Icon name={toolsOpen ? 'ChevronUpIcon' : 'ChevronDownIcon'} size={16} />
          </button>
          <div id="my-plan-tools" hidden={!toolsOpen}>
            <p className="mt-3 text-xs text-muted-foreground">
              Settings apply on this device only.
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
              <label className="flex items-center gap-2 font-medium text-muted-foreground">
                <span>Start date</span>
                <input
                  type="date"
                  value={schedule.startDate}
                  onChange={(e) => {
                    if (e.target.value) updateSchedule({ ...schedule, startDate: e.target.value });
                  }}
                  className="todo-input todo-input-quiet min-h-[44px] w-auto max-w-full px-2 text-sm text-foreground"
                />
              </label>
              <label className="flex min-h-[44px] cursor-pointer items-center gap-2 font-medium text-muted-foreground">
                <input
                  type="checkbox"
                  checked={schedule.notifyEnabled}
                  onChange={(e) => updateSchedule({ ...schedule, notifyEnabled: e.target.checked })}
                  className="h-5 w-5 rounded-full border-border accent-primary"
                />
                <span>Daily reminder</span>
              </label>
              {schedule.notifyEnabled && (
                <input
                  type="time"
                  aria-label="Daily reminder time"
                  value={schedule.notifyTime}
                  onChange={(e) => {
                    if (e.target.value) updateSchedule({ ...schedule, notifyTime: e.target.value });
                  }}
                  className="todo-input todo-input-quiet min-h-[44px] w-auto max-w-full px-2 text-sm text-foreground"
                />
              )}
              <button
                type="button"
                onClick={handleTestNotification}
                className="todo-btn todo-btn-quiet min-h-[44px] px-2.5 text-xs"
                title="Preview today's reminder notification with Do today / Skip (+1 day)"
              >
                <Icon name="BellAlertIcon" size={13} />
                Test notification
              </button>
              {schedule.skippedDates.length > 0 && (
                <span className="ml-auto flex items-center gap-2 text-muted-foreground">
                  <span className="tabular-nums">
                    {schedule.skippedDates.length}{' '}
                    {schedule.skippedDates.length === 1 ? 'day' : 'days'} skipped
                  </span>
                  <button
                    type="button"
                    onClick={() => updateSchedule({ ...schedule, skippedDates: [] })}
                    className="todo-focus rounded font-semibold lab-ink hover:underline"
                  >
                    Reset
                  </button>
                </span>
              )}
            </div>
          </div>
        </div>
      </header>

      {weekPlan.temporaryStorage && (
        <div role="status" className="mt-4 rounded-lg border border-border bg-card px-4 py-3 text-sm text-foreground">
          <strong>Temporary SQLite storage.</strong> Plans can be edited using this server’s SQLite copy. Cloud sync is pending or unavailable; a Vercel restart or another instance may not have these changes.
        </div>
      )}

      {weekPlan.error && (
        <div role="alert" className="todo-alert todo-alert-error mt-3 flex-wrap items-center">
          <Icon name="ExclamationTriangleIcon" size={16} className="mt-px flex-shrink-0" />
          <p className="min-w-0 flex-1">{weekPlan.error}</p>
          {weekPlan.loadError && (
            <button
              type="button"
              onClick={() => void weekPlan.retryLoad()}
              className="todo-btn todo-btn-secondary min-h-[44px] flex-shrink-0 px-3"
            >
              Try again
            </button>
          )}
          <button
            type="button"
            onClick={weekPlan.clearError}
            aria-label="Dismiss"
            title="Dismiss"
            className="todo-focus -my-0.5 flex-shrink-0 rounded p-0.5 transition-smooth hover:mix-bg-foreground/[0.08]"
          >
            <Icon name="XMarkIcon" size={14} />
          </button>
        </div>
      )}

      {topics.length === 0 ? (
        <div
          aria-hidden="true"
          className="mt-[2rem] grid grid-cols-[repeat(auto-fill,minmax(min(20rem,100%),1fr))] gap-[1.25rem]"
        >
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-[9rem] rounded-lg mix-bg-foreground/[0.05] motion-safe:animate-pulse"
            />
          ))}
        </div>
      ) : (
        <div className="mt-[2rem] space-y-[2rem]">
          {Array.from({ length: blockCount(plan.weeks, plan.sprintWeeks) }, (_, b) => {
            const blockList = blockWeeks(b, plan.weeks, plan.sprintWeeks);
            const ids = blockList.flatMap((w) => lists[w - 1].map((t) => t.id));
            const cap = blockList.length * WEEK_CAP;
            const done = progress.countDone(ids);
            return (
              <section
                key={b}
                aria-labelledby={`week-block-${b}`}
                className={`space-y-4 ${b > 0 ? 'border-t pt-[2rem]' : ''}`}
              >
                {/* Block header: accent dot, "WEEKS 1–4", how full and how done, and a short progress line right beside it */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 flex-shrink-0 rounded-full bg-primary"
                  />
                  <h3 id={`week-block-${b}`} className="dsa-caption text-foreground">
                    {blockLabel(b, plan.weeks, plan.sprintWeeks)}
                  </h3>
                  <span className="text-xs font-medium tabular-nums mix-text-foreground/[0.74]">
                    {ids.length} of {cap} planned · {done} done
                  </span>
                  <div
                    className="h-1.5 w-[9rem] max-w-full flex-shrink-0 overflow-hidden rounded-full mix-bg-foreground/10"
                    role="progressbar"
                    aria-label={`${blockLabel(b, plan.weeks, plan.sprintWeeks)}: ${done} of ${ids.length} done`}
                    aria-valuemin={0}
                    aria-valuemax={Math.max(ids.length, 1)}
                    aria-valuenow={done}
                  >
                    <div
                      className="h-full rounded-full bg-primary transition-all duration-500 motion-reduce:transition-none"
                      style={{ width: `${ids.length ? (done / ids.length) * 100 : 0}%` }}
                    />
                  </div>
                </div>
                {/* Columns follow the pane's width (the sidebars take a varying share of the window): two side by side when they fit. */}
                <div className="grid grid-cols-[repeat(auto-fill,minmax(min(20rem,100%),1fr))] gap-[1.25rem]">
                  {blockList.map((w) => (
                    <WeekCard
                      key={w}
                      week={w}
                      label={plan.labels[String(w)] ?? ''}
                      questions={lists[w - 1]}
                      count={counts[w - 1] ?? 0}
                      counts={counts}
                      doneCount={progress.countDone(lists[w - 1].map((t) => t.id))}
                      filter={visibleFilter}
                      progress={progress}
                      canFill={lists[w - 1].length === 0 && pool.length > 0}
                      questionDates={questionDates}
                      todayKey={todayKey}
                      onOpen={onOpen}
                      onMove={moveTo}
                      onFill={fill}
                      onAdd={setAddWeek}
                      canEdit={canEdit}
                      onOrganize={() => openOrganizer(barShown ? 'toolbar' : 'header')}
                      onSkipDay={handleSkipDay}
                    />
                  ))}
                </div>
              </section>
            );
          })}

          <button
            type="button"
            onClick={addAnotherWeek}
            disabled={!canEdit || plan.weeks >= MAX_WEEKS}
            className="todo-btn todo-btn-secondary min-h-[44px]"
          >
            <Icon name="PlusIcon" size={14} />
            Add week
          </button>

          {/* Questions in no week, grouped by pattern in learning order */}
          {pool.length > 0 && (
            <section
              data-week-list
              tabIndex={-1}
              aria-labelledby="week-pool-title"
              className="rounded-lg border outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <h3 id="week-pool-title">
                <button
                  type="button"
                  onClick={() => setPoolOpen((o) => !o)}
                  aria-expanded={poolOpen}
                  aria-controls="week-pool"
                  className="todo-focus flex w-full flex-wrap items-center gap-x-2.5 gap-y-1 rounded-lg px-4 py-3.5 text-left transition-smooth hover:mix-bg-foreground/[0.04]"
                >
                  <Icon
                    name={poolOpen ? 'ChevronDownIcon' : 'ChevronRightIcon'}
                    size={14}
                    className="flex-shrink-0 text-muted-foreground"
                  />
                  <span className="dsa-caption text-foreground">
                    {plan.sprintWeeks ? 'Backlog' : 'Not in a week'}
                  </span>
                  <span className="text-xs font-medium tabular-nums mix-text-foreground/[0.74]">
                    {pool.length} {pool.length === 1 ? 'question' : 'questions'}
                  </span>
                  <span className="ml-auto hidden text-[13px] font-medium mix-text-foreground/[0.74] sm:inline">
                    {plan.sprintWeeks
                      ? 'Pull questions into a sprint when you have room'
                      : 'Optional: pull any of them into a week'}
                  </span>
                </button>
              </h3>
              {poolOpen && (
                <div id="week-pool" className="border-t px-1.5 pb-2">
                  {poolGroups.map((group) => (
                    <div key={group.key}>
                      <p className="dsa-caption px-2.5 pb-1 pt-4 mix-text-foreground/[0.74]">
                        {group.name} <span className="tabular-nums">· {group.ids.length}</span>
                      </p>
                      <ul>
                        {group.ids.map((id) => {
                          const t = byId.get(id);
                          return t ? (
                            <QuestionRow
                              key={id}
                              topic={t}
                              week={null}
                              counts={counts}
                              onOpen={onOpen}
                              onMove={moveTo}
                            />
                          ) : null;
                        })}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {addWeek !== null && (
        <AddQuestionDialog
          week={addWeek}
          count={counts[addWeek - 1] ?? 0}
          plan={plan}
          topics={topics}
          onAdd={addQuestion}
          onClose={() => setAddWeek(null)}
        />
      )}

      <AutoOrganizerWizard
        isOpen={wizardOpen}
        onClose={() => setWizardOpen(false)}
        topics={topics}
        weekPlan={weekPlan}
      />
    </div>
  );
}
