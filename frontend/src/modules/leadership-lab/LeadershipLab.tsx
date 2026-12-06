'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Icon from '@/components/ui/AppIcon';
import { labTileStyle } from '@/modules/labs/common/labSectionDefaults';
import ProjectSelector from '@/modules/labs/common/project/ProjectSelector';
import { apiJson } from '@/lib/http/apiClient';
import { buildUrl, useUrlState } from '@/lib/navigation/urlState';
import { catalogue, catalogueErrors, type Catalogue } from './catalogue';
import Lesson from './Lesson';
import Scenario from './Scenario';
import { Assessments, Journal, Reading } from './Workbook';
import { localDate, type LearnerRecord, type SaveRecord } from './records';

const tabs = [
  ['overview', 'Overview', 'HomeIcon'],
  ['journey', 'Learning Journey', 'MapIcon'],
  ['training', 'Daily Training', 'BookOpenIcon'],
  ['simulator', 'Leadership Simulator', 'ChatBubbleLeftRightIcon'],
  ['journal', 'Leadership Journal', 'PencilSquareIcon'],
  ['progress', 'Progress & Assessments', 'ChartBarIcon'],
  ['reading', 'Reading Room', 'BookmarkSquareIcon'],
] as const;

export default function LeadershipLab() {
  if (!catalogue)
    return (
      <main className="lab-page ll-shell">
        <section className="ll-panel" role="alert">
          <h1>Leadership Lab is unavailable</h1>
          <p>The published curriculum could not be loaded.</p>
          {process.env.NODE_ENV === 'development' && (
            <ul>
              {catalogueErrors.map((error) => (
                <li key={error}>{error}</li>
              ))}
            </ul>
          )}
        </section>
      </main>
    );
  return <Workbook data={catalogue} />;
}

function Workbook({ data }: { data: Catalogue }) {
  const { get, pathname } = useUrlState();
  const tab = tabs.find(([id]) => id === get('tab'))?.[0] ?? 'overview';
  const [records, setRecords] = useState<LearnerRecord[] | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState('');
  const saveLock = useRef(false);
  const [reload, setReload] = useState(0);
  const link = (section: typeof tab, extra = {}) =>
    buildUrl(pathname, '', { tab: section === 'overview' ? null : section, ...extra });

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    apiJson<LearnerRecord[]>('/leadership-data', { signal: controller.signal, cache: 'no-store' })
      .then((items) => {
        if (!controller.signal.aborted) setRecords(items);
      })
      .catch((reason) => {
        if (!controller.signal.aborted) setError(reason.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [reload]);

  const save: SaveRecord = async (kind, id, value) => {
    if (saveLock.current) return false;
    saveLock.current = true;
    setSaving(true);
    setError('');
    setSaved('');
    const previous = records?.find((item) => item.kind === kind && item.id === id);
    const data =
      kind === 'lesson' || kind === 'scenario'
        ? {
            ...value,
            studyDates: [...new Set([...(previous?.data.studyDates ?? []), localDate()])],
          }
        : value;
    try {
      const entry = await apiJson<LearnerRecord>('/leadership-data', {
        method: 'PUT',
        body: JSON.stringify({ kind, id, data }),
      });
      setRecords((current) => [
        entry,
        ...(current ?? []).filter((item) => item.kind !== kind || item.id !== id),
      ]);
      setSaved('Saved');
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save. Try again.');
      return false;
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  };

  const find = (kind: LearnerRecord['kind'], id: string) =>
    records?.find((item) => item.kind === kind && item.id === id);
  const lessonAttempt = (lessonId: string, scenarioId?: string) =>
    records?.find(
      (item) =>
        item.kind === 'scenario' &&
        item.data.lessonId === lessonId &&
        item.data.scenarioId === scenarioId
    );
  const sorted = [...data.lessons].sort((a, b) => a.day - b.day);
  const resume = records?.find(
    (record) =>
      record.kind === 'lesson' &&
      !record.data.complete &&
      sorted.some((lesson) => lesson.id === record.id)
  );
  const next =
    sorted.find((lesson) => lesson.id === resume?.id) ??
    sorted.find((lesson) => !find('lesson', lesson.id)?.data.complete) ??
    sorted[0];
  const day = get('day') === null ? next?.day : Number(get('day'));
  const lesson = sorted.find((item) => item.day === day);
  const scenario = data.scenarios.find((item) => item.id === get('scenario')) ?? data.scenarios[0];
  const completed = sorted.filter((item) => find('lesson', item.id)?.data.complete).length;
  const latestAssessment = records?.find((item) => item.kind === 'assessment');
  const action = resume
    ? 'Resume lesson'
    : next && find('lesson', next.id)?.data.complete
      ? 'Revisit lesson'
      : 'Start daily training';
  const nextPhase = next ? data.phases.find((phase) => phase.id === next.phaseId) : undefined;

  return (
    <main className="lab-page ll-shell" style={labTileStyle('communication')}>
      <div className="ll-width">
        <Link className="ll-back" href="/labs">
          <Icon name="ArrowLeftIcon" size={14} />
          <span>All labs</span>
        </Link>
        <header className="lab-hero" style={labTileStyle('communication')}>
          <div className="relative">
            <div className="flex flex-wrap items-center gap-[1rem]">
              <div className="flex min-w-[min(100%,16rem)] flex-1 items-center gap-[1rem]">
                <span
                  className="lab-tile lab-tile-duo hidden h-11 w-11 sm:inline-flex"
                  aria-hidden="true"
                >
                  <Icon name="FlagIcon" size={22} />
                </span>
                <div className="min-w-0 flex-1">
                  {tab !== 'overview' && (
                    <p className="text-xs font-medium text-muted-foreground">Leadership Lab</p>
                  )}
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h1 className="break-words text-[1.75rem] font-bold leading-tight tracking-[-0.024em] text-foreground sm:text-2xl sm:font-semibold">
                      {tab === 'overview' ? 'Leadership Lab' : tabs.find(([id]) => tab === id)?.[1]}
                    </h1>
                    {tab === 'overview' && records && next && (
                      <Link
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-[13px] font-semibold text-foreground transition-colors hover:mix-border-primary/40"
                        href={link('training', { day: next.day })}
                      >
                        <Icon name="PlayIcon" size={14} className="lab-ink flex-shrink-0" />
                        <span>{action}</span>
                      </Link>
                    )}
                  </div>
                  {tab === 'overview' && (
                    <p className="mt-1 text-sm font-medium leading-snug mix-text-foreground/[0.74]">
                      From builder to leader — a 90-day workbook for aspiring engineering managers.
                    </p>
                  )}
                </div>
              </div>
              <ProjectSelector className="min-h-[44px] sm:ml-auto" />
            </div>

            <div className="mt-[1.25rem] overflow-hidden">
              <dl
                data-wiki-metrics
                aria-label="Leadership Lab at a glance"
                className="grid grid-cols-3 gap-x-3 gap-y-4 sm:-ml-[1rem] sm:flex sm:flex-wrap sm:gap-y-[0.5rem]"
              >
                {[
                  { label: 'Days', value: sorted.length, hue: 'lab-hue-1' },
                  { label: 'Phases', value: data.phases.length, hue: 'lab-hue-2' },
                  { label: 'Scenarios', value: data.scenarios.length, hue: 'lab-hue-3' },
                  { label: 'Competencies', value: data.competencies.length, hue: 'lab-hue-1' },
                  { label: 'Completed', value: completed, hue: 'lab-hue-2' },
                ].map((m) => (
                  <div
                    key={m.label}
                    className={`flex min-w-0 flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-[0.5rem] sm:border-l sm:border-border sm:px-[1rem] ${m.hue}`}
                  >
                    <dt className="order-2 inline-flex items-center gap-1.5 text-xs font-medium mix-text-foreground/[0.74]">
                      <span
                        aria-hidden="true"
                        data-semantic="identity"
                        className="lab-hue-dot h-1.5 w-1.5 rounded-full"
                      />
                      {m.label}
                    </dt>
                    <dd className="lab-hue-ink order-1 text-[1.375rem] font-semibold leading-none tracking-[-0.02em] tabular-nums sm:text-lg sm:tracking-normal">
                      {m.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>

            <div data-wiki-progress className="mt-[1.25rem] border-t border-border pt-[1rem]">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs font-medium text-muted-foreground tabular-nums">
                  <strong className="font-semibold text-foreground">{completed}</strong> of{' '}
                  {sorted.length} lessons completed
                </span>
                <div
                  role="progressbar"
                  aria-valuenow={completed}
                  aria-valuemin={0}
                  aria-valuemax={sorted.length}
                  aria-label="Leadership Lab completion"
                  className="h-2 min-w-[8rem] flex-1 overflow-hidden rounded-full mix-bg-foreground/[0.08]"
                >
                  <div
                    className="h-full rounded-full transition-[width] duration-300"
                    style={{
                      width: `${sorted.length ? Math.round((completed / sorted.length) * 100) : 0}%`,
                    }}
                  />
                </div>
                <span className="text-xs font-semibold text-muted-foreground tabular-nums">
                  {sorted.length ? Math.round((completed / sorted.length) * 100) : 0}%
                </span>
              </div>
            </div>
          </div>
        </header>
        <nav className="ll-nav" aria-label="Leadership Lab sections">
          {tabs.map(([id, label, icon]) => (
            <Link key={id} href={link(id)} aria-current={tab === id ? 'page' : undefined}>
              <Icon name={icon} size={16} />
              <span>{label}</span>
            </Link>
          ))}
        </nav>
        <div className="ll-status" role="status" aria-live="polite">
          {(loading || saving || saved) && (
            <span className="ll-status-pill">
              {loading ? 'Loading your workbook…' : saving ? 'Saving…' : saved}
            </span>
          )}
        </div>
        {error && (
          <div className="ll-panel" role="alert">
            <p className="text-sm text-foreground">{error}</p>
            {!records && !loading && (
              <button
                className="ll-btn ll-btn-secondary mt-3"
                onClick={() => setReload((value) => value + 1)}
              >
                Try again
              </button>
            )}
          </div>
        )}
        {records && (
          <div className="ll-stack">
            {tab === 'overview' && (
              <>
                {next && (
                  <section className="ll-panel ll-panel-accent">
                    <div className="ll-panel-head">
                      <div className="min-w-0 flex-1">
                        <div className="mb-2 flex flex-wrap items-center gap-2">
                          <span className="ll-badge ll-badge-accent">Day {next.day}</span>
                          {nextPhase && <span className="ll-badge">{nextPhase.title}</span>}
                          <span className="ll-badge">
                            <Icon name="ClockIcon" size={12} />
                            {next.estimatedMinutes} min
                          </span>
                          {next.milestone && (
                            <span className="ll-badge ll-badge-accent">Milestone</span>
                          )}
                        </div>
                        <h2 className="ll-panel-title text-lg">{next.title}</h2>
                        <p className="mt-1.5 text-sm text-muted-foreground">
                          {next.objective ?? next.concept}
                        </p>
                      </div>
                      <Link className="ll-btn shrink-0" href={link('training', { day: next.day })}>
                        <Icon name="PlayIcon" size={15} />
                        <span>{action}</span>
                      </Link>
                    </div>
                  </section>
                )}

                <section className="ll-panel">
                  <div className="ll-panel-head">
                    <div>
                      <h2 className="ll-panel-title">90-day roadmap</h2>
                      <p className="mt-0.5 text-sm text-muted-foreground">
                        {completed} of {sorted.length} lessons completed across {data.phases.length}{' '}
                        phases
                      </p>
                    </div>
                    <Link
                      className="ll-btn ll-btn-secondary ll-btn-sm"
                      href={link('journey')}
                    >
                      <span>Explore roadmap</span>
                      <Icon name="ArrowRightIcon" size={14} />
                    </Link>
                  </div>
                  <div className="ll-grid-3">
                    {data.phases.map((phase) => {
                      const phaseLessons = sorted.filter((item) => item.phaseId === phase.id);
                      const phaseCompleted = phaseLessons.filter(
                        (item) => find('lesson', item.id)?.data.complete
                      ).length;
                      const totalDays = phase.end - phase.start + 1;
                      const pct = totalDays ? Math.round((phaseCompleted / totalDays) * 100) : 0;
                      return (
                        <div key={phase.id} className="ll-card-sub">
                          <div className="flex items-center justify-between gap-2">
                            <span className="ll-badge">
                              Days {phase.start}–{phase.end}
                            </span>
                            <span className="text-xs font-medium text-muted-foreground tabular-nums">
                              {phaseCompleted}/{totalDays}
                            </span>
                          </div>
                          <strong className="text-sm font-semibold text-foreground">
                            {phase.title}
                          </strong>
                          <p className="text-xs text-muted-foreground">
                            {phase.focus.join(' · ')}
                          </p>
                          <div
                            className="ll-bar-track mt-auto pt-0"
                            role="progressbar"
                            aria-valuenow={phaseCompleted}
                            aria-valuemin={0}
                            aria-valuemax={totalDays}
                            aria-label={`${phase.title} completion`}
                          >
                            <div className="ll-bar-fill" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                <section className="ll-panel">
                  <div className="ll-panel-head">
                    <div>
                      <h2 className="ll-panel-title">Six leadership pillars</h2>
                      <p className="mt-0.5 text-sm text-muted-foreground">
                        Core capabilities developed across lessons, scenarios, and self-assessments
                      </p>
                    </div>
                  </div>
                  <ul className="ll-grid-3">
                    {data.competencies.map((item) => {
                      const lessonCount = sorted.filter((l) =>
                        l.competencies.includes(item.id)
                      ).length;
                      const rating = latestAssessment?.data.rating?.[item.id];
                      return (
                        <li key={item.id} className="ll-card-sub">
                          <div className="flex items-start justify-between gap-2">
                            <strong className="text-sm font-semibold text-foreground">
                              {item.title}
                            </strong>
                            {rating ? (
                              <span className="ll-badge ll-badge-accent tabular-nums">
                                {rating}/5
                              </span>
                            ) : null}
                          </div>
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {lessonCount} {lessonCount === 1 ? 'lesson' : 'lessons'}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </section>

                {sorted.some((item) => find('lesson', item.id)?.data.bookmark) && (
                  <section className="ll-panel">
                    <div className="ll-panel-head">
                      <h2 className="ll-panel-title">Bookmarked concepts</h2>
                    </div>
                    <ul className="ll-list">
                      {sorted
                        .filter((item) => find('lesson', item.id)?.data.bookmark)
                        .map((item) => (
                          <li key={item.id}>
                            <div className="flex items-center gap-2.5">
                              <span className="ll-badge">Day {item.day}</span>
                              <Link
                                className="text-sm font-medium text-foreground hover:underline"
                                href={link('training', { day: item.day })}
                              >
                                {item.title}
                              </Link>
                            </div>
                            <Icon name="BookmarkIcon" size={15} className="text-muted-foreground" />
                          </li>
                        ))}
                    </ul>
                  </section>
                )}
              </>
            )}
            {tab === 'journey' &&
              data.phases.map((phase) => {
                const phaseLessons = sorted.filter((item) => item.phaseId === phase.id);
                const phaseCompleted = phaseLessons.filter(
                  (item) => find('lesson', item.id)?.data.complete
                ).length;
                return (
                  <section className="ll-panel" key={phase.id}>
                    <div className="ll-panel-head">
                      <div>
                        <div className="mb-1.5 flex flex-wrap items-center gap-2">
                          <span className="ll-badge">
                            Days {phase.start}–{phase.end}
                          </span>
                          {phase.focus.map((topic) => (
                            <span key={topic} className="ll-badge">
                              {topic}
                            </span>
                          ))}
                        </div>
                        <h2 className="ll-panel-title">{phase.title}</h2>
                      </div>
                      <span className="ll-badge ll-badge-accent tabular-nums">
                        {phaseCompleted}/{phaseLessons.length} completed
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className="h-2.5 w-2.5 rounded-sm"
                          style={{ background: 'var(--lab-accent, var(--color-primary))' }}
                        />
                        Completed
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className="h-2.5 w-2.5 rounded-sm border-2"
                          style={{ borderColor: 'var(--lab-accent, var(--color-primary))' }}
                        />
                        In progress
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-sm border border-border bg-fill" />
                        Upcoming
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-1.5 w-1.5 rounded-full bg-foreground/70" />
                        Milestone
                      </span>
                    </div>

                    <div className="ll-days">
                      {Array.from({ length: phase.end - phase.start + 1 }, (_, index) => {
                        const day = phase.start + index;
                        const item = sorted.find((candidate) => candidate.day === day);
                        if (!item)
                          return (
                            <span
                              key={day}
                              title={'Day ' + day + ' · Coming soon'}
                              aria-label={'Day ' + day + ' coming soon'}
                            >
                              {day}
                            </span>
                          );
                        const record = find('lesson', item.id);
                        const status = record?.data.complete
                          ? 'Completed'
                          : record
                            ? 'In progress'
                            : 'Upcoming';
                        return (
                          <Link
                            key={day}
                            href={link('training', { day })}
                            data-state={status}
                            data-milestone={item.milestone}
                            title={item.title + ' · ' + status}
                            aria-label={
                              'Day ' +
                              day +
                              ' · ' +
                              item.title +
                              ' · ' +
                              status +
                              (item.milestone ? ' · Milestone' : '')
                            }
                          >
                            {day}
                          </Link>
                        );
                      })}
                    </div>
                    <ul className="ll-list">
                      {phaseLessons.map((item) => {
                        const isDone = find('lesson', item.id)?.data.complete;
                        const isStarted = !!find('lesson', item.id);
                        return (
                          <li key={item.id}>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="ll-badge tabular-nums">Day {item.day}</span>
                              <Link
                                className="text-sm font-medium text-foreground hover:underline"
                                href={link('training', { day: item.day })}
                              >
                                {item.title}
                              </Link>
                              {item.milestone && (
                                <span className="ll-badge ll-badge-accent">Milestone</span>
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="text-xs text-muted-foreground tabular-nums">
                                {item.estimatedMinutes} min
                              </span>
                              <span
                                className={`ll-badge ${
                                  isDone ? 'll-badge-success' : isStarted ? 'll-badge-accent' : ''
                                }`}
                              >
                                {isDone ? 'Completed' : isStarted ? 'In progress' : 'Upcoming'}
                              </span>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                    <p className="mt-2 text-xs text-muted-foreground">
                      Unlinked days are coming soon.
                    </p>
                  </section>
                );
              })}
            {tab === 'training' &&
              (lesson ? (
                <Lesson
                  key={lesson.id}
                  lesson={lesson}
                  scenario={data.scenarios.find((item) => item.id === lesson.scenarioId)}
                  record={find('lesson', lesson.id)}
                  attempt={lessonAttempt(lesson.id, lesson.scenarioId)}
                  save={save}
                />
              ) : (
                <section className="ll-panel">
                  <h2 className="ll-panel-title">Lesson coming soon</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    This day is not published yet. Pick an available lesson from the roadmap.
                  </p>
                  <Link className="ll-btn ll-btn-secondary mt-4" href={link('journey')}>
                    Choose an available lesson
                  </Link>
                </section>
              ))}
            {tab === 'simulator' && (
              <>
                <section className="ll-panel">
                  <div className="ll-panel-head">
                    <div>
                      <h2 className="ll-panel-title">Choose a scenario</h2>
                      <p className="mt-0.5 text-sm text-muted-foreground">
                        Practise high-stakes engineering management conversations and decisions
                      </p>
                    </div>
                  </div>
                  {data.scenarios.length === 0 && (
                    <p className="text-sm text-muted-foreground">Scenarios are coming soon.</p>
                  )}
                  <div className="ll-grid-3">
                    {data.scenarios.map((item) => {
                      const active = item.id === scenario?.id;
                      const practised = records.some(
                        (r) => r.kind === 'scenario' && r.data.scenarioId === item.id
                      );
                      return (
                        <Link
                          key={item.id}
                          href={link('simulator', { scenario: item.id })}
                          aria-current={active ? 'true' : undefined}
                          className={`ll-card-sub no-underline transition-colors ${
                            active
                              ? 'border-[var(--lab-accent,var(--color-primary))] bg-card'
                              : 'hover:border-foreground/25'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className={`ll-badge ${active ? 'll-badge-accent' : ''}`}>
                              {item.mode}
                            </span>
                            {practised && (
                              <span className="ll-badge ll-badge-success">Practised</span>
                            )}
                          </div>
                          <strong className="text-sm font-semibold text-foreground">
                            {item.title}
                          </strong>
                        </Link>
                      );
                    })}
                  </div>
                </section>
                {scenario && (
                  <Scenario
                    key={scenario.id}
                    scenario={scenario}
                    save={save}
                    attempt={records.find(
                      (item) =>
                        item.kind === 'scenario' &&
                        !item.data.lessonId &&
                        item.data.scenarioId === scenario.id
                    )}
                  />
                )}
              </>
            )}
            {tab === 'journal' && (
              <Journal
                data={data}
                records={records.filter((item) => item.kind === 'journal')}
                save={save}
              />
            )}
            {tab === 'progress' && <Assessments data={data} records={records} save={save} />}
            {tab === 'reading' && (
              <Reading
                data={data}
                records={records.filter((item) => item.kind === 'reading')}
                save={save}
              />
            )}
          </div>
        )}
      </div>
    </main>
  );
}
