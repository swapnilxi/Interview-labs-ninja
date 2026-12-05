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
  ['overview', 'Overview'],
  ['journey', 'Learning Journey'],
  ['training', 'Daily Training'],
  ['simulator', 'Leadership Simulator'],
  ['journal', 'Leadership Journal'],
  ['progress', 'Progress & Assessments'],
  ['reading', 'Reading Room'],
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
  const action = resume
    ? 'Resume lesson'
    : next && find('lesson', next.id)?.data.complete
      ? 'Revisit lesson'
      : 'Start daily training';

  return (
    <main className="lab-page ll-shell">
      <div className="ll-width">
        <Link className="ll-back" href="/labs">
          ← All labs
        </Link>
        <header className="lab-hero" style={labTileStyle('communication')}>
          <div className="relative">
            <div className="flex flex-wrap items-center gap-[1rem]">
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
                  <ProjectSelector />
                </div>
                {tab === 'overview' && (
                  <p className="mt-1 text-sm font-medium leading-snug mix-text-foreground/[0.74]">
                    From builder to leader — a 90-day workbook for aspiring engineering managers.
                  </p>
                )}
              </div>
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
          {tabs.map(([id, label]) => (
            <Link key={id} href={link(id)} aria-current={tab === id ? 'page' : undefined}>
              {label}
            </Link>
          ))}
        </nav>
        <div className="ll-status" role="status">
          {loading ? 'Loading your workbook…' : saving ? 'Saving…' : saved}
        </div>
        {error && (
          <div className="ll-panel" role="alert">
            <p>{error}</p>
            {!records && !loading && (
              <button onClick={() => setReload((value) => value + 1)}>Try again</button>
            )}
          </div>
        )}
        {records && (
          <div className="ll-stack">
            {tab === 'overview' && (
              <>
                <section className="ll-panel">
                  <h2>Your progress</h2>
                  <label className="ll-progress">
                    {completed} of 90 days complete
                    <progress value={completed} max={90} />
                  </label>
                  <div className="ll-grid">
                    {data.phases.map((phase) => (
                      <div key={phase.id} className="ll-phase">
                        <strong>{phase.title}</strong>
                        <p>
                          Days {phase.start}–{phase.end}
                        </p>
                      </div>
                    ))}
                  </div>
                  <Link href={link('journey')}>Explore the 90-day roadmap</Link>
                </section>
                <section className="ll-panel">
                  <h2>Six leadership pillars</h2>
                  <ul className="ll-grid">
                    {data.competencies.map((item) => (
                      <li key={item.id}>{item.title}</li>
                    ))}
                  </ul>
                </section>
                {sorted.some((item) => find('lesson', item.id)?.data.bookmark) && (
                  <section className="ll-panel">
                    <h2>Bookmarked concepts</h2>
                    <ul>
                      {sorted
                        .filter((item) => find('lesson', item.id)?.data.bookmark)
                        .map((item) => (
                          <li key={item.id}>
                            <Link href={link('training', { day: item.day })}>{item.title}</Link>
                          </li>
                        ))}
                    </ul>
                  </section>
                )}
              </>
            )}
            {tab === 'journey' &&
              data.phases.map((phase) => (
                <section className="ll-panel" key={phase.id}>
                  <h2>{phase.title}</h2>
                  <p className="ll-muted">
                    Days {phase.start}–{phase.end} · {phase.focus.join(', ')}
                  </p>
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
                    {sorted
                      .filter((item) => item.phaseId === phase.id)
                      .map((item) => (
                        <li key={item.id}>
                          <Link href={link('training', { day: item.day })}>
                            Day {item.day} · {item.title}
                          </Link>
                          <span className="ll-muted">
                            {item.milestone && 'Milestone · '}
                            {find('lesson', item.id)?.data.complete
                              ? 'Completed'
                              : find('lesson', item.id)
                                ? 'In progress'
                                : 'Upcoming'}
                          </span>
                        </li>
                      ))}
                  </ul>
                  <p className="ll-muted">Unlinked days are coming soon.</p>
                </section>
              ))}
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
                  <h2>Lesson coming soon</h2>
                  <Link href={link('journey')}>Choose an available lesson</Link>
                </section>
              ))}
            {tab === 'simulator' && (
              <>
                <section className="ll-panel">
                  <h2>Choose a scenario</h2>
                  {data.scenarios.length === 0 && <p>Scenarios are coming soon.</p>}
                  <ul className="ll-list">
                    {data.scenarios.map((item) => (
                      <li key={item.id}>
                        <Link
                          href={link('simulator', { scenario: item.id })}
                          aria-current={item.id === scenario?.id ? 'true' : undefined}
                        >
                          {item.title}
                        </Link>
                        <span className="ll-muted">{item.mode}</span>
                      </li>
                    ))}
                  </ul>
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
