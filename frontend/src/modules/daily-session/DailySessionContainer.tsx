'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Icon from '@/components/ui/AppIcon';
import { DailyPracticeAnswer, getDailyPracticeStreak } from '@/components/ui/DailyPracticeReminder';
import { dailyPracticeDate, dailyPracticeForDate } from '@/lib/reminders/dailyPractice';
import { DailySessionRunner, PracticeMode, UnifiedPractice } from './practice';
import DailySessionTabSwitcher, {
  DailySessionTab,
  tabHref,
} from './components/DailySessionTabSwitcher';
import QuickPractice from './components/QuickPractice';
import ProgressDashboardInteractive from '@/modules/progress-dashboard/ProgressDashboardModule';
import QuestionBankInteractive from '@/modules/question-bank/QuestionBankModule';
import SwapnilxiSpace from './components/SwapnilxiSpace';
import { useCompanionStats } from './companion/useCompanion';
import './daily-session.css';
import './styles/insights.css';
import './styles/blitz-space.css';
import './styles/practice.css';

const TAB_HEADER: Record<DailySessionTab, { title: string; subtitle: string }> = {
  practice: {
    title: 'Practice',
    subtitle:
      "Today's 10 AI-tuned questions, one-tap missions, and custom drills with instant AI scoring and tutor.",
  },
  'quick-practice': {
    title: 'Quick blitz',
    subtitle: 'Rapid flashcards with instant model answers. Great for a five-minute gap.',
  },
  progress: {
    title: 'Your progress',
    subtitle: 'Readiness, streaks and how each skill is trending.',
  },
  'question-bank': {
    title: 'Question bank',
    subtitle: "Every question you've seen, searchable and filterable.",
  },
  myspace: {
    title: 'My Space',
    subtitle: 'Your private notes, targets and custom questions.',
  },
  'swapnilxi-space': {
    title: 'Creator space',
    subtitle: 'Creator controls, direct database ingestion and roadmap notes.',
  },
};

const VALID_TABS: DailySessionTab[] = [
  'practice',
  'quick-practice',
  'progress',
  'question-bank',
  'myspace',
  'swapnilxi-space',
];

/** "Good evening · Saturday, 14 November". Computed after mount so the server and browser never disagree. */
/** Today's date for the line above the title (client-side, so the server's clock and time zone never show). */
function useToday() {
  const [text, setText] = useState('');
  useEffect(() => {
    setText(new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }));
  }, []);
  return text;
}

function DailySessionContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { stats } = useCompanionStats();
  const today = useToday();
  const [practiceDate, setPracticeDate] = useState<string | null>(null);
  const [practiceOffset, setPracticeOffset] = useState(0);
  const [practiceStreak, setPracticeStreak] = useState(0);
  useEffect(() => {
    setPracticeStreak(getDailyPracticeStreak().count);
    const refresh = () => setPracticeDate(dailyPracticeDate());
    refresh();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    const timer = window.setInterval(refresh, 60_000);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
      window.clearInterval(timer);
    };
  }, []);
  const linkedDate = searchParams.get('daily-practice');
  const activePracticeDate = practiceOffset > 0
    ? dailyPracticeDate(new Date(Date.now() + practiceOffset * 86_400_000))
    : (linkedDate || practiceDate);
  const practiceCard = activePracticeDate ? dailyPracticeForDate(activePracticeDate) : null;

  const rawTab = searchParams.get('tab');
  const tabParam = (rawTab === 'session' ? 'practice' : rawTab) as DailySessionTab | null;
  const hasSessionParam = searchParams.get('session') !== null;
  const hasRunOrDrillParam =
    searchParams.get('run') !== null || searchParams.get('practice') !== null;
  const showWarmup = !hasSessionParam && !hasRunOrDrillParam;

  // The URL is the source of truth for the tab, so Back/Forward, a reload and a shared link all land on the
  // same one. A missing or unknown ?tab= is the default tab (Practice).
  const activeTab: DailySessionTab =
    tabParam && VALID_TABS.includes(tabParam) ? tabParam : 'practice';

  // A hand-edited ?tab=zzz shows the default tab, so the address is corrected to match (replace: no history entry).
  useEffect(() => {
    if (rawTab && rawTab !== 'session' && !VALID_TABS.includes(rawTab as DailySessionTab))
      router.replace('/daily-session', { scroll: false });
  }, [rawTab, router]);

  const handleTabChange = (newTab: DailySessionTab) => {
    router.push(tabHref(newTab), { scroll: false });
  };

  // Focus mode: while a question is on screen (a session's quiz, a practice run) the page header steps aside,
  // like a lesson in a language app. The run's own top bar has the way out.
  const focused =
    activeTab === 'practice' &&
    ((hasSessionParam && searchParams.get('q') !== null) || searchParams.get('run') !== null);

  const meta = TAB_HEADER[activeTab] || TAB_HEADER.practice;

  useEffect(() => {
    if (!linkedDate || !practiceCard || activeTab !== 'practice' || !showWarmup) return;
    document.getElementById('daily-practice')?.scrollIntoView({ block: 'start' });
  }, [linkedDate, practiceCard?.date, activeTab, showWarmup]);

  // Focus mode on a phone also hides the app's floating tab bar (daily-session.css, html.ds-focus), so the run's
  // own action bar sits on the bottom edge. Leaving the run, or the page, brings it back.
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('ds-focus', focused);
    return () => root.classList.remove('ds-focus');
  }, [focused]);

  return (
    <div className="lab-page ds-skin min-h-screen pt-[60px]" data-accent-exempt="">
      {!focused && (
        <header className="ds-header">
          <div className="mx-auto max-w-[1200px] px-4 pt-[1rem] sm:px-[2rem] sm:pt-[2rem]">
            <div className="flex items-end justify-between gap-3 sm:gap-5">
              <div className="min-w-0 flex-1">
                <p className="ds-eyebrow hidden min-h-[1rem] truncate sm:block">{today}</p>
                <h1 className="ds-display sm:mt-1.5">{meta.title}</h1>
                <p className="ds-body mt-1 hidden max-w-[72ch] md:block">{meta.subtitle}</p>
              </div>
              <div className="ds-stats flex flex-shrink-0 items-center gap-1.5 sm:gap-2">
                <span className="ds-stat ds-tone-gold" title="Days in a row with a finished drill">
                  <Icon name="FireIcon" variant="solid" size={17} />
                  {stats.streak}
                  <small>day streak</small>
                </span>
                <span className="ds-stat ds-tone-indigo" title="Experience points from practice">
                  <Icon name="SparklesIcon" variant="solid" size={16} />
                  {stats.xp.toLocaleString()}
                  <small>XP</small>
                </span>
              </div>
            </div>
            <div className="mt-4 sm:mt-[1.5rem]">
              <DailySessionTabSwitcher activeTab={activeTab} />
            </div>
          </div>
        </header>
      )}

      <main
        className={`mx-auto max-w-[1200px] px-4 sm:px-[2rem] ${focused ? 'pb-[2rem]' : 'pb-[2rem] pt-[1.25rem] sm:pb-[3rem] sm:pt-[1.75rem]'}`}
      >
        {activeTab === 'practice' && showWarmup && practiceCard && (
          <section id="daily-practice" aria-labelledby="daily-practice-title"
            className="mb-5 scroll-mt-24 rounded-2xl border border-border bg-card p-4 text-card-foreground shadow-sm sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Icon name="AcademicCapIcon" size={20} />
                <h2 id="daily-practice-title" className="text-sm font-bold">Daily Practice</h2>
                {practiceStreak > 0 && (
                  <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                    🔥 {practiceStreak}-day streak
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPracticeOffset((n) => n + 1)}
                className="rounded-lg border border-border px-2.5 py-1 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground focus-ring"
              >
                Try another ↻
              </button>
            </div>
            <p className="mt-2 text-xs font-semibold text-muted-foreground">
              {practiceCard.topic} · 1 question{practiceOffset === 0 && linkedDate === practiceCard.date && practiceCard.date !== practiceDate ? ` · ${practiceCard.date}` : ''}
            </p>
            <p className="mb-3 mt-1 text-base font-semibold leading-snug">{practiceCard.question}</p>
            <DailyPracticeAnswer
              key={practiceCard.date}
              answer={practiceCard.answer}
              date={practiceCard.date}
              id="daily-practice-answer"
              onStreakChange={setPracticeStreak}
            />
          </section>
        )}
        {/* Keyed by section, so switching sections fades the new one in instead of swapping it abruptly. */}
        <div key={activeTab} className={focused ? undefined : 'ds-fade'}>
          {activeTab === 'practice' &&
            (hasSessionParam ? (
              <DailySessionRunner />
            ) : hasRunOrDrillParam ? (
              <PracticeMode onSwitchTab={handleTabChange} />
            ) : (
              <UnifiedPractice onSwitchTab={handleTabChange} />
            ))}
          {activeTab === 'quick-practice' && <QuickPractice />}
          {activeTab === 'progress' && <ProgressDashboardInteractive embedded />}
          {activeTab === 'question-bank' && <QuestionBankInteractive embedded />}
          {(activeTab === 'swapnilxi-space' || activeTab === 'myspace') && <SwapnilxiSpace />}
        </div>
      </main>
    </div>
  );
}

export default function DailySessionContainer() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-background pt-[60px] flex items-center justify-center">
          <div className="w-10 h-10 border-4 border-border border-t-primary rounded-full animate-spin" />
        </div>
      }
    >
      <DailySessionContent />
    </Suspense>
  );
}
