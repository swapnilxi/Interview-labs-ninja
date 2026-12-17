'use client';

import { useEffect } from 'react';
import ToastHost from '@/components/ui/ToastHost';
import ReminderAlerts from '@/components/ui/ReminderAlerts';
import {
  browserPermission,
  ensureServiceWorker,
  getPrefs,
  hasNotification,
  notify,
} from '@/lib/ui/notifications';
import { startReminderEngine } from '@/lib/reminders/reminderEngine';
import { startScheduleEngine } from '@/lib/schedules/scheduleEngine';
import { enableNativeReminders } from '@/lib/reminders/nativeReminders';
import { startNativePush, syncPushTokenAfterLogin } from '@/lib/reminders/nativePush';
import { onAuthChange } from '@/lib/auth/tokenStore';
import { todoService } from '@/lib/services/todoService';
import { useLmsNotificationSync } from '@/modules/ai-lms/utils/useLmsNotificationSync';

/**
 * Mounted once in the root layout: renders the toast host for every page and runs the
 * due-task summary and the in-app reminder stack. Daily Practice lives in ReminderAlerts and
 * can also schedule a native Android notification when the user opts in.
 *
 * It also starts the per-task reminder scheduler (lib/reminders/reminderEngine.ts: each task's own
 * time, to the minute) and shows its in-app reminder cards (ReminderAlerts).
 */

const CHECK_EVERY_MS = 5 * 60 * 1000;

function localDate(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function checkTodoDue() {
  const prefs = getPrefs();
  if (!prefs.todoDue) return;
  const today = localDate();
  const dueKey = `todo-due:${today}`;
  const overdueKey = `todo-overdue:${today}`;
  if (hasNotification(dueKey) && hasNotification(overdueKey)) return;

  let tasks;
  try {
    tasks = await todoService.fetchTasks();
  } catch {
    return;
  }
  const open = tasks.filter((t) => t.due_date && t.status !== 'done' && t.status !== 'not_done');
  const dueToday = open.filter((t) => t.due_date!.slice(0, 10) === today);
  const overdue = open.filter((t) => t.due_date!.slice(0, 10) < today);
  const names = (list: typeof open) =>
    list
      .slice(0, 2)
      .map((t) => t.title)
      .join(', ') + (list.length > 2 ? ` +${list.length - 2} more` : '');

  if (dueToday.length && !hasNotification(dueKey)) {
    notify({
      source: 'todo',
      tone: 'warning',
      title: `${dueToday.length} task${dueToday.length > 1 ? 's' : ''} due today`,
      body: names(dueToday),
      href: '/ai-todo',
      dedupeKey: dueKey,
      toast: false,
    });
  }
  if (overdue.length && !hasNotification(overdueKey)) {
    notify({
      source: 'todo',
      tone: 'error',
      title: `${overdue.length} overdue task${overdue.length > 1 ? 's' : ''}`,
      body: names(overdue),
      href: '/ai-todo',
      dedupeKey: overdueKey,
      toast: false,
    });
  }
}

export default function NotificationHost() {
  // Updates an instructor or admin sent to your classes (or to all of AI LMS) → the notification centre.
  useLmsNotificationSync();

  // Exact-time task reminders, on every page. Notifications already allowed: make sure the service worker that
  // delivers them on phones is registered (it may not be on a browser that turned them on before it existed).
  useEffect(() => {
    if (getPrefs().browser && browserPermission() === 'granted') void ensureServiceWorker();
    // Android app: ask once for notification + exact-alarm permission, then register for FCM push.
    void enableNativeReminders().then(() => startNativePush());
    const offAuth = onAuthChange(syncPushTokenAfterLogin);
    const stopEngine = startReminderEngine();
    // To-Do Scheduler: scheduled reminders and AI jobs (lib/schedules/scheduleEngine.ts), plus the phone's alarms.
    const stopScheduler = startScheduleEngine();
    return () => {
      offAuth();
      stopEngine();
      stopScheduler();
    };
  }, []);

  useEffect(() => {
    const run = () => {
      if (document.visibilityState !== 'visible') return;
      void checkTodoDue();
    };
    const first = setTimeout(run, 2500); // let the page settle before reading task data
    const timer = setInterval(run, CHECK_EVERY_MS);
    document.addEventListener('visibilitychange', run);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener('visibilitychange', run);
    };
  }, []);

  return (
    <>
      <ToastHost />
      <ReminderAlerts />
    </>
  );
}
