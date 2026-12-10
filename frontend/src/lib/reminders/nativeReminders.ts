/**
 * Native Android reminders (Capacitor shell, see capacitor.config.ts).
 *
 * Inside the Android app, every task reminder is registered with the OS as an exact alarm. An app build with the native
 * scheduler v2 (app/android/.../scheduler/, `syncTasks`) takes them itself: alarm-clock alarms (never held back by Doze
 * or battery savers) plus a native refresh every ~20 minutes that fetches the task list, so a reminder set on another
 * device rings on the phone without opening the app. Older builds fall back to @capacitor/local-notifications. The phone fires it at `remind_at` with the app closed, offline
 * and no server involved, so no cron/sweeper is needed. `syncNativeReminders` mirrors the task list: call it with
 * the current tasks whenever they change (the reminder engine does).
 *
 * In a normal browser every function here is a no-op.
 */

import { Capacitor, registerPlugin } from '@capacitor/core';
import { LocalNotifications, type LocalNotificationSchema } from '@capacitor/local-notifications';
import type { Task } from '@/lib/services/todoService';
import { getToken } from '@/lib/auth/tokenStore';
import { resolveApiBaseUrl } from '@/lib/http/apiClient';
import { DSA_MY_PLAN_HREF } from '@/lib/navigation/dsaMyPlan';
import { skipPlanDate } from '@/modules/labs/dsa-lab/weekSchedule';
import {
  dailyPracticeDate, dailyPracticeForDate, dailyPracticeHref, DAILY_PRACTICE_TITLE,
  parsePracticeDate, upcomingDailyPractice,
} from './dailyPractice';

interface TaskJob {
  key: string;
  scheduleId: number;
  kind: 'task';
  at: number;
  scheduledFor: string;
  title: string;
  body: string;
  href: string;
}

interface NativeTaskPlugin {
  syncTasks(options: {
    origin: string;
    apiBase: string;
    token: string | null;
    enabled: boolean;
    jobs: TaskJob[];
  }): Promise<{ scheduled: number; exact: boolean }>;
  status(): Promise<{ version?: number; exact: boolean; unrestricted?: boolean }>;
  practiceOverlayStatus(): Promise<{ supported: boolean; allowed: boolean }>;
  openPracticeOverlaySettings(): Promise<void>;
  syncPractice(options: { overlay: boolean; jobs: PracticeJob[] }): Promise<void>;
  testPractice(options: PracticeJob & { overlay: boolean }): Promise<void>;
  batteryStatus(): Promise<{ unrestricted: boolean }>;
  requestBatteryExemption(): Promise<{ unrestricted: boolean }>;
}

interface PracticeJob {
  date: string;
  body: string;
  answer?: string;
  at: number;
}

const NativeTasks = registerPlugin<NativeTaskPlugin>('LabNinjaScheduler');
let nativeV2: Promise<boolean> | null = null;

/** Whether this app build takes task reminders itself (scheduler v2). Asked once per page load. */
function hasNativeTasks(): Promise<boolean> {
  if (!nativeV2) {
    nativeV2 = (async () => {
      try {
        if (!Capacitor.isPluginAvailable('LabNinjaScheduler')) return false;
        const st = await NativeTasks.status();
        return (st.version ?? 1) >= 2;
      } catch {
        return false;
      }
    })();
  }
  return nativeV2;
}

/** Android keeps ~500 pending alarms per app; stay well below it (soonest first). */
const MAX_ALARMS = 100;
const CHANNEL_ID = 'task-reminders-v2';

export function isNativeApp(): boolean {
  try {
    return typeof window !== 'undefined' && Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

let channelReady = false;
let tapListenerReady = false;
let chain: Promise<unknown> = Promise.resolve();

async function ensureChannel() {
  if (channelReady) return;
  try {
    await LocalNotifications.createChannel({
      id: CHANNEL_ID,
      name: 'Task reminders',
      description: 'Fires at the exact time you set on a task',
      importance: 5,
      visibility: 1,
      sound: 'notification.mp3',
      vibration: true,
      lights: true,
    });
  } catch {
    /* channel already exists or not supported: the default channel still works */
  }
  channelReady = true;
}

/** Reserved notification ID for the daily DSA Week Plan reminder (kept separate from task IDs). */
const DSA_PLAN_NOTIFICATION_ID = 1_900_000_001;
const DSA_PLAN_ACTION_TYPE = 'DSA_PLAN_ACTIONS';
const DAILY_PRACTICE_ACTION_TYPE = 'DAILY_PRACTICE_ACTIONS';

/** Opens the task (or handles DSA plan Do today / Skip) when a reminder is tapped or an action button is pressed. */
export function ensureNativeReminderTapListener() {
  if (tapListenerReady) return;
  tapListenerReady = true;
  void LocalNotifications.registerActionTypes({
    types: [
      {
        id: DSA_PLAN_ACTION_TYPE,
        actions: [
          { id: 'do_today', title: 'Do today' },
          { id: 'skip_day', title: 'Skip (+1 day)' },
        ],
      },
      {
        id: DAILY_PRACTICE_ACTION_TYPE,
        actions: [{ id: 'practice', title: 'Practice' }],
      },
    ],
  }).catch(() => {});
  void LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
    const extra = event.notification.extra as
      | { href?: string; dsaDateKey?: string; dsaProfileId?: number | null }
      | undefined;
    if (event.actionId === 'skip_day' && extra?.dsaDateKey) {
      skipPlanDate(extra.dsaDateKey, extra.dsaProfileId ?? null);
      window.location.assign(DSA_MY_PLAN_HREF);
      return;
    }
    const href = extra?.href;
    if (href && /^\/(?![/\\])/.test(href)) window.location.assign(href);
  });
}

export interface NativeReminderStatus {
  notifications: boolean;
  /** Android 12+: without this, alarms may fire minutes late. */
  exactAlarms: boolean;
  /** Battery optimisation is off for the app (null = this app build can't tell). */
  batteryUnrestricted: boolean | null;
}

async function batteryUnrestricted(): Promise<boolean | null> {
  if (!(await hasNativeTasks())) return null;
  try {
    return (await NativeTasks.batteryStatus()).unrestricted;
  } catch {
    return null;
  }
}

/** Opens Android's "Stop optimising battery usage?" dialog. Resolves the new state (null = not supported). */
export async function requestBatteryExemption(): Promise<boolean | null> {
  if (!isNativeApp() || !(await hasNativeTasks())) return null;
  try {
    return (await NativeTasks.requestBatteryExemption()).unrestricted;
  } catch {
    return null;
  }
}

export async function getNativeReminderStatus(): Promise<NativeReminderStatus | null> {
  if (!isNativeApp()) return null;
  try {
    const perm = await LocalNotifications.checkPermissions();
    const exact = await LocalNotifications.checkExactNotificationSetting();
    return {
      notifications: perm.display === 'granted',
      exactAlarms: exact.exact_alarm === 'granted',
      batteryUnrestricted: await batteryUnrestricted(),
    };
  } catch {
    return null;
  }
}

/** Asks for notification permission and the exact-alarm setting. Call from a tap (Settings) when possible. */
export async function enableNativeReminders(): Promise<NativeReminderStatus | null> {
  if (!isNativeApp()) return null;
  try {
    let perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') perm = await LocalNotifications.requestPermissions();
    let exact = await LocalNotifications.checkExactNotificationSetting();
    if (exact.exact_alarm !== 'granted')
      exact = await LocalNotifications.changeExactNotificationSetting();
    return {
      notifications: perm.display === 'granted',
      exactAlarms: exact.exact_alarm === 'granted',
      batteryUnrestricted: await batteryUnrestricted(),
    };
  } catch {
    return null;
  }
}

function signature(task: Task): string {
  return `${task.title}|${task.remind_at}`;
}

/** The phone's task alarms: open tasks with a future reminder, soonest first. Same rule as TaskRefresh.java. */
function buildTaskJobs(tasks: Task[]): TaskJob[] {
  const now = Date.now();
  return tasks
    .filter((t) => t.remind_at && t.status !== 'done' && t.status !== 'not_done')
    .map((t) => ({ task: t, at: Date.parse(t.remind_at as string) }))
    .filter(({ at }) => !Number.isNaN(at) && at > now + 1000)
    .sort((a, b) => a.at - b.at)
    .slice(0, MAX_ALARMS)
    .map(({ task, at }) => ({
      key: `task:${task.id}@${task.remind_at}`,
      scheduleId: task.id,
      kind: 'task' as const,
      at,
      scheduledFor: task.remind_at as string,
      title: task.title,
      body: 'Reminder · due now',
      href: `/ai-todo?tab=today&task=${task.id}`,
    }));
}

let movedOffLocalNotifications = false;

async function doNativeSync(tasks: Task[], enabled: boolean) {
  await NativeTasks.syncTasks({
    origin: window.location.origin,
    apiBase: resolveApiBaseUrl() || window.location.origin,
    token: getToken(),
    enabled,
    jobs: enabled ? buildTaskJobs(tasks) : [],
  });
  // Alarms an older build left with @capacitor/local-notifications would ring a second time: drop them once.
  if (!movedOffLocalNotifications) {
    movedOffLocalNotifications = true;
    try {
      const { notifications: pending } = await LocalNotifications.getPending();
      const old = pending.filter((p) => (p.extra as { sig?: string } | undefined)?.sig);
      if (old.length) await LocalNotifications.cancel({ notifications: old.map((p) => ({ id: p.id })) });
    } catch {
      /* nothing pending */
    }
  }
}

async function doSync(tasks: Task[], enabled: boolean) {
  if (await hasNativeTasks()) {
    await doNativeSync(tasks, enabled);
    return;
  }
  if (!enabled) tasks = [];
  ensureNativeReminderTapListener();
  const perm = await LocalNotifications.checkPermissions();
  if (perm.display !== 'granted') return; // user hasn't allowed notifications yet (Settings -> enable)
  await ensureChannel();

  const now = Date.now();
  const wanted = new Map<number, { task: Task; at: Date }>();
  tasks
    .filter((t) => t.remind_at && t.status !== 'done' && t.status !== 'not_done')
    .map((t) => ({ task: t, at: new Date(t.remind_at as string) }))
    .filter(({ at }) => !Number.isNaN(at.getTime()) && at.getTime() > now + 1000)
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .slice(0, MAX_ALARMS)
    .forEach((entry) => wanted.set(entry.task.id, entry));

  const { notifications: pending } = await LocalNotifications.getPending();
  const pendingById = new Map(pending.map((p) => [p.id, p]));

  // Cancel alarms for tasks that are gone, done, or whose title/time changed (leave reserved DSA/test IDs >= 1_900_000_000 alone).
  const stale = pending.filter((p) => {
    if (p.id >= 1_900_000_000) return false;
    const w = wanted.get(p.id);
    return !w || (p.extra as { sig?: string } | undefined)?.sig !== signature(w.task);
  });
  if (stale.length)
    await LocalNotifications.cancel({ notifications: stale.map((p) => ({ id: p.id })) });

  const toSchedule: LocalNotificationSchema[] = [];
  for (const [id, { task, at }] of wanted) {
    const existing = pendingById.get(id);
    if (existing && !stale.includes(existing)) continue; // already registered, unchanged
    toSchedule.push({
      id,
      title: task.title,
      body: 'Reminder · due now',
      channelId: CHANNEL_ID,
      schedule: { at, allowWhileIdle: true },
      smallIcon: 'ic_stat_icon',
      extra: { href: `/ai-todo?tab=today&task=${id}`, sig: signature(task) },
    });
  }
  if (toSchedule.length) await LocalNotifications.schedule({ notifications: toSchedule });
}

/**
 * Makes the phone's pending alarms match `tasks`. `enabled` false (task reminders switched off) clears them and stops
 * the native refresh. Serialized, never throws.
 */
export function syncNativeReminders(tasks: Task[], enabled = true): Promise<void> {
  if (!isNativeApp()) return Promise.resolve();
  const run = chain
    .then(() => doSync(tasks, enabled))
    .catch((err) => console.warn('Native reminder sync failed:', err));
  chain = run;
  return run as Promise<void>;
}

/**
 * "Send a test": asks for permission if needed, then has the phone's alarm service show a notification a few
 * seconds from now (the same path a task reminder takes). Close the app in those seconds to prove it fires closed.
 * Returns whether it was scheduled.
 */
export async function sendNativeTestNotification(delaySeconds = 5): Promise<boolean> {
  if (!isNativeApp()) return false;
  try {
    ensureNativeReminderTapListener();
    const status = await enableNativeReminders();
    if (!status?.notifications) return false;
    await ensureChannel();
    await LocalNotifications.schedule({
      notifications: [
        {
          id: 2_000_000_000 + Math.floor(Math.random() * 1_000_000),
          title: 'LabNinja test notification',
          body: `Scheduled ${delaySeconds}s ago. It works even with the app closed.`,
          channelId: CHANNEL_ID,
          schedule: { at: new Date(Date.now() + delaySeconds * 1000), allowWhileIdle: true },
          smallIcon: 'ic_stat_icon',
          extra: { href: '/ai-todo?tab=today' },
        },
      ],
    });
    return true;
  } catch (err) {
    console.warn('Native test notification failed:', err);
    return false;
  }
}

/** Schedules (or cancels) the native daily DSA Week Plan notification with "Do today" & "Skip (+1 day)" actions. */
export async function syncDsaPlanNotification(
  entry: {
    enabled: boolean;
    at?: Date;
    dateKey: string;
    topicId: string;
    topicName: string;
    profileId: number | null;
  } | null
): Promise<void> {
  if (!isNativeApp()) return;
  try {
    ensureNativeReminderTapListener();
    await LocalNotifications.cancel({ notifications: [{ id: DSA_PLAN_NOTIFICATION_ID }] });
    if (!entry || !entry.enabled || !entry.at || entry.at.getTime() <= Date.now() + 1000) return;
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') return;
    await ensureChannel();
    await LocalNotifications.schedule({
      notifications: [
        {
          id: DSA_PLAN_NOTIFICATION_ID,
          title: `DSA Plan · ${entry.topicName}`,
          body: 'Scheduled for today — do it today or skip to push your plan +1 day.',
          channelId: CHANNEL_ID,
          actionTypeId: DSA_PLAN_ACTION_TYPE,
          schedule: { at: entry.at, allowWhileIdle: true },
          smallIcon: 'ic_stat_icon',
          extra: {
            href: `/dsa-lab?topic=${encodeURIComponent(entry.topicId)}`,
            dsaDateKey: entry.dateKey,
            dsaProfileId: entry.profileId,
          },
        },
      ],
    });
  } catch (err) {
    console.warn('DSA plan native notification sync failed:', err);
  }
}

/** Fires an immediate native notification (5s delay) with "Do today" & "Skip (+1 day)" buttons. */
export async function sendDsaPlanNativeTest(entry: {
  dateKey: string;
  topicId: string;
  topicName: string;
  profileId: number | null;
}): Promise<boolean> {
  if (!isNativeApp()) return false;
  try {
    ensureNativeReminderTapListener();
    const status = await enableNativeReminders();
    if (!status?.notifications) return false;
    await ensureChannel();
    await LocalNotifications.schedule({
      notifications: [
        {
          id: 2_000_000_000 + Math.floor(Math.random() * 1_000_000),
          title: `DSA Plan · ${entry.topicName}`,
          body: 'Scheduled for today — tap "Do today" or "Skip (+1 day)".',
          channelId: CHANNEL_ID,
          actionTypeId: DSA_PLAN_ACTION_TYPE,
          schedule: { at: new Date(Date.now() + 2000), allowWhileIdle: true },
          smallIcon: 'ic_stat_icon',
          extra: {
            href: `/dsa-lab?topic=${encodeURIComponent(entry.topicId)}`,
            dsaDateKey: entry.dateKey,
            dsaProfileId: entry.profileId,
          },
        },
      ],
    });
    return true;
  } catch (err) {
    console.warn('DSA plan test notification failed:', err);
    return false;
  }
}


// LocalNotifications IDs 1,910,000,000–1,910,009,999 are reserved for Daily Practice.
const PRACTICE_ID_BASE = 1_910_000_000;
const PRACTICE_TEST_ID = PRACTICE_ID_BASE + 10_000;
const PRACTICE_CHANNEL = 'daily-practice-v2';
let practiceChain: Promise<unknown> = Promise.resolve();
let practiceBridge: Promise<boolean> | undefined;

function hasNativePracticeBridge(): Promise<boolean> {
  practiceBridge ??= (async () => {
    try {
      if (!Capacitor.isPluginAvailable('LabNinjaScheduler')) return false;
      return ((await NativeTasks.status()).version ?? 1) >= 3;
    } catch {
      return false;
    }
  })();
  return practiceBridge;
}

export async function getDailyPracticeOverlayStatus() {
  if (!isNativeApp() || !(await hasNativePracticeBridge())) return null;
  return NativeTasks.practiceOverlayStatus().catch(() => null);
}

export async function openDailyPracticeOverlaySettings() {
  await NativeTasks.openPracticeOverlaySettings();
}

function isPracticeId(id: number) {
  return id >= PRACTICE_ID_BASE && id <= PRACTICE_TEST_ID;
}

async function ensurePracticeChannel() {
  await LocalNotifications.createChannel({
    id: PRACTICE_CHANNEL,
    name: 'Daily Practice',
    description: 'One Labs Ninja interview question a day',
    importance: 4,
    visibility: 0,
    sound: 'notification.mp3',
    vibration: true,
  });
}

/** Reconcile only practice alarms. Unlike browser push this needs no server or Firebase. */
export function syncDailyPracticeAlarms(hour: number | null, overlay = false): Promise<void> {
  if (!isNativeApp()) return Promise.resolve();
  const run = practiceChain.then(async () => {
    if (hour !== null && (await LocalNotifications.checkPermissions()).display !== 'granted') hour = null;
    const jobs = hour === null ? [] : upcomingDailyPractice(hour);
    const pending = (await LocalNotifications.getPending()).notifications;
    if (await hasNativePracticeBridge()) {
      // Migrate only the old Daily Practice IDs. The upgraded APK owns this queue in both styles.
      const legacy = pending.filter(({ id }) => isPracticeId(id)).map(({ id }) => ({ id }));
      if (legacy.length) await LocalNotifications.cancel({ notifications: legacy });
      await NativeTasks.syncPractice({
        overlay,
        jobs: jobs.map(({ at, date, body }) => ({
          at: at.getTime(),
          date,
          body,
          answer: overlay ? dailyPracticeForDate(date)?.answer : undefined,
        })),
      });
      return;
    }
    const wanted = new Map<number, LocalNotificationSchema>();
    if (hour !== null) {
      ensureNativeReminderTapListener();
      const exact = (await LocalNotifications.checkExactNotificationSetting()).exact_alarm === 'granted';
      for (const entry of jobs) {
        const id = PRACTICE_ID_BASE + ((parsePracticeDate(entry.date)! / 86_400_000) % 10_000);
        wanted.set(id, {
          id,
          title: DAILY_PRACTICE_TITLE,
          body: entry.body,
          largeBody: entry.body,
          channelId: PRACTICE_CHANNEL,
          actionTypeId: DAILY_PRACTICE_ACTION_TYPE,
          isExactNotification: exact,
          schedule: { at: entry.at, allowWhileIdle: true },
          smallIcon: 'ic_stat_icon',
          extra: { href: entry.href, practiceSignature: entry.at.toISOString() + '|' + exact + '|' + entry.body },
        });
      }
    }

    const stale = [];
    for (const pendingItem of pending) {
      if (!isPracticeId(pendingItem.id) || (hour !== null && pendingItem.id === PRACTICE_TEST_ID)) continue;
      const match = wanted.get(pendingItem.id);
      if (match && match.extra.practiceSignature === pendingItem.extra?.practiceSignature) {
        wanted.delete(pendingItem.id);
      } else {
        stale.push({ id: pendingItem.id });
      }
    }
    // Create/update the channel before changing existing alarms. The OS retains user channel preferences.
    if (wanted.size) await ensurePracticeChannel();
    if (stale.length) await LocalNotifications.cancel({ notifications: stale });
    if (wanted.size) await LocalNotifications.schedule({ notifications: [...wanted.values()] });
  });
  practiceChain = run.catch(() => {});
  return run;
}

export async function sendDailyPracticeNativeTest(delaySeconds = 5, overlay = false): Promise<boolean> {
  if (!isNativeApp() || (await LocalNotifications.checkPermissions()).display !== 'granted') return false;
  const at = new Date(Date.now() + delaySeconds * 1000);
  const date = dailyPracticeDate(at);
  const card = dailyPracticeForDate(date)!;
  if (await hasNativePracticeBridge()) {
    await NativeTasks.testPractice({ at: at.getTime(), date, body: card.question, answer: card.answer, overlay });
    return true;
  }
  ensureNativeReminderTapListener();
  await ensurePracticeChannel();
  const exact = (await LocalNotifications.checkExactNotificationSetting()).exact_alarm === 'granted';
  await LocalNotifications.schedule({
    notifications: [{
      id: PRACTICE_TEST_ID,
      title: DAILY_PRACTICE_TITLE + ' (test)',
      body: card.question,
      largeBody: card.question,
      channelId: PRACTICE_CHANNEL,
      actionTypeId: DAILY_PRACTICE_ACTION_TYPE,
      isExactNotification: exact,
      schedule: { at, allowWhileIdle: true },
      smallIcon: 'ic_stat_icon',
      extra: { href: dailyPracticeHref(date) },
    }],
  });
  return true;
}
