'use client';

import React, { useEffect, useState } from 'react';
import Icon from '@/components/ui/AppIcon';
import CompanionBubble from '../companion/CompanionBubble';
import { MOODS, SARASWATI_VANDANA, type Mood, type MoodId, type Shloka } from '../companion/content';
import { Ring, WeekStrip, clock, dayKey, difficultyTone, relativeDay, toneClass, type Tone } from '../components/ds';
import PlayerCard from './PlayerCard';
import Missions, { type Mission } from './Missions';
import TopicPicker from './TopicPicker';
import { CATEGORY_CHIPS, DIFFICULTY_OPTIONS, QUESTION_COUNT_OPTIONS, topicLabel, type PracticeRun } from './drill';
import { AI_BONUS, COMBO_BONUS, COMBO_FROM, FINISH_XP } from './progression';

const MOOD_LOOK: Record<string, { icon: string; tone: Tone }> = {
  energised: { icon: 'FireIcon', tone: 'gold' },
  calm: { icon: 'SunIcon', tone: 'jade' },
  tired: { icon: 'MoonIcon', tone: 'indigo' },
  anxious: { icon: 'HeartIcon', tone: 'indigo' },
};

const CUSTOM_TOPICS_KEY = 'labninja.practice.customTopics.v1';

function readCustomTopics(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(CUSTOM_TOPICS_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string' && x.trim().length > 0) : [];
  } catch {
    return [];
  }
}

/** The most a drill of n questions can earn: every answer scored 100, the combo from the third, the finish bonus. */
const maxRunXp = (n: number) => n * (10 + AI_BONUS) + Math.max(0, n - (COMBO_FROM - 1)) * COMBO_BONUS + FINISH_XP;

export interface PendingRun {
  category: string;
  difficulty: string;
  mission: string | null;
  index: number;
  total: number;
}

interface Props {
  // Player
  xp: number;
  todayXp: number;
  goal: number;
  onGoalChange: (xp: number) => void;
  // Missions and the drill in progress
  missions: Mission[];
  onMission: (m: Mission) => void;
  pending: PendingRun | null;
  onResume: () => void;
  onDiscard: () => void;
  // Builder
  category: string;
  onCategory: (v: string) => void;
  difficulty: string;
  onDifficulty: (v: string) => void;
  count: number;
  onCount: (n: number) => void;
  answerMode: 'write' | 'chat';
  onAnswerMode: (m: 'write' | 'chat') => void;
  matchCount: (category: string) => number;
  eligible: number;
  total: number;
  onStart: () => void;
  // Tailoring & AI-tuned generation (merged from Today mode)
  topics: string[];
  onTopics: (v: string[]) => void;
  companies: string[];
  onCompanies: (v: string[]) => void;
  cvText: string;
  onCvText: (v: string) => void;
  jdText: string;
  onJdText: (v: string) => void;
  uploadedFileName: string;
  uploadingResume: boolean;
  onResumeUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onGenerateAi: () => void;
  generatingAi: boolean;
  aiGenError: string | null;
  activeDays: Set<string>;
  streak: number;
  // Companion
  mood: MoodId | null;
  onMood: (m: MoodId) => void;
  companion: { text: string; mood: Mood; speaking: boolean; onSpeak: () => void; controls: React.ReactNode; on: boolean };
  spiritual: boolean;
  shloka: Shloka;
  history: PracticeRun[];
}

function BuilderDisclosure({ label, value, children }: { label: string; value: string; children: React.ReactNode }) {
  return (
    <details className="ds-disclosure pm-builder-disclosure">
      <summary className="flex min-h-12 items-center justify-between gap-3 px-5 py-2 sm:px-6">
        <span className="ds-h3">{label}</span>
        <span className="ml-auto text-right text-sm ds-muted">{value}</span>
        <Icon name="ChevronDownIcon" size={16} className="ds-caret ds-faint shrink-0" />
      </summary>
      <div className="px-5 pb-5 sm:px-6">{children}</div>
    </details>
  );
}

/** Practice home: your level and goal, one-tap missions, and the drill builder. */
export default function PracticeSetup(p: Props) {
  const [customTopics, setCustomTopics] = useState<string[]>([]);
  const [addingTopic, setAddingTopic] = useState(false);
  const [newTopic, setNewTopic] = useState('');

  useEffect(() => {
    setCustomTopics(readCustomTopics());
  }, []);

  const saveCustomTopics = (next: string[]) => {
    setCustomTopics(next);
    try {
      localStorage.setItem(CUSTOM_TOPICS_KEY, JSON.stringify(next));
    } catch {
      /* ignore storage errors */
    }
  };

  const addCustomTopic = () => {
    const trimmed = newTopic.trim();
    if (!trimmed) return;
    const existsInBuiltIn = CATEGORY_CHIPS.some(
      (c) => c.value.toLowerCase() === trimmed.toLowerCase() || c.label.toLowerCase() === trimmed.toLowerCase()
    );
    const existsInCustom = customTopics.some((t) => t.toLowerCase() === trimmed.toLowerCase());
    if (!existsInBuiltIn && !existsInCustom) {
      saveCustomTopics([...customTopics, trimmed]);
    }
    p.onCategory(trimmed);
    if (!p.topics.some((t) => t.toLowerCase() === trimmed.toLowerCase())) {
      p.onTopics([...p.topics, trimmed]);
    }
    setNewTopic('');
    setAddingTopic(false);
  };

  const removeCustomTopic = (topic: string) => {
    saveCustomTopics(customTopics.filter((t) => t !== topic));
    if (p.category === topic) p.onCategory('All');
    p.onTopics(p.topics.filter((t) => t !== topic));
  };

  const startCount = Math.min(p.count, p.eligible || p.total);
  const level = DIFFICULTY_OPTIONS.find((d) => d.value === p.difficulty) ?? DIFFICULTY_OPTIONS[0];
  const minutes = Math.max(3, Math.round(startCount * 1.5));
  const topicName = p.category === 'All' ? 'Every topic' : topicLabel(p.category);

  const StartButton = (
    <button type="button" onClick={p.onStart} disabled={startCount === 0} className="ds-btn ds-btn-primary ds-btn-lg w-full">
      <Icon name="PlayIcon" size={18} variant="solid" />
      Start {startCount} question{startCount === 1 ? '' : 's'}
    </button>
  );

  // Deepu and the mood picker: in the flow on a phone (before the builder it sizes), in the side column on a wide screen.
  const deepu = (where: 'flow' | 'side') => (
    <section className="ds-card" aria-labelledby={`pm-mood-${where}`}>
      <div className="p-5">
        <div className="flex items-center gap-2">
          <CompanionBubble
            text={p.companion.text}
            mood={p.companion.mood}
            speaking={p.companion.speaking}
            onSpeak={p.companion.onSpeak}
            className="min-w-0 flex-1"
          />
          {!p.companion.on && <span className="flex-1" />}
          {p.companion.controls}
        </div>
        <div className="mt-4">
          <p id={`pm-mood-${where}`} className="text-sm font-medium ds-ink">
            How are you feeling?
          </p>
          <p className="text-xs ds-faint">Deepu sizes the drill to match.</p>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-2" role="group" aria-labelledby={`pm-mood-${where}`}>
          {MOODS.map((m) => {
            const look = MOOD_LOOK[m.id];
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => p.onMood(m.id)}
                aria-pressed={p.mood === m.id}
                className={`ds-option ds-option-compact ${toneClass(look.tone)}`}
              >
                <span className="ds-icon-tile ds-icon-tile-sm">
                  <Icon name={look.icon} size={16} variant={p.mood === m.id ? 'solid' : 'outline'} />
                </span>
                <span className="text-xs font-medium ds-ink">{m.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );

  return (
    <div className="grid gap-5 pb-[8rem] lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-x-[1.75rem] lg:pb-8">
      <div className="min-w-0 space-y-[1.5rem]">
        {p.pending && (
          <section className="ds-card-raised flex flex-wrap items-center gap-4 p-4 ds-enter" aria-label="Drill in progress">
            <Ring value={p.pending.index / p.pending.total} size={48} tone="jade" label={`${p.pending.index} of ${p.pending.total} done`}>
              <span className="text-[11px] font-medium ds-ink ds-num">
                {p.pending.index}/{p.pending.total}
              </span>
            </Ring>
            <div className="min-w-0 flex-1">
              <p className="ds-h3">You have a drill in progress</p>
              <p className="text-sm ds-muted">
                {p.pending.mission ??
                  `${p.pending.category === 'All' ? 'Every topic' : topicLabel(p.pending.category)}, ${
                    p.pending.difficulty === 'All' ? 'mixed level' : p.pending.difficulty.toLowerCase()
                  }`}
                . Question {p.pending.index + 1} of {p.pending.total}.
              </p>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={p.onDiscard} className="ds-btn ds-btn-ghost">
                Discard
              </button>
              <button type="button" onClick={p.onResume} className="ds-btn ds-btn-primary">
                Resume
              </button>
            </div>
          </section>
        )}

        <PlayerCard xp={p.xp} todayXp={p.todayXp} goal={p.goal} onGoalChange={p.onGoalChange} />

        {p.missions.length > 0 && <Missions missions={p.missions} onStart={p.onMission} />}

        <div className="lg:hidden">{deepu('flow')}</div>

        <section aria-labelledby="pm-build-title">
          <div className="ds-section-head">
            <h2 id="pm-build-title">Build your own drill</h2>
            <span>
              <span className="ds-num">{p.eligible}</span> matching
            </span>
          </div>
          <div className="ds-card pm-builder">
            <BuilderDisclosure label="Topic" value={topicName}>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4" role="group" aria-label="Topic">
                {CATEGORY_CHIPS.map((c) => {
                  const n = p.matchCount(c.value);
                  return (
                    <button
                      key={c.value}
                      type="button"
                      onClick={() => p.onCategory(c.value)}
                      aria-pressed={p.category === c.value}
                      className={`ds-option ds-option-stack ${toneClass(c.tone)}`}
                    >
                      <span className="ds-icon-tile">
                        <Icon name={c.icon} size={19} />
                      </span>
                      <span>
                        <span className="block text-sm font-medium leading-snug ds-ink">{c.label}</span>
                        <span className="block text-xs ds-faint ds-num">
                          {n} question{n === 1 ? '' : 's'}
                        </span>
                      </span>
                      <Icon name="CheckCircleIcon" size={18} variant="solid" className="ds-check" />
                    </button>
                  );
                })}
                {customTopics.map((topic) => {
                  const n = p.matchCount(topic);
                  return (
                    <div key={topic} className="relative">
                      <button
                        type="button"
                        onClick={() => p.onCategory(topic)}
                        aria-pressed={p.category === topic}
                        className={`ds-option ds-option-stack w-full ${toneClass('indigo')}`}
                      >
                        <span className="ds-icon-tile">
                          <Icon name="TagIcon" size={19} />
                        </span>
                        <span>
                          <span className="block truncate text-sm font-medium leading-snug ds-ink">{topic}</span>
                          <span className="block text-xs ds-faint ds-num">
                            {n} question{n === 1 ? '' : 's'}
                          </span>
                        </span>
                        <Icon name="CheckCircleIcon" size={18} variant="solid" className="ds-check" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeCustomTopic(topic);
                        }}
                        aria-label={`Remove topic ${topic}`}
                        title={`Remove ${topic}`}
                        className="absolute right-2 top-2 inline-flex h-5 w-5 items-center justify-center rounded-full text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                      >
                        <Icon name="XMarkIcon" size={12} />
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="mt-3">
                {addingTopic ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={newTopic}
                      onChange={(e) => setNewTopic(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addCustomTopic();
                        } else if (e.key === 'Escape') {
                          setAddingTopic(false);
                          setNewTopic('');
                        }
                      }}
                      placeholder="e.g. Kubernetes, Transformers, Leadership…"
                      aria-label="New topic name"
                      maxLength={60}
                      autoFocus
                      className="ds-field min-w-[12rem] flex-1"
                    />
                    <button
                      type="button"
                      onClick={addCustomTopic}
                      disabled={!newTopic.trim()}
                      className="ds-btn ds-btn-primary ds-btn-sm"
                    >
                      Add
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAddingTopic(false);
                        setNewTopic('');
                      }}
                      className="ds-btn ds-btn-ghost ds-btn-sm"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setAddingTopic(true)}
                    className="ds-btn ds-btn-ghost ds-btn-sm"
                  >
                    <Icon name="PlusIcon" size={15} />
                    <span>Add topic</span>
                  </button>
                )}
              </div>
            </BuilderDisclosure>

            <BuilderDisclosure label="Level" value={level.label}>
              <div className="ds-seg" role="group" aria-label="Level">
                {DIFFICULTY_OPTIONS.map((d) => (
                  <button key={d.value} type="button" aria-pressed={p.difficulty === d.value} onClick={() => p.onDifficulty(d.value)}>
                    {d.label}
                  </button>
                ))}
              </div>
            </BuilderDisclosure>

            <BuilderDisclosure label="Length" value={`${p.count} questions`}>
              <div className="ds-seg" role="group" aria-label="Number of questions">
                {QUESTION_COUNT_OPTIONS.map((n) => (
                  <button key={n} type="button" aria-pressed={p.count === n} onClick={() => p.onCount(n)} className="ds-num">
                    {n}
                  </button>
                ))}
              </div>
            </BuilderDisclosure>

            <div className="pm-builder-part">
              <h3 className="ds-h3 mb-3">How you&apos;ll answer</h3>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {(
                  [
                    ['write', 'PencilSquareIcon', 'indigo', 'Write it out', 'Type or dictate, then the AI scores it.'],
                    ['chat', 'ChatBubbleLeftRightIcon', 'jade', 'Talk it through', 'Learn with the AI tutor, then get scored.'],
                  ] as const
                ).map(([m, icon, tone, title, sub]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => p.onAnswerMode(m)}
                    aria-pressed={p.answerMode === m}
                    className={`ds-option ${toneClass(tone)}`}
                  >
                    <span className="ds-icon-tile">
                      <Icon name={icon} size={19} />
                    </span>
                    <span className="min-w-0 pr-5">
                      <span className="block text-sm font-medium ds-ink">{title}</span>
                      <span className="block text-xs leading-snug ds-faint">{sub}</span>
                    </span>
                    <Icon name="CheckCircleIcon" size={18} variant="solid" className="ds-check" />
                  </button>
                ))}
              </div>
            </div>

            <div className="pm-builder-part">
              <details
                className="ds-disclosure"
                open={!!p.cvText.trim() || !!p.jdText.trim()}
              >
                <summary className="flex cursor-pointer list-none items-center gap-3">
                  <span className="ds-icon-tile ds-icon-tile-sm ds-tone-indigo">
                    <Icon name="BriefcaseIcon" size={16} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium ds-ink">
                      Tailor to resume, role &amp; focus topics
                    </span>
                    <span className="block text-xs ds-faint">
                      {[
                        p.cvText.trim() && 'Resume added',
                        p.jdText.trim() && 'Job added',
                        p.topics.length > 0 && `${p.topics.length} topic${p.topics.length === 1 ? '' : 's'}`,
                        p.companies.length > 0 && `${p.companies.length} compan${p.companies.length === 1 ? 'y' : 'ies'}`,
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'Optional — used when generating an AI-tuned set'}
                    </span>
                  </span>
                  <Icon name="ChevronDownIcon" size={16} className="ds-caret ds-faint flex-shrink-0" />
                </summary>
                <div className="mt-4 space-y-4 border-t border-[var(--ds-line)] pt-4">
                  <TopicPicker
                    value={p.topics}
                    onChange={p.onTopics}
                    companies={p.companies}
                    onCompaniesChange={p.onCompanies}
                  />
                  <div>
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="pm-cv-text" className="text-sm font-medium ds-ink">
                        Resume or project context
                      </label>
                      <label className="ds-btn ds-btn-secondary ds-btn-sm cursor-pointer">
                        <Icon name="DocumentArrowUpIcon" size={15} />
                        {p.uploadingResume ? 'Reading…' : 'Upload PDF, DOCX or TXT'}
                        <input
                          type="file"
                          accept=".pdf,.docx,.txt,.md"
                          className="hidden"
                          onChange={p.onResumeUpload}
                          disabled={p.uploadingResume}
                        />
                      </label>
                    </div>
                    {p.uploadedFileName && (
                      <p className="mb-2 flex items-center gap-1.5 text-xs font-medium ds-tone-jade ds-tone-text">
                        <Icon name="CheckCircleIcon" size={14} variant="solid" />
                        {p.uploadedFileName}
                      </p>
                    )}
                    <textarea
                      id="pm-cv-text"
                      rows={3}
                      value={p.cvText}
                      onChange={(e) => p.onCvText(e.target.value)}
                      placeholder="Paste your resume or a few lines about your projects…"
                      className="ds-field resize-y"
                    />
                  </div>
                  <div>
                    <label htmlFor="pm-jd-text" className="mb-2 block text-sm font-medium ds-ink">
                      Job description
                    </label>
                    <textarea
                      id="pm-jd-text"
                      rows={3}
                      value={p.jdText}
                      onChange={(e) => p.onJdText(e.target.value)}
                      placeholder="Paste the role you're preparing for…"
                      className="ds-field resize-y"
                    />
                  </div>
                </div>
              </details>
            </div>
          </div>
        </section>
      </div>

      <aside className="space-y-4 lg:sticky lg:top-[5.5rem] lg:self-start">
        <section className="ds-card-raised p-5" aria-labelledby="pm-summary-title">
          <p className="ds-eyebrow">Your drill</p>
          <p id="pm-summary-title" className="ds-h2 mt-1.5">
            {startCount} question{startCount === 1 ? '' : 's'}
          </p>
          <p className="mt-0.5 text-sm ds-muted">{p.category === 'All' ? 'Across every topic' : `From ${topicLabel(p.category)}`}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <span className={`ds-chip ${toneClass(difficultyTone(level.value))}`}>
              <span className="ds-dot" aria-hidden="true" />
              {level.value === 'All' ? 'Mixed level' : level.label}
            </span>
            <span className="ds-chip ds-tone-neutral">
              <Icon name="ClockIcon" size={13} />
              about {minutes} min
            </span>
            <span className="ds-chip ds-tone-gold">
              <Icon name="SparklesIcon" size={13} variant="solid" />
              up to <span className="ds-num">{maxRunXp(startCount)}</span> XP
            </span>
          </div>
          {p.eligible === 0 && p.total > 0 ? (
            <p className="mt-3 text-xs ds-faint">Nothing matches exactly, so other questions are mixed in.</p>
          ) : (
            p.eligible < p.count && (
              <p className="mt-3 text-xs ds-faint">
                Only {p.eligible} question{p.eligible === 1 ? '' : 's'} match this topic and level, so the drill is shorter.
              </p>
            )
          )}
          <div className="mt-5 hidden space-y-2 lg:block">
            {StartButton}
            <button
              type="button"
              onClick={p.onGenerateAi}
              disabled={p.generatingAi}
              className="ds-btn ds-btn-soft ds-tone-indigo w-full"
            >
              {p.generatingAi ? (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />
              ) : (
                <Icon name="SparklesIcon" size={16} variant="solid" />
              )}
              {p.generatingAi ? 'Generating AI set…' : 'Generate AI-tuned 10'}
            </button>
          </div>
          {p.aiGenError && (
            <p role="alert" className="mt-2.5 text-xs ds-tone-rose ds-tone-text">
              {p.aiGenError}
            </p>
          )}
          <p className="mt-3 text-xs leading-relaxed ds-faint">
            AI-checked answers earn up to {10 + AI_BONUS} XP, self-graded ones up to 6. Three nailed in a row adds {COMBO_BONUS}.
          </p>
        </section>

        <section className="ds-card p-5" aria-labelledby="pm-week-title">
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h3 id="pm-week-title" className="ds-h3">
              This week
            </h3>
            <span className="text-xs font-medium ds-faint ds-num">
              {p.streak > 1 ? `${p.streak}-day streak` : 'Daily rhythm'}
            </span>
          </div>
          <WeekStrip activeDays={p.activeDays} />
        </section>

        <div className="hidden lg:block">{deepu('side')}</div>

        {p.spiritual && (
          <details className="ds-card ds-disclosure group p-5">
            <summary className="flex items-center gap-3">
              <span className="ds-icon-tile ds-icon-tile-sm ds-tone-gold">
                <Icon name="SunIcon" size={16} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium ds-ink">Today&apos;s thought</span>
                <span className="block text-sm italic ds-muted">{p.shloka.sanskrit}</span>
              </span>
              <Icon name="ChevronDownIcon" size={16} className="ds-caret ds-faint" />
            </summary>
            <div className="mt-3 space-y-2 pl-[2.75rem]">
              <p className="text-sm ds-ink">
                {p.shloka.meaning} <span className="ds-faint">({p.shloka.source})</span>
              </p>
              <p className="text-xs ds-faint">
                Before you start: <span className="italic">{SARASWATI_VANDANA}</span>
              </p>
            </div>
          </details>
        )}

        {p.history.length > 0 && (
          <section aria-labelledby="pm-history-title">
            <div className="ds-section-head">
              <h3 id="pm-history-title">Recent drills</h3>
              <span>Last {p.history.length}</span>
            </div>
            <ul className="ds-list" data-icons="true">
              {p.history.map((h) => {
                const score = h.avgScore ?? h.accuracy;
                return (
                  <li key={h.at} className="ds-list-row">
                    <Ring
                      value={score / 100}
                      size={34}
                      stroke={3.5}
                      tone={score >= 70 ? 'jade' : score >= 40 ? 'gold' : 'rose'}
                      label={h.avgScore !== undefined ? `Average score ${score}` : `${score}% accuracy`}
                    >
                      <span className="text-[10px] font-medium ds-muted ds-num">{score}</span>
                    </Ring>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium ds-ink">
                        {h.mission ??
                          `${h.category === 'All' ? 'Mixed topics' : topicLabel(h.category)}, ${
                            h.difficulty === 'All' ? 'any level' : h.difficulty.toLowerCase()
                          }`}
                      </span>
                      <span className="block text-xs ds-faint">
                        {relativeDay(dayKey(new Date(h.at)))}, {h.total} questions, {clock(h.seconds)}
                      </span>
                    </span>
                    <span className="ds-chip ds-tone-gold ds-num">+{h.xp}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </aside>

      {/* Phone: the start button sits in a bar at the bottom */}
      <div className="lg:hidden">
        <div className="ds-actionbar">
          <div className="mx-auto flex max-w-xl items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium ds-ink">
                {topicName}, {level.value === 'All' ? 'mixed level' : level.label.toLowerCase()}
              </p>
              <p className="text-xs ds-faint">
                {startCount} question{startCount === 1 ? '' : 's'}, about {minutes} min
              </p>
            </div>
            <div className="w-[11.5rem]">{StartButton}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
