'use client';

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from 'react';
import Icon from '@/components/ui/AppIcon';
import Popover from '@/components/ui/Popover';
import { useUrlState } from '@/lib/navigation/urlState';
import { toast } from '@/lib/ui/toast';
import { useLabProgress, type LabProgressApi } from '@/modules/labs/common/useLabProgress';
import { sendDsaPlanNativeTest, syncDsaPlanNotification } from '@/lib/reminders/nativeReminders';
import AutoOrganizerWizard from './AutoOrganizerWizard';
import PlanProfileMenu, { type PlanProfileMenuHandle } from './PlanProfileMenu';
import AddQuestionDialog from './plan/AddQuestionDialog';
import { Switch } from '@/modules/labs/guided/Switch';
import { downloadPlanCsv } from './plan/exportPlanCsv';
import type { DSATopic } from './types';
import { difficultyDotClass, menuItemClass, menuPopoverClass, menuSeparatorClass } from './ui';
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

/** Content-pane width (px) below which the sticky toolbar's buttons drop their labels. */
const TOOLBAR_LABELS_MIN = 760;
const CHECKLIST_FILTERS = { all: 'All', remaining: 'To do', done: 'Done' } as const;
type ChecklistFilter = keyof typeof CHECKLIST_FILTERS;

/** A small pill picker on each question: "Week 3 · 5/7" for every week (a full one can't be picked unless it is the question's own), then "Not in a week". */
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
      title="Move to another week"
      {...select}
      className="todo-focus h-9 w-auto min-w-0 max-w-[6.5rem] cursor-pointer appearance-auto sm:max-w-[7.5rem] rounded-full border-0 py-0 pl-2.5 pr-1.5 text-xs font-medium tabular-nums text-muted-foreground transition-colors mix-bg-foreground/[0.05] hover:mix-bg-foreground/[0.09] hover:text-foreground sm:h-8"
    >
      {counts.map((count, i) => {
        const w = i + 1;
        const full = w !== week && count >= WEEK_CAP;
        return (
          <option key={w} value={w} disabled={full}>
            {`Week ${w}${full ? ' (full)' : ''}`}
          </option>
        );
      })}
      <option value={0}>{week === null ? 'Not in a week' : 'Remove from plan'}</option>
    </select>
  );
}

/**
 * One question, laid out like an iOS list row: a round tick, the name (opens it), one quiet line of details (difficulty
 * dot, pattern, LeetCode number, scheduled day) and the week picker at the end. "Skip day" shows on today's question,
 * and on any other dated row while it is hovered or focused.
 */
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
  const lc = lcNumber(topic.brief);
  return (
    <li className="group flex min-w-0 items-start gap-1 rounded-lg py-1.5 pl-1 pr-2 transition-colors hover:mix-bg-foreground/[0.03]">
      {progress && (
        <label className="relative flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring">
          <input
            type="checkbox"
            aria-label={`Complete ${topic.name}`}
            aria-busy={pending}
            checked={checked}
            disabled={!progress.loaded || progress.loadFailed || pending}
            onChange={() => void progress.toggle(topic.id)}
            className="peer sr-only"
          />
          <span
            aria-hidden="true"
            className="flex h-[1.375rem] w-[1.375rem] items-center justify-center rounded-full border-[1.5px] mix-border-foreground/[0.35] text-transparent transition-[background-color,border-color,transform] duration-200 group-hover:mix-border-foreground/[0.55] peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-foreground peer-active:scale-90 peer-disabled:opacity-50 motion-reduce:transition-none"
          >
            <Icon name="CheckIcon" size={13} />
          </span>
        </label>
      )}
      <div className={`min-w-0 flex-1 py-1.5 ${progress ? '' : 'pl-2'}`}>
        <button
          type="button"
          onClick={() => onOpen(topic.id)}
          className={`todo-focus dsa-heading block max-w-full rounded text-left text-[0.9375rem] font-medium leading-snug transition-colors hover:lab-ink [overflow-wrap:anywhere] ${
            checked ? 'text-muted-foreground line-through decoration-1' : 'text-foreground'
          }`}
        >
          {topic.name}
        </button>
        <p className="mt-0.5 break-words text-[13px] leading-snug text-muted-foreground">
          {topic.category}
        </p>
        <p className="mt-1 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 text-xs leading-snug text-muted-foreground">
          {topic.difficulty && (
            <span className="inline-flex items-center gap-1">
              <span
                aria-hidden
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${difficultyDotClass(topic.difficulty)}`}
              />
              {topic.difficulty}
            </span>
          )}
          {lc !== null && (
            <span className="tabular-nums">
              <span className="sr-only">LeetCode </span>#{lc}
            </span>
          )}
          {scheduledDate && (
            <span
              title={`Scheduled for ${scheduledDate}`}
              className={`inline-flex items-center gap-1 tabular-nums ${isToday ? 'font-semibold lab-ink' : ''}`}
            >
              <Icon name="CalendarIcon" size={12} aria-hidden />
              {formatDateLabel(scheduledDate, todayKey)}
            </span>
          )}
          {scheduledDate && onSkipDay && (
            <button
              type="button"
              onClick={() => onSkipDay(scheduledDate)}
              title={`Skip ${formatDateShort(scheduledDate)} and move the remaining days 1 day later`}
              className={`todo-focus -my-1 rounded px-1 py-1 font-medium lab-ink transition-opacity hover:underline ${
                isToday
                  ? ''
                  : 'max-sm:hidden sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100'
              }`}
            >
              Skip day
            </button>
          )}
        </p>
        {saveError && (
          <p role="alert" className="mt-1 break-words text-xs text-error">
            {saveError}
          </p>
        )}
      </div>
      <div className="shrink-0 pt-1.5 sm:pt-2">
        <WeekSelect topic={topic} week={week} counts={counts} onMove={onMove} />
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

/**
 * The plan's controls: Organize and AI organize side by side, and a More menu (New plan, Your plans, Export CSV).
 * `compact` is the sticky toolbar's version: Jump to week first, and icon-only buttons when the pane is narrow.
 */
function PlanActions({
  weekPlan,
  counts,
  compact = false,
  paneWidth = 0,
  onJump,
  onOrganize,
  onAIOrganize,
  onExport,
  onNewPlan,
  onOpenPlans,
}: {
  weekPlan: WeekPlanApi;
  counts: number[];
  compact?: boolean;
  /** Width of the lab's content pane (0 = not measured yet). The compact toolbar sheds its labels to fit it. */
  paneWidth?: number;
  onJump: (week: number) => void;
  onOrganize: (trigger: OrganizeTrigger) => void;
  onAIOrganize: () => void;
  onExport: () => void;
  onNewPlan: () => void;
  onOpenPlans: () => void;
}) {
  const { weeks, sprintWeeks } = weekPlan.plan;
  const [moreOpen, setMoreOpen] = useState(false);
  const moreBtn = useRef<HTMLButtonElement>(null);
  const iconOnly = compact && paneWidth > 0 && paneWidth < TOOLBAR_LABELS_MIN;
  const editable = weekPlan.loaded && !weekPlan.loadError && !weekPlan.switching;
  const run = (fn: () => void) => {
    setMoreOpen(false);
    requestAnimationFrame(fn);
  };
  const height = compact ? 'h-9' : 'min-h-[44px]';
  return (
    <div className={`flex min-w-0 items-center gap-2 ${compact ? 'ml-auto shrink-0' : ''}`}>
      {compact && <JumpSelect weeks={weeks} sprint={sprintWeeks} counts={counts} onJump={onJump} />}
      <button
        type="button"
        onClick={() => onOrganize(compact ? 'toolbar' : 'header')}
        data-organize-trigger={compact ? 'toolbar' : 'header'}
        className={`todo-btn todo-btn-secondary ${height} ${compact ? '' : 'flex-1 sm:flex-none'}`}
        title="Drag questions between weeks, add and reorder weeks"
        aria-label={iconOnly ? 'Organize' : undefined}
      >
        <Icon name="ViewColumnsIcon" size={15} />
        {!iconOnly && <span>Organize</span>}
      </button>
      <button
        type="button"
        onClick={onAIOrganize}
        className={`todo-btn todo-btn-secondary ${height} ${compact ? '' : 'flex-1 sm:flex-none'}`}
        title="Answer a few questions and let AI plan your weeks"
        aria-label={iconOnly ? 'AI organize' : undefined}
      >
        <Icon name="SparklesIcon" size={15} className="lab-ink" />
        {!iconOnly && <span>AI organize</span>}
      </button>
      <button
        ref={moreBtn}
        type="button"
        aria-haspopup="menu"
        aria-expanded={moreOpen}
        aria-label="More plan actions"
        title="More"
        onClick={() => setMoreOpen((o) => !o)}
        className={`todo-btn todo-btn-quiet ${compact ? 'h-9 w-9' : 'h-11 w-11'} shrink-0 rounded-full px-0`}
      >
        <Icon name="EllipsisHorizontalIcon" size={18} />
      </button>
      <Popover
        open={moreOpen}
        anchorRef={moreBtn}
        onClose={() => setMoreOpen(false)}
        role="menu"
        label="Plan actions"
        className={`${menuPopoverClass} min-w-[13.5rem]`}
      >
        <button
          type="button"
          role="menuitem"
          disabled={!editable}
          onClick={() => run(onNewPlan)}
          className={`${menuItemClass} items-center text-foreground`}
        >
          <Icon name="PlusIcon" size={16} className="text-muted-foreground" />
          New plan
        </button>
        <button
          type="button"
          role="menuitem"
          onClick={() => run(onOpenPlans)}
          className={`${menuItemClass} items-center text-foreground`}
        >
          <Icon name="RectangleStackIcon" size={16} className="text-muted-foreground" />
          Your plans
        </button>
        <div role="separator" className={menuSeparatorClass} />
        <button
          type="button"
          role="menuitem"
          onClick={() => run(onExport)}
          className={`${menuItemClass} items-center text-foreground`}
        >
          <Icon name="ArrowDownTrayIcon" size={16} className="text-muted-foreground" />
          Export as CSV
        </button>
      </Popover>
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
      className={`lab-edge flex flex-col rounded-2xl bg-card outline-none focus-visible:ring-2 focus-visible:ring-ring ${WEEK_SCROLL_MARGIN}`}
    >
      <header className="px-4 pb-2 pt-4">
        <div className="flex min-w-0 items-baseline justify-between gap-3">
          <h4 id={`week-${week}-title`} className="flex min-w-0 items-baseline gap-2">
            <span className="shrink-0 text-base font-semibold text-foreground">Week {week}</span>
            {rangeLabel && (
              <span className="text-[13px] font-normal tabular-nums text-muted-foreground">
                {rangeLabel}
              </span>
            )}
          </h4>
          <span
            title={`${count} of ${WEEK_CAP} slots used`}
            className={`shrink-0 text-xs font-medium tabular-nums ${full ? 'text-foreground' : 'text-muted-foreground'}`}
          >
            {count}/{WEEK_CAP}
            {full && <span className="sr-only"> (full)</span>}
          </span>
        </div>
        {/* The week's focus is a name: it wraps instead of ending in an ellipsis. */}
        {focus && (
          <p
            data-week-focus
            className="mt-0.5 break-words text-[13px] leading-snug text-muted-foreground"
          >
            {focus}
          </p>
        )}
        {questions.length > 0 && (
          <div className="mt-3 flex items-center gap-3">
            <div
              role="progressbar"
              aria-label={`Week ${week}: ${doneCount} of ${questions.length} done`}
              aria-valuemin={0}
              aria-valuemax={questions.length}
              aria-valuenow={doneCount}
              className="h-1 flex-1 overflow-hidden rounded-full mix-bg-foreground/[0.08]"
            >
              <div
                className="h-full rounded-full bg-primary transition-all duration-500 motion-reduce:transition-none"
                style={{ width: `${(doneCount / questions.length) * 100}%` }}
              />
            </div>
            <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
              {doneCount} of {questions.length} done
            </span>
          </div>
        )}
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
        <ul className="px-1.5 pb-1">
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
        <div className="mt-auto border-t px-2 py-1">
          <button
            type="button"
            disabled={!canEdit}
            onClick={() => onAdd(week)}
            aria-label={`Add questions to Week ${week}`}
            className="todo-focus flex min-h-[44px] w-full items-center gap-2 rounded-lg px-2.5 text-sm font-medium lab-ink transition-colors hover:mix-bg-foreground/[0.04] disabled:opacity-50"
          >
            <Icon name="PlusIcon" size={16} />
            Add questions
            <span className="ml-auto text-xs font-normal tabular-nums text-muted-foreground">
              {WEEK_CAP - count} {WEEK_CAP - count === 1 ? 'slot' : 'slots'} left
            </span>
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
  const completionPercent = plannedIds.length
    ? Math.min(100, Math.round((doneTotal / plannedIds.length) * 100))
    : 0;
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
  const plansRef = useRef<PlanProfileMenuHandle>(null);
  const exportCsv = () => {
    if (!plannedIds.length && !pool.length) {
      toast.info('This plan has no questions to export yet.');
      return;
    }
    downloadPlanCsv({
      planName,
      weeks: lists,
      // The focus each week card shows: its own label, or the patterns it covers.
      labels: Object.fromEntries(
        lists.map((list, i) => [
          String(i + 1),
          plan.labels[String(i + 1)] || weekTheme(list.map((q) => q.category)),
        ])
      ),
      unplanned: pool,
      dates: questionDates,
      isDone: progressReady ? (id) => progress.isDone(id) : null,
    });
  };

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
    onExport: exportCsv,
    onNewPlan: () => plansRef.current?.newPlan(),
    onOpenPlans: () => plansRef.current?.openPlans(),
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
            <button
              type="button"
              onClick={() => plansRef.current?.openPlans()}
              title={`Your plans · ${planName}`}
              className={`todo-focus min-w-0 flex-1 truncate rounded text-left text-sm font-semibold text-foreground ${paneWidth > 0 && paneWidth < 480 ? 'hidden' : ''}`}
            >
              {planName}
            </button>
            <PlanActions {...actions} compact paneWidth={paneWidth} />
          </div>
        </div>
      </div>

      <PlanProfileMenu ref={plansRef} weekPlan={weekPlan} hideTrigger />

      {/* Plan overview: the plan's name (opens Your plans), its actions, progress, the checklist filter and the schedule. */}
      <header ref={headerRef} className="lab-edge rounded-2xl bg-card p-4 sm:p-[1.5rem]">
        <p className="flex items-center gap-2 text-[13px] font-medium text-muted-foreground">
          My Plan
          <span role="status" className="text-xs">
            {weekPlan.switching ? 'Updating plans…' : weekPlan.saving ? 'Saving…' : ''}
          </span>
        </p>
        <div className="mt-1 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
          <div className="min-w-0 flex-1 basis-[14rem]">
            <h2 className="flex flex-wrap items-center gap-2 text-2xl font-semibold leading-tight tracking-tight text-foreground">
              {!weekPlan.loaded ? (
                'Loading your plan…'
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => plansRef.current?.openPlans()}
                    aria-haspopup="dialog"
                    title="Switch, rename or create plans"
                    className="todo-focus group inline-flex max-w-full items-center gap-2 rounded-xl border mix-border-primary/40 lab-tint lab-ink px-3 py-1.5 text-left text-lg font-semibold transition-colors hover:mix-bg-primary/[0.18]"
                  >
                    <span className="break-words [overflow-wrap:anywhere]">
                      {weekPlan.loadError && !weekPlan.activeProfile
                        ? 'Suggested plan preview'
                        : planName}
                    </span>
                    <Icon
                      name="ChevronUpDownIcon"
                      size={18}
                      className="shrink-0 opacity-80 transition-opacity group-hover:opacity-100"
                    />
                  </button>
                  <button
                    type="button"
                    disabled={!canEdit}
                    onClick={() => plansRef.current?.newPlan()}
                    title="Create and save another plan"
                    className="todo-btn todo-btn-secondary h-9 gap-1.5 px-3 text-xs font-semibold"
                  >
                    <Icon name="PlusIcon" size={14} />
                    Add plan
                  </button>
                </>
              )}
            </h2>
            {weekPlan.loaded && (
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-muted-foreground">
                <span>
                  {plan.weeks} {plan.weeks === 1 ? 'week' : 'weeks'} · {plannedIds.length}{' '}
                  {plannedIds.length === 1 ? 'question' : 'questions'}
                  {plan.sprintWeeks ? ` · ${plan.sprintWeeks}-week sprints` : ''}
                </span>
                <label className="inline-flex items-center gap-1.5 text-xs">
                  <Icon name="CalendarDaysIcon" size={14} className="text-muted-foreground" />
                  <span className="text-muted-foreground">Starts</span>
                  <input
                    type="date"
                    aria-label="Plan start date"
                    value={schedule.startDate}
                    onChange={(e) => {
                      if (e.target.value) updateSchedule({ ...schedule, startDate: e.target.value });
                    }}
                    className="todo-input todo-input-quiet h-7 w-auto cursor-pointer rounded-md px-2 text-xs font-medium text-foreground"
                  />
                </label>
              </div>
            )}
          </div>
          <div className="flex w-full sm:w-auto">
            <PlanActions {...actions} />
          </div>
        </div>

        {/* Visible plan switcher: lets users see, switch between, or create multiple plans in 1 click. */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t pt-3">
          <span className="mr-1 text-xs font-medium text-muted-foreground">Plans:</span>
          <button
            type="button"
            disabled={weekPlan.switching}
            onClick={() => void weekPlan.useSuggested()}
            aria-pressed={!weekPlan.activeProfile}
            className={`todo-focus inline-flex min-h-[32px] items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors ${
              !weekPlan.activeProfile
                ? 'border-primary/40 lab-tint lab-ink'
                : 'border-border bg-card text-muted-foreground hover:text-foreground'
            }`}
          >
            Suggested plan
          </button>
          {weekPlan.profiles.map((p) => {
            const active = weekPlan.activeProfile?.id === p.id;
            return (
              <button
                key={p.id}
                type="button"
                disabled={weekPlan.switching}
                onClick={() => void weekPlan.switchProfile(p.id)}
                aria-pressed={active}
                className={`todo-focus inline-flex min-h-[32px] max-w-[14rem] items-center gap-1.5 truncate rounded-full border px-3 text-xs font-medium transition-colors ${
                  active
                    ? 'border-primary/40 lab-tint lab-ink'
                    : 'border-border bg-card text-muted-foreground hover:text-foreground'
                }`}
              >
                <span className="truncate">{p.name}</span>
              </button>
            );
          })}
          <button
            type="button"
            disabled={!canEdit}
            onClick={() => plansRef.current?.newPlan()}
            className="todo-focus inline-flex min-h-[32px] items-center gap-1 rounded-full border border-dashed border-border px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground disabled:opacity-50"
          >
            <Icon name="PlusIcon" size={12} />
            New plan
          </button>
          {weekPlan.profiles.length > 0 && (
            <button
              type="button"
              onClick={() => plansRef.current?.openPlans()}
              className="todo-focus inline-flex min-h-[32px] items-center gap-1 rounded-full px-2 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              Manage
            </button>
          )}
        </div>
        <p className="mt-1.5 text-xs text-muted-foreground">
          {weekPlan.activeProfile
            ? `Editing “${weekPlan.activeProfile.name}” — changes save automatically. Switch plans or create a new one above.`
            : 'Viewing the default Suggested plan — switch plans above, create a new plan, or use AI organize to build a custom schedule.'}
        </p>
        {weekPlan.hiddenCount > 0 && (
          <p className="mt-2 text-[13px] text-muted-foreground">
            {weekPlan.hiddenCount} saved{' '}
            {weekPlan.hiddenCount === 1 ? 'question is' : 'questions are'} not in the lab&rsquo;s
            question list right now. They stay in your plan and still count toward each week&rsquo;s
            limit of {WEEK_CAP}.
          </p>
        )}

        {/* Progress: one line and one bar. Completion is shared by all your DSA plans. */}
        <div className="mt-5" title="Completion is shared by all your DSA plans">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <p className="text-muted-foreground">
              {progressReady ? (
                <>
                  <span className="font-semibold tabular-nums text-foreground">{doneTotal}</span> of{' '}
                  <span className="tabular-nums">{plannedIds.length}</span> done
                </>
              ) : progress.loadFailed ? (
                'Progress unavailable'
              ) : (
                'Loading progress…'
              )}
            </p>
            {progressReady && (
              <span className="font-semibold tabular-nums lab-ink">{completionPercent}%</span>
            )}
            {progress.loadFailed && (
              <button
                type="button"
                onClick={progress.retry}
                className="todo-focus rounded text-sm font-semibold lab-ink hover:underline"
              >
                Retry
              </button>
            )}
          </div>
          <div
            role="progressbar"
            aria-label="Questions done"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progressReady ? completionPercent : 0}
            className="mt-2 h-1.5 overflow-hidden rounded-full mix-bg-foreground/[0.08]"
          >
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-500 motion-reduce:transition-none"
              style={{ width: `${progressReady ? completionPercent : 0}%` }}
            />
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Show"
            className="todo-segmented todo-segmented-quiet flex w-full sm:w-auto"
          >
            {(Object.keys(CHECKLIST_FILTERS) as ChecklistFilter[]).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={visibleFilter === value}
                disabled={!progressReady}
                onClick={() => setFilter(value)}
                className="todo-segment min-h-[44px] flex-1 whitespace-nowrap sm:min-h-[36px] sm:px-[1rem]"
              >
                {CHECKLIST_FILTERS[value]}
              </button>
            ))}
          </div>
          <JumpSelect
            weeks={plan.weeks}
            sprint={plan.sprintWeeks}
            counts={counts}
            onJump={jumpTo}
          />
        </div>

        {/* Schedule & reminders: an inset grouped list, closed until asked for. */}
        <div className="mt-4 border-t pt-1">
          <button
            type="button"
            aria-expanded={toolsOpen}
            aria-controls="my-plan-tools"
            onClick={() => setToolsOpen((value) => !value)}
            className="todo-focus -mx-1 flex min-h-[44px] w-[calc(100%+0.5rem)] items-center justify-between gap-2 rounded-lg px-1 text-sm font-medium text-foreground"
          >
            <span className="flex items-center gap-2">
              <Icon name="CalendarDaysIcon" size={17} className="text-muted-foreground" />
              Schedule &amp; reminders
            </span>
            <span className="flex items-center gap-1.5 text-[13px] font-normal text-muted-foreground">
              <span className="hidden sm:inline">
                {schedule.notifyEnabled ? `Reminder at ${schedule.notifyTime}` : 'No reminder'}
              </span>
              <Icon
                name="ChevronDownIcon"
                size={16}
                className={`transition-transform motion-reduce:transition-none ${toolsOpen ? 'rotate-180' : ''}`}
              />
            </span>
          </button>
          <div id="my-plan-tools" hidden={!toolsOpen} className="pb-1 pt-2">
            <div className="divide-y overflow-hidden rounded-xl mix-bg-foreground/[0.035]">
              <label className="flex min-h-[48px] items-center justify-between gap-3 px-3.5 py-1.5 text-sm">
                <span className="font-medium text-foreground">Start date</span>
                <input
                  type="date"
                  value={schedule.startDate}
                  onChange={(e) => {
                    if (e.target.value) updateSchedule({ ...schedule, startDate: e.target.value });
                  }}
                  className="todo-input todo-input-quiet h-9 w-auto max-w-full px-2 text-sm text-foreground"
                />
              </label>
              <div className="flex min-h-[48px] items-center justify-between gap-3 px-3.5 py-1.5 text-sm">
                <span id="dsa-reminder-label" className="font-medium text-foreground">
                  Daily reminder
                </span>
                <span
                  className="flex items-center gap-2"
                  style={{ '--gp-accent': 'var(--color-primary)' } as CSSProperties}
                >
                  {schedule.notifyEnabled && (
                    <input
                      type="time"
                      aria-label="Daily reminder time"
                      value={schedule.notifyTime}
                      onChange={(e) => {
                        if (e.target.value)
                          updateSchedule({ ...schedule, notifyTime: e.target.value });
                      }}
                      className="todo-input todo-input-quiet h-9 w-auto px-2 text-sm text-foreground"
                    />
                  )}
                  <Switch
                    checked={schedule.notifyEnabled}
                    onChange={(next) => updateSchedule({ ...schedule, notifyEnabled: next })}
                    label="Daily reminder"
                  />
                </span>
              </div>
              <div className="flex min-h-[48px] flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3.5 py-1.5 text-sm">
                <button
                  type="button"
                  onClick={handleTestNotification}
                  className="todo-focus rounded font-medium lab-ink hover:underline"
                  title="Preview today's reminder with Do today / Skip (+1 day)"
                >
                  Send a test reminder
                </button>
                {schedule.skippedDates.length > 0 && (
                  <span className="flex items-center gap-2 text-muted-foreground">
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
            <p className="mt-2 px-1 text-xs text-muted-foreground">
              These settings apply on this device only.
            </p>
          </div>
        </div>
      </header>

      {weekPlan.temporaryStorage && (
        <div
          role="status"
          className="mt-4 rounded-lg border border-border bg-card px-4 py-3 text-sm text-foreground"
        >
          <strong>Temporary SQLite storage.</strong> Plans can be edited using this server’s SQLite
          copy. Cloud sync is pending or unavailable; a Vercel restart or another instance may not
          have these changes.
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
                <div className="grid grid-cols-[repeat(auto-fill,minmax(min(26rem,100%),1fr))] gap-[1.25rem]">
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
              className="lab-edge rounded-2xl bg-card outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <h3 id="week-pool-title">
                <button
                  type="button"
                  onClick={() => setPoolOpen((o) => !o)}
                  aria-expanded={poolOpen}
                  aria-controls="week-pool"
                  className="todo-focus flex w-full flex-wrap items-center gap-x-2.5 gap-y-1 rounded-2xl px-4 py-3.5 text-left transition-smooth hover:mix-bg-foreground/[0.04]"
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
          onCreate={(name, brief) => weekPlan.addPersonalQuestion(name, brief, addWeek)}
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
