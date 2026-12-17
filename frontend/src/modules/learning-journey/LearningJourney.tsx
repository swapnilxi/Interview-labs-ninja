'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import Icon from '@/components/ui/AppIcon';
import { useAuth } from '@/contexts/AuthContext';
import { useLabProgress } from '../labs/common/useLabProgress';
import {
  cataloguePatterns,
  completionTime,
  EMPTY_EVIDENCE,
  learningStreak,
  mastery,
  scheduleReview,
  STAGES,
  topicHref,
} from './model';
import { useJourney, useJourneyCatalogue } from './useJourney';
import Roadmap from './Roadmap';
import SavedConcepts from './SavedConcepts';
import SavedCode from './SavedCode';
import RevisionExercise from './RevisionExercise';
import MistakeNotebook from './MistakeNotebook';
import styles from './journey.module.css';

export const JOURNEY_TABS = [
  { id: 'journey', label: 'My Journey', icon: 'MapIcon' },
  { id: 'library', label: 'Learning Library', icon: 'BookOpenIcon' },
  { id: 'practice', label: 'Practice Arena', icon: 'CommandLineIcon' },
  { id: 'revision', label: 'Smart Revision', icon: 'ArrowPathIcon' },
  { id: 'mistakes', label: 'Mistake Notebook', icon: 'PencilSquareIcon' },
  { id: 'saved', label: 'Saved Concepts', icon: 'BookmarkIcon' },
  { id: 'readiness', label: 'Interview Readiness', icon: 'ChartBarIcon' },
] as const;

export default function LearningJourney() {
  const params = useSearchParams();
  const router = useRouter();
  const requested = params.get('tab');
  const view = JOURNEY_TABS.find((item) => item.id === requested) ?? JOURNEY_TABS[0];
  const { user } = useAuth();
  const { topics, failed, reload } = useJourneyCatalogue();
  const progress = useLabProgress('dsa');
  const { data, update } = useJourney();
  const [revisionId, setRevisionId] = useState<string | null>(null);
  const now = Date.now();
  const known = topics ?? [];
  const due = known.filter(({ id }) => (data.evidence[id]?.review?.due ?? Infinity) <= now);
  const scheduled = known
    .filter(({ id }) => data.evidence[id]?.review)
    .sort((a, b) => data.evidence[a.id].review!.due - data.evidence[b.id].review!.due);
  const completed = known.filter(({ id }) => progress.isDone(id));
  const evidence = known.flatMap(({ id }) => (data.evidence[id] ? [data.evidence[id]] : []));
  const assessed = evidence.flatMap((item) => Object.values(item.attempts));
  const independent = assessed.filter((item) => !item.assisted);
  const independentSolved = evidence.filter((item) => item.independentSolvedAt).length;
  const independentAttempted = evidence.filter(
    (item) => item.independentAttemptedAt || item.independentSolvedAt
  ).length;
  const patterns = cataloguePatterns(known);
  const mastered = patterns.filter(({ problems }) =>
    problems.every(
      ({ id }) =>
        mastery(data.evidence[id], Boolean(data.visits[id]), progress.isDone(id)) === 'Mastered'
    )
  );
  const active = known.find(({ id }) => id === data.position?.topicId);
  const next = known.find(({ id }) => !progress.isDone(id));
  const week = new Date(now);
  week.setHours(0, 0, 0, 0);
  week.setDate(week.getDate() - ((week.getDay() + 6) % 7));
  const completionTimes = completed.map(({ id }) => completionTime(progress.completedAt(id)));
  const weekly = completionTimes.filter((time) => time >= week.getTime() && time <= now).length;
  const streak = learningStreak(
    [...Object.values(data.visits), ...completionTimes, ...assessed.map(({ at }) => at)],
    now
  );
  const activeSubtopic = active?.subtopics.find(({ id }) => id === data.position?.subtopicId);
  const activeStage = STAGES.find(({ id }) => id === data.position?.stage);
  const revision = known.find(({ id }) => id === revisionId);
  const suggested = active ?? next;
  const firstName = user?.display_name?.trim().split(/\s+/)[0];
  const describe =
    view.id === 'journey'
      ? data.objective || 'A study path for data structures, algorithms, and technical interviews.'
      : view.id === 'readiness'
        ? 'Review the evidence from your practice, quizzes, and recall sessions.'
        : view.id === 'revision'
          ? 'Recall what you learned and schedule the next review.'
          : null;

  const stats = (
    <dl className={styles.stats}>
      <div>
        <dt>Problems completed</dt>
        <dd>{progress.loaded && !progress.loadFailed ? completed.length : '—'}</dd>
      </div>
      <div>
        <dt>Patterns mastered</dt>
        <dd>{mastered.length}</dd>
      </div>
      <div>
        <dt>Learning streak</dt>
        <dd>
          {streak} <small>{streak === 1 ? 'day' : 'days'}</small>
        </dd>
      </div>
      <div>
        <dt>Due for revision</dt>
        <dd>{due.length}</dd>
      </div>
      <div>
        <dt>Independent solve rate</dt>
        <dd>
          {independentAttempted
            ? `${Math.round((100 * independentSolved) / independentAttempted)}%`
            : '—'}
        </dd>
      </div>
      <div>
        <dt>Completed this week</dt>
        <dd>{progress.loaded && !progress.loadFailed ? weekly : '—'}</dd>
      </div>
    </dl>
  );

  return (
    <main className={styles.page} id="journey-main">
      <div className={styles.container}>
        <nav aria-label="Learning workspace" className={styles.workspaceTabs}>
          {JOURNEY_TABS.map((item) => (
            <Link
              href={item.id === 'journey' ? '/journey' : `/journey?tab=${item.id}`}
              key={item.id}
              aria-current={view.id === item.id ? 'page' : undefined}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <label className={styles.workspaceSelect}>
          <span>Learning workspace</span>
          <select
            value={view.id}
            onChange={(event) => {
              const destination = event.target.value;
              router.push(destination === 'journey' ? '/journey' : `/journey?tab=${destination}`);
            }}
          >
            {JOURNEY_TABS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <header className={styles.intro}>
          <p className={styles.meta}>
            {view.id === 'journey' && firstName ? `Welcome, ${firstName}` : 'Learning workspace'}
          </p>
          <h1>{view.label}</h1>
          {describe && <p>{describe}</p>}
        </header>

        {failed && (
          <div role="alert" className={styles.surface}>
            <p>The DSA catalogue could not load.</p>
            <button type="button" className={styles.button} onClick={reload}>
              Retry
            </button>
          </div>
        )}
        {!topics && !failed && (
          <div className={styles.skeleton} role="status">
            <span className="sr-only">Loading the DSA catalogue</span>
          </div>
        )}

        {topics && progress.loadFailed && (
          <p role="status" className={styles.meta}>
            Server completion history is unavailable. Refresh to try again.
          </p>
        )}
        {topics && view.id === 'readiness' && (
          <>
            {stats}
            {view.id === 'readiness' && (
              <section className={styles.surface}>
                <h2>What your mastery level means</h2>
                <p>
                  {independent.length
                    ? `${independent.filter(({ correct }) => correct).length} of ${independent.length} first, unassisted quiz answers were correct.`
                    : 'Answer quiz questions without hints to build an accuracy record.'}
                </p>
                <p>
                  Proficient requires at least three independent quiz answers with 75% accuracy or
                  better. Mastered also requires a verified independent coding solve and two
                  successful recalls.
                </p>
                <div className={styles.patternActions}>
                  <Link className={styles.primary} href="/journey?tab=practice">
                    Practice independently
                  </Link>
                  <Link className={styles.button} href="/journey?tab=practice&mode=interview">
                    Mock interviews
                  </Link>
                </div>
              </section>
            )}
          </>
        )}

        {topics && view.id === 'journey' && (
          <>
            <div className={styles.today}>
              <section className={styles.resume}>
                <p className={styles.meta}>{active ? 'Continue learning' : 'Recommended next'}</p>
                <h2>{suggested?.name ?? 'You’re caught up'}</h2>
                {suggested && (
                  <>
                    <p>
                      {suggested.category} · {activeStage?.title ?? 'Understand'}
                      {activeSubtopic && ` · ${activeSubtopic.name}`}
                    </p>
                    {activeStage && (
                      <progress
                        aria-label="Current stage"
                        max={STAGES.length}
                        value={STAGES.indexOf(activeStage) + 1}
                      />
                    )}
                    {active && data.position && (
                      <p className={styles.meta}>
                        Last opened {new Date(data.position.at).toLocaleDateString()}
                      </p>
                    )}
                    <Link
                      href={topicHref(
                        suggested.id,
                        active ? data.position?.stage : undefined,
                        active ? data.position?.subtopicId : undefined
                      )}
                      className={styles.primary}
                    >
                      {active ? 'Continue learning' : 'Start learning'}
                      <Icon name="ArrowRightIcon" size={16} />
                    </Link>
                  </>
                )}
              </section>
              <section className={styles.daily}>
                <div className={styles.sectionHead}>
                  <h2>Today’s plan</h2>
                  <select
                    aria-label="Daily study duration"
                    value={data.minutes}
                    onChange={(event) =>
                      update((current) => ({ ...current, minutes: Number(event.target.value) }))
                    }
                  >
                    {[15, 30, 45, 60, 90].map((minutes) => (
                      <option key={minutes} value={minutes}>
                        {minutes} min
                      </option>
                    ))}
                  </select>
                </div>
                <ul className={styles.plan}>
                  {suggested && (
                    <li>
                      <Link
                        href={topicHref(
                          suggested.id,
                          active ? data.position?.stage : undefined,
                          active ? data.position?.subtopicId : undefined
                        )}
                      >
                        <Icon name="BookOpenIcon" size={16} />
                        {active ? 'Continue your current problem' : 'Learn a new concept'}
                      </Link>
                    </li>
                  )}
                  <li>
                    <Link href="/journey?tab=revision">
                      <Icon name="ArrowPathIcon" size={16} />
                      {due.length
                        ? `Review ${Math.min(due.length, data.minutes >= 30 ? 2 : 1)} due concept${due.length >= 2 && data.minutes >= 30 ? 's' : ''}`
                        : 'Check your revision schedule'}
                    </Link>
                  </li>
                  {data.minutes >= 30 && (
                    <li>
                      <Link href="/journey?tab=practice">
                        <Icon name="CommandLineIcon" size={16} />
                        Solve a problem independently
                      </Link>
                    </li>
                  )}
                  {data.minutes >= 45 && (
                    <li>
                      <Link href="/daily-session">
                        <Icon name="ChatBubbleLeftRightIcon" size={16} />
                        Try an interview follow-up
                      </Link>
                    </li>
                  )}
                </ul>
                <details className={styles.planSettings}>
                  <summary>Edit learning objective</summary>
                  <form
                    className={styles.exercise}
                    onSubmit={(event) => {
                      event.preventDefault();
                      const objective = String(
                        new FormData(event.currentTarget).get('objective') ?? ''
                      ).trim();
                      update((current) => ({ ...current, objective }));
                      event.currentTarget.closest('details')?.removeAttribute('open');
                    }}
                  >
                    <label>
                      Your objective
                      <textarea
                        name="objective"
                        defaultValue={data.objective}
                        maxLength={180}
                        rows={2}
                        placeholder="Prepare for senior engineering interviews"
                      />
                    </label>
                    <button className={styles.button}>Save objective</button>
                  </form>
                </details>
              </section>
            </div>
            {stats}
            <Roadmap topics={topics} data={data} progress={progress} now={now} />
          </>
        )}

        {topics && view.id === 'library' && (
          <>
            <div className={styles.patternActions}>
              <Link className={styles.button} href="/labs">
                All labs and projects
              </Link>
              <Link className={styles.button} href="/dsa-lab">
                DSA Wiki and week plan
              </Link>
              <Link className={styles.button} href="/dsa-lab/manage">
                Manage DSA catalogue
              </Link>
            </div>
            {known.some(({ id }) => data.visits[id]) && (
              <section className={styles.surface}>
                <h2>Recently visited</h2>
                <div className={styles.patternActions}>
                  {[...known]
                    .filter(({ id }) => data.visits[id])
                    .sort((a, b) => data.visits[b.id] - data.visits[a.id])
                    .slice(0, 5)
                    .map((topic) => (
                      <Link className={styles.button} key={topic.id} href={topicHref(topic.id)}>
                        {topic.name}
                      </Link>
                    ))}
                </div>
              </section>
            )}
            <SavedCode topics={topics} />
            <Roadmap
              key="library"
              topics={topics}
              data={data}
              progress={progress}
              now={now}
              library
            />
          </>
        )}

        {topics && view.id === 'practice' && (
          <>
            {params.get('mode') === 'interview' && (
              <div className={styles.surface}>
                <h2>Mock interview</h2>
                <p>
                  Work through clarification, your approach, implementation, and a follow-up under a
                  time limit.
                </p>
                {next && (
                  <Link className={styles.primary} href={`${topicHref(next.id)}&mode=interview`}>
                    Start a mock interview
                  </Link>
                )}
                <Link className={styles.button} href="/daily-session?tab=practice">
                  Open Daily Session practice
                </Link>
              </div>
            )}
            <Roadmap
              key="practice"
              topics={topics}
              data={data}
              progress={progress}
              now={now}
              practice
            />
          </>
        )}

        {topics && view.id === 'revision' && (
          <section className={styles.surface} aria-labelledby="revision-heading">
            <h2 id="revision-heading">Review queue</h2>
            {!scheduled.length && (
              <p className={styles.empty}>
                Answer a quiz or schedule a review from a problem’s Master and recall stage.
              </p>
            )}
            <ul className={styles.plainList}>
              {scheduled.map((topic) => (
                <li key={topic.id}>
                  <div className={styles.sectionHead}>
                    <div>
                      <h3>{topic.name}</h3>
                      <p>
                        {topic.category} ·{' '}
                        {due.includes(topic)
                          ? 'Due now'
                          : `Due ${new Date(data.evidence[topic.id].review!.due).toLocaleDateString()}`}
                      </p>
                    </div>
                    <button
                      className={styles.button}
                      type="button"
                      aria-expanded={revisionId === topic.id}
                      onClick={() => setRevisionId(revisionId === topic.id ? null : topic.id)}
                    >
                      {revisionId === topic.id ? 'Close review' : 'Recall now'}
                    </button>
                  </div>
                  {revision?.id === topic.id && (
                    <RevisionExercise
                      key={topic.id}
                      topic={topic}
                      onGrade={(grade) => {
                        update((current) => {
                          const evidence = current.evidence[topic.id] ?? EMPTY_EVIDENCE;
                          return {
                            ...current,
                            evidence: {
                              ...current.evidence,
                              [topic.id]: {
                                ...evidence,
                                review: scheduleReview(evidence.review, grade, Date.now()),
                              },
                            },
                          };
                        });
                        setRevisionId(null);
                      }}
                    />
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {topics && view.id === 'mistakes' && (
          <MistakeNotebook topics={topics} data={data} update={update} />
        )}

        {topics && view.id === 'saved' && (
          <SavedConcepts topics={topics} savedTopics={data.savedTopics} />
        )}
      </div>
    </main>
  );
}
