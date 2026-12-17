/**
 * Local date schedule and daily reminder state for the DSA Week Plan.
 *
 * Maps each planned question (in Week 1..N order) to a calendar date ("YYYY-MM-DD") starting from
 * `startDate`, skipping any dates in `skippedDates`. Skipping a date pushes that question and every
 * subsequent question one day ahead without mutating the server-side WeekPlan structure.
 */
import type { WeekPlan } from './weekPlan';

export interface DsaWeekSchedule {
  /** Local "YYYY-MM-DD" date for Day 1 of the plan. */
  startDate: string;
  /** Sorted unique "YYYY-MM-DD" dates the learner skipped (each pushes upcoming questions +1 day). */
  skippedDates: string[];
  /** Whether daily study notifications are enabled for this plan. */
  notifyEnabled: boolean;
  /** Local 24h "HH:MM" reminder time (default "09:00"). */
  notifyTime: string;
}

export interface DsaPlanAlert {
  dateKey: string;
  topicId: string;
  topicName: string;
  profileId: number | null;
}

const STORAGE_KEY = 'dsa-week-schedule-v1';
const ACTIVE_PROFILE_KEY = 'dsa-week-schedule-active-profile';
const SNAPSHOT_KEY = 'dsa-week-schedule-today-snapshot';
const DISMISSED_DAY_KEY = 'dsa-week-schedule-dismissed-day';

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

const listeners = new Set<() => void>();
let activeAlert: DsaPlanAlert | null = null;

function emit() {
  for (const fn of listeners) fn();
}

export function todayDateKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(dateKey: string, days: number): string {
  const m = DATE_RE.exec(dateKey);
  if (!m) return todayDateKey();
  const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days);
  return todayDateKey(dt);
}

export function formatDateShort(dateKey: string): string {
  const m = DATE_RE.exec(dateKey);
  if (!m) return dateKey;
  const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function formatDateLabel(dateKey: string, todayKey: string = todayDateKey()): string {
  if (dateKey === todayKey) return 'Today';
  if (dateKey === addDays(todayKey, 1)) return 'Tomorrow';
  return formatDateShort(dateKey);
}

export function formatDateRange(startKey: string, endKey: string): string {
  if (startKey === endKey) return formatDateShort(startKey);
  return `${formatDateShort(startKey)} – ${formatDateShort(endKey)}`;
}

export function defaultSchedule(now: Date = new Date()): DsaWeekSchedule {
  return {
    startDate: todayDateKey(now),
    skippedDates: [],
    notifyEnabled: false,
    notifyTime: '09:00',
  };
}

function normalizeSchedule(raw: unknown): DsaWeekSchedule {
  const fallback = defaultSchedule();
  if (!raw || typeof raw !== 'object') return fallback;
  const r = raw as Partial<DsaWeekSchedule>;
  const startDate = typeof r.startDate === 'string' && DATE_RE.test(r.startDate) ? r.startDate : fallback.startDate;
  const skipped = Array.isArray(r.skippedDates)
    ? Array.from(new Set(r.skippedDates.filter((d): d is string => typeof d === 'string' && DATE_RE.test(d)))).sort()
    : [];
  const notifyEnabled = typeof r.notifyEnabled === 'boolean' ? r.notifyEnabled : false;
  const notifyTime = typeof r.notifyTime === 'string' && TIME_RE.test(r.notifyTime) ? r.notifyTime : '09:00';
  return { startDate, skippedDates: skipped, notifyEnabled, notifyTime };
}

/** Ordered topic ids across Week 1..N of a WeekPlan, respecting `plan.order`. */
export function orderedPlanTopicIds(plan: WeekPlan, knownIds?: ReadonlySet<string>): string[] {
  const rank = new Map(plan.order.map((id, i) => [id, i]));
  const byWeek = new Map<number, string[]>();
  for (const [id, w] of Object.entries(plan.assignments)) {
    if (knownIds && !knownIds.has(id)) continue;
    if (w < 1 || w > plan.weeks) continue;
    const list = byWeek.get(w) ?? [];
    list.push(id);
    byWeek.set(w, list);
  }
  const out: string[] = [];
  for (let w = 1; w <= plan.weeks; w++) {
    const list = byWeek.get(w);
    if (!list) continue;
    list.sort((a, b) => (rank.get(a) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b) ?? Number.MAX_SAFE_INTEGER));
    out.push(...list);
  }
  return out;
}

/** Maps each planned topic id to its "YYYY-MM-DD" date, skipping any date in `schedule.skippedDates`. */
export function computeQuestionDates(
  orderedTopicIds: readonly string[],
  schedule: DsaWeekSchedule
): Map<string, string> {
  const skipped = new Set(schedule.skippedDates);
  const dates = new Map<string, string>();
  let cursor = DATE_RE.test(schedule.startDate) ? schedule.startDate : todayDateKey();
  for (const id of orderedTopicIds) {
    let guard = 0;
    while (skipped.has(cursor) && guard < 3650) {
      cursor = addDays(cursor, 1);
      guard++;
    }
    dates.set(id, cursor);
    cursor = addDays(cursor, 1);
  }
  return dates;
}

export function skipDateInSchedule(schedule: DsaWeekSchedule, dateKey: string): DsaWeekSchedule {
  if (!DATE_RE.test(dateKey)) return schedule;
  if (schedule.skippedDates.includes(dateKey)) return schedule;
  return {
    ...schedule,
    skippedDates: [...schedule.skippedDates, dateKey].sort(),
  };
}

export function unskipDateInSchedule(schedule: DsaWeekSchedule, dateKey: string): DsaWeekSchedule {
  if (!schedule.skippedDates.includes(dateKey)) return schedule;
  return {
    ...schedule,
    skippedDates: schedule.skippedDates.filter((d) => d !== dateKey),
  };
}

function profileKey(profileId: number | null): string {
  return profileId === null ? 'suggested' : String(profileId);
}

function readAll(): Record<string, DsaWeekSchedule> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, DsaWeekSchedule> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      out[k] = normalizeSchedule(v);
    }
    return out;
  } catch {
    return {};
  }
}

export function readWeekSchedule(profileId: number | null): DsaWeekSchedule {
  const all = readAll();
  return all[profileKey(profileId)] ?? defaultSchedule();
}

export function writeWeekSchedule(profileId: number | null, next: DsaWeekSchedule): void {
  if (typeof window === 'undefined') return;
  try {
    const all = readAll();
    all[profileKey(profileId)] = normalizeSchedule(next);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
    window.localStorage.setItem(ACTIVE_PROFILE_KEY, profileKey(profileId));
    emit();
  } catch {
    /* ignore quota errors */
  }
}

export function getStoredActiveProfileId(): number | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(ACTIVE_PROFILE_KEY);
    if (!raw || raw === 'suggested') return null;
    const n = Number(raw);
    return Number.isInteger(n) ? n : null;
  } catch {
    return null;
  }
}

/**
 * Skips `dateKey` on the given (or last active) profile, pushing its question and all subsequent
 * questions one day ahead. Returns the updated schedule.
 */
export function skipPlanDate(dateKey: string, profileId: number | null = getStoredActiveProfileId()): DsaWeekSchedule {
  const current = readWeekSchedule(profileId);
  const next = skipDateInSchedule(current, dateKey);
  writeWeekSchedule(profileId, next);
  if (activeAlert?.dateKey === dateKey) activeAlert = null;
  markDsaAlertHandled(dateKey);
  emit();
  return next;
}

/** Saves a lightweight snapshot of today's scheduled question so global ReminderAlerts can show it on any page. */
export function saveTodayPlanSnapshot(entry: DsaPlanAlert | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!entry) {
      window.localStorage.removeItem(SNAPSHOT_KEY);
    } else {
      window.localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(entry));
    }
  } catch {
    /* ignore */
  }
}

export function readTodayPlanSnapshot(): DsaPlanAlert | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SNAPSHOT_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<DsaPlanAlert>;
    if (!p.dateKey || !p.topicId || !p.topicName) return null;
    return {
      dateKey: p.dateKey,
      topicId: p.topicId,
      topicName: p.topicName,
      profileId: typeof p.profileId === 'number' ? p.profileId : null,
    };
  } catch {
    return null;
  }
}

export function markDsaAlertHandled(dateKey: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DISMISSED_DAY_KEY, dateKey);
  } catch {
    /* ignore */
  }
}

function wasDsaAlertHandled(dateKey: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(DISMISSED_DAY_KEY) === dateKey;
  } catch {
    return false;
  }
}

/** Shows the in-app DSA plan notification card immediately (used by "Test notification" and scheduled checks). */
export function triggerDsaPlanAlert(alert: DsaPlanAlert): void {
  activeAlert = alert;
  emit();
}

export function dismissDsaPlanAlert(): void {
  if (activeAlert) markDsaAlertHandled(activeAlert.dateKey);
  activeAlert = null;
  emit();
}

/** Checks if today's scheduled DSA reminder time has arrived and raises the in-app alert once per day. */
export function checkDueDsaPlanAlert(now: Date = new Date()): void {
  const snap = readTodayPlanSnapshot();
  if (!snap) return;
  const today = todayDateKey(now);
  if (snap.dateKey !== today) return;
  const schedule = readWeekSchedule(snap.profileId);
  if (!schedule.notifyEnabled) return;
  if (schedule.skippedDates.includes(today) || wasDsaAlertHandled(today)) return;
  const [hh, mm] = schedule.notifyTime.split(':').map(Number);
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  if (currentMinutes < hh * 60 + mm) return;
  if (activeAlert?.dateKey === today && activeAlert?.topicId === snap.topicId) return;
  activeAlert = snap;
  emit();
}

export function getDsaPlanAlert(): DsaPlanAlert | null {
  return activeAlert;
}

export function getServerDsaPlanAlert(): DsaPlanAlert | null {
  return null;
}

export function subscribeWeekSchedule(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
