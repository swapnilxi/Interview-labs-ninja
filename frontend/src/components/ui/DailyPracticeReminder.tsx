'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Icon from '@/components/ui/AppIcon';
import { getToken, onAuthChange } from '@/lib/auth/tokenStore';
import {
  dailyPracticeDate,
  dailyPracticeForDate,
  dailyPracticeHref,
  dailyReminderHour,
  DAILY_PRACTICE_TITLE,
} from '@/lib/reminders/dailyPractice';
import {
  ensureNativeReminderTapListener,
  isNativeApp,
  syncDailyPracticeAlarms,
} from '@/lib/reminders/nativeReminders';
import { getPrefs, hasNotification, notify, subscribeNotifications } from '@/lib/ui/notifications';

type PracticeCard = NonNullable<ReturnType<typeof dailyPracticeForDate>>;
const LAST_NUDGE_DATE = 'labninja.daily-practice.last-nudge.v1';
const STREAK_STORAGE_KEY = 'labninja.daily-practice.streak.v1';
let lastNudgeDate: string | undefined;

interface PracticeStreak {
  count: number;
  lastDate: string;
}

export function getDailyPracticeStreak(): PracticeStreak {
  try {
    const raw = localStorage.getItem(STREAK_STORAGE_KEY);
    if (!raw) return { count: 0, lastDate: '' };
    const parsed = JSON.parse(raw) as Partial<PracticeStreak>;
    return {
      count: typeof parsed.count === 'number' && parsed.count > 0 ? parsed.count : 0,
      lastDate: typeof parsed.lastDate === 'string' ? parsed.lastDate : '',
    };
  } catch {
    return { count: 0, lastDate: '' };
  }
}

function recordPracticeWin(date: string): PracticeStreak {
  const current = getDailyPracticeStreak();
  if (current.lastDate === date) return current;
  const yesterday = dailyPracticeDate(new Date(Date.now() - 86_400_000));
  const next: PracticeStreak = {
    count: current.lastDate === yesterday ? current.count + 1 : 1,
    lastDate: date,
  };
  try {
    localStorage.setItem(STREAK_STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* ignore storage limits */
  }
  return next;
}

function claimNudge(date: string): boolean {
  if (lastNudgeDate === date) return false;
  try {
    if (localStorage.getItem(LAST_NUDGE_DATE) === date) return false;
    localStorage.setItem(LAST_NUDGE_DATE, date);
  } catch {
    // In restricted storage modes the in-memory marker still works for this page.
  }
  lastNudgeDate = date;
  return true;
}

/** Used on the dated Daily Sessions card and in the existing reminder stack. New cards start hidden. */
export function DailyPracticeAnswer({
  answer,
  id,
  date,
  onStreakChange,
}: {
  answer: string;
  id: string;
  date?: string;
  onStreakChange?: (streak: number) => void;
}) {
  const [revealed, setRevealed] = useState(false);
  const [outcome, setOutcome] = useState<'got-it' | 'review' | null>(null);
  return (
    <>
      <button
        type="button"
        onClick={() => setRevealed((value) => !value)}
        aria-expanded={revealed}
        aria-controls={id}
        className="min-h-11 rounded-xl border border-border px-3 text-sm font-semibold text-foreground hover:bg-muted focus-ring"
      >
        {revealed ? 'Hide answer' : 'Show answer'}
      </button>
      <div
        id={id}
        hidden={!revealed}
        className="mt-3 rounded-xl border border-border/70 bg-muted p-3.5 text-sm leading-relaxed text-foreground"
      >
        {revealed ? (
          <>
            <p>{answer}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/60 pt-2.5">
              <span className="text-xs font-medium text-muted-foreground">How did you do?</span>
              <button
                type="button"
                onClick={() => {
                  setOutcome('got-it');
                  const next = recordPracticeWin(date || dailyPracticeDate());
                  onStreakChange?.(next.count);
                }}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  outcome === 'got-it'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-background text-foreground hover:bg-emerald-500/15'
                }`}
              >
                {outcome === 'got-it' ? 'Nailed it ✓' : 'Got it ✓'}
              </button>
              <button
                type="button"
                onClick={() => setOutcome('review')}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  outcome === 'review'
                    ? 'bg-amber-600 text-white'
                    : 'bg-background text-foreground hover:bg-amber-500/15'
                }`}
              >
                {outcome === 'review' ? 'Marked for review' : 'Review again ↻'}
              </button>
            </div>
          </>
        ) : null}
      </div>
    </>
  );
}

function PracticeNudge({ card, dismiss }: { card: PracticeCard; dismiss: () => void }) {
  const router = useRouter();
  return (
    <section className="rem-alert" aria-labelledby="daily-practice-nudge-title">
      <div className="flex items-center gap-2 border-b border-border pb-2">
        <span className="rem-alert-icon" aria-hidden>
          <Icon name="AcademicCapIcon" size={20} />
        </span>
        <h2 id="daily-practice-nudge-title" className="flex-1 text-sm font-semibold">
          {DAILY_PRACTICE_TITLE}
        </h2>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss daily practice"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-muted focus-ring"
        >
          <Icon name="XMarkIcon" size={18} />
        </button>
      </div>
      <p className="mt-3 text-xs font-semibold text-muted-foreground">{card.topic} · 1 question</p>
      <p
        className="mb-3 mt-1 text-base font-semibold leading-snug text-foreground"
        aria-live="polite"
      >
        {card.question}
      </p>
      <button
        type="button"
        className="todo-btn todo-btn-primary mb-2 mr-2 min-h-11"
        onClick={() => {
          dismiss();
          router.push(dailyPracticeHref(card.date));
        }}
      >
        Practice
      </button>
      <DailyPracticeAnswer answer={card.answer} id="daily-practice-nudge-answer" />
    </section>
  );
}

export default function DailyPracticeReminder() {
  const [open, setOpen] = useState<PracticeCard | null>(null);

  useEffect(() => {
    const native = isNativeApp();
    if (native) ensureNativeReminderTapListener();
    let syncing = false;
    let requested: string | undefined;
    let stopped = false;
    let wanted: { hour: number | null; key: string; overlay: boolean } | undefined;
    const reconcile = async (hour: number | null, key: string, overlay: boolean) => {
      wanted = { hour, key, overlay };
      if (syncing || key === requested || stopped) return;
      syncing = true;
      try {
        await syncDailyPracticeAlarms(hour, overlay);
        requested = key;
      } catch {
        // Retry on resume or the next timer; don't interrupt the user on another page.
      } finally {
        syncing = false;
        if (wanted.key !== key) void reconcile(wanted.hour, wanted.key, wanted.overlay);
      }
    };
    const check = () => {
      const prefs = getPrefs();
      const token = getToken();
      const now = new Date();
      const date = dailyPracticeDate(now);
      const hour = dailyReminderHour(prefs.dailyReminderHour);
      const device = native && Boolean(token && prefs.dailyReminder && prefs.dailyReminderAndroid);
      if (native) {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
        const overlay = device && Boolean(prefs.dailyReminderOverlay);
        void reconcile(
          device ? hour : null,
          device ? [date, hour, tz, now.getTimezoneOffset(), overlay].join('|') : 'off',
          overlay
        );
      }

      if (!token || !prefs.dailyReminder) {
        setOpen(null);
        return;
      }
      setOpen((previous) => (previous?.date === date ? previous : null));
      if (document.visibilityState !== 'visible' || now.getHours() < hour) return;
      const key = 'daily-session:' + date;
      if (!claimNudge(date) || hasNotification(key)) return;
      const card = dailyPracticeForDate(date)!;
      const url = new URL(window.location.href);
      const alreadyOnCard =
        url.pathname === '/daily-session' && url.searchParams.has('daily-practice');
      notify({
        source: 'daily-session',
        title: DAILY_PRACTICE_TITLE,
        body: card.question,
        href: dailyPracticeHref(date),
        dedupeKey: key,
        toast: false,
        browser: !native,
      });
      if (!device && !alreadyOnCard && document.hasFocus()) setOpen(card);
    };
    const offPrefs = subscribeNotifications(check);
    const offAuth = onAuthChange(check);
    const first = window.setTimeout(check, 1000);
    const timer = window.setInterval(check, 30_000);
    const resume = () => {
      if (document.visibilityState !== 'visible') return;
      requested = undefined; // Android permission or time zone may have changed in Settings.
      check();
    };
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('focus', resume);
    return () => {
      stopped = true;
      window.clearTimeout(first);
      window.clearInterval(timer);
      offPrefs();
      offAuth();
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('focus', resume);
    };
  }, []);

  return open ? <PracticeNudge key={open.date} card={open} dismiss={() => setOpen(null)} /> : null;
}
