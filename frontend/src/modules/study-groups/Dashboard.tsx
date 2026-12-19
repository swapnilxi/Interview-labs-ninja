'use client';

import { useState } from 'react';
import Icon from '@/components/ui/AppIcon';
import styles from './workspace.module.css';
import { initialsFor } from '@/lib/ui/initials';
import { progressPercent, streaks, type ProgressMode } from 'fe-apis/studyGroups/metrics';
import type { MemberMetrics, SubjectMetrics, Workspace } from 'fe-apis/studyGroups/types';
import { btn, card, input, label, Sheet } from './ui';

export function activityFor(subjects: SubjectMetrics[]) {
  const days: Record<string, number> = {};
  for (const subject of subjects) {
    for (const [day, count] of Object.entries(subject.days)) days[day] = (days[day] ?? 0) + count;
  }
  return days;
}

function weekCount(row: SubjectMetrics, week: string[]) {
  return week.reduce((sum, date) => sum + (row.days[date] ?? 0), 0);
}

export function Bell({ name, onClick }: { name: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className={btn}
      title={`Remind ${name}`}
      aria-label={`Remind ${name}`}
      onClick={onClick}
    >
      <Icon name="BellIcon" size={17} />
    </button>
  );
}

export default function Dashboard({
  view,
  onNudge,
  onLeave,
  onRemove,
}: {
  view: Workspace;
  onNudge: (member?: MemberMetrics) => void;
  onLeave: () => Promise<boolean>;
  onRemove: (id: number) => Promise<boolean>;
}) {
  const [subjectId, setSubjectId] = useState('');
  const [period, setPeriod] = useState('week');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [selected, setSelected] = useState('');
  const [status, setStatus] = useState('');
  const [target, setTarget] = useState('');
  const [consistency, setConsistency] = useState('');
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');
  const [mode, setMode] = useState<ProgressMode>('subject');
  const [profile, setProfile] = useState<number | null>(null);
  const [membershipBusy, setMembershipBusy] = useState(false);
  const visibleSubjects = view.subjects.filter((subject) => !subject.archived);
  const selectedSubjects = visibleSubjects.filter(
    (subject) => !subjectId || subject.id === subjectId
  );
  const start =
    period === 'today'
      ? view.today
      : period === 'month'
        ? view.today.slice(0, 7) + '-01'
        : period === 'custom'
          ? from
          : period === 'week'
            ? view.week[0]
            : '';
  const end = period === 'custom' && to ? to : view.today;
  const rows = view.members
    .map((member) => {
      const subjects = member.subjects.filter((row) => !subjectId || row.subjectId === subjectId);
      const days = activityFor(subjects);
      const dates = Object.keys(days).sort();
      const activeDays = dates.filter((day) => day >= start && day <= end);
      const streak = streaks(dates, view.today);
      const targets = subjects.filter((row) => row.target > 0);
      const goalsMet = targets.filter((row) => weekCount(row, view.week) >= row.target).length;
      return {
        member,
        subjects,
        days,
        dates,
        activeDays,
        streak,
        targets,
        goalsMet,
        progress: progressPercent(subjects, mode),
        completions: subjects.reduce((sum, row) => sum + row.completed, 0),
      };
    })
    .filter(
      (row) =>
        (!selected || row.member.id === Number(selected)) &&
        (!min || row.progress >= Number(min)) &&
        (!max || row.progress <= Number(max)) &&
        (!status || (status === 'active') === Boolean(row.activeDays.length)) &&
        (!consistency || (consistency === 'streak') === Boolean(row.streak.current)) &&
        (!target ||
          (row.targets.length > 0 &&
            (target === 'achieved') === (row.goalsMet === row.targets.length)))
    );
  const profileRow = rows.find((row) => row.member.id === profile);
  const totals = selectedSubjects.map((subject) =>
    rows
      .flatMap((row) => row.subjects)
      .filter((row) => row.subjectId === subject.id)
      .reduce(
        (total, row) => ({
          completed: total.completed + row.completed,
          total: total.total + row.total,
        }),
        { completed: 0, total: 0 }
      )
  );
  const completion = progressPercent(totals, mode);
  const active = rows.filter((row) => row.activeDays.length > 0).length;
  const avg = rows.filter((row) => row.subjects.some((subject) => subject.total));
  const weekly = view.week.map((date) => ({
    date,
    count: rows.reduce((sum, row) => sum + (row.days[date] ?? 0), 0),
  }));
  const peak = Math.max(1, ...weekly.map((day) => day.count));
  return (
    <section className="space-y-4" aria-label="Group dashboard">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">Group dashboard</h2>
        <div className="flex flex-wrap gap-2">
          {view.canManage && (
            <button className={btn} onClick={() => onNudge()}>
              <Icon name="BellIcon" size={17} />
              Group reminder
            </button>
          )}
          {view.isMember &&
            !view.members.some((member) => member.id === view.me && member.isHost) && (
              <button
                className={btn}
                disabled={membershipBusy}
                onClick={async () => {
                  if (!window.confirm('Leave this group and stop sharing your progress?')) return;
                  setMembershipBusy(true);
                  try {
                    await onLeave();
                  } finally {
                    setMembershipBusy(false);
                  }
                }}
              >
                Leave group
              </button>
            )}
        </div>
      </div>
      <details className={card}>
        <summary className="cursor-pointer font-medium">Dashboard filters</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className={label}>
            Subject
            <select
              className={input}
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
            >
              <option value="">All subjects</option>
              {visibleSubjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
          </label>
          <label className={label}>
            Activity period
            <select className={input} value={period} onChange={(e) => setPeriod(e.target.value)}>
              <option value="today">Today</option>
              <option value="week">This week</option>
              <option value="month">This month</option>
              <option value="custom">Custom dates</option>
              <option value="all">All activity</option>
            </select>
          </label>
          {period === 'custom' && (
            <>
              <label className={label}>
                From
                <input
                  type="date"
                  className={input}
                  value={from}
                  max={to || view.today}
                  onChange={(e) => setFrom(e.target.value)}
                />
              </label>
              <label className={label}>
                To
                <input
                  type="date"
                  className={input}
                  value={to}
                  min={from}
                  max={view.today}
                  onChange={(e) => setTo(e.target.value)}
                />
              </label>
            </>
          )}
          <label className={label}>
            Member
            <select
              className={input}
              value={selected}
              onChange={(e) => setSelected(e.target.value)}
            >
              <option value="">All members</option>
              {view.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          <label className={label}>
            Activity
            <select className={input} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">Any activity</option>
              <option value="active">Active in period</option>
              <option value="inactive">No activity in period</option>
            </select>
          </label>
          <label className={label}>
            Weekly targets
            <select className={input} value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="">Any target status</option>
              <option value="achieved">Achieved</option>
              <option value="pending">Pending</option>
            </select>
          </label>
          <label className={label}>
            Consistency
            <select
              className={input}
              value={consistency}
              onChange={(e) => setConsistency(e.target.value)}
            >
              <option value="">Any streak</option>
              <option value="streak">Current streak</option>
              <option value="none">No current streak</option>
            </select>
          </label>
          <label className={label}>
            Minimum progress (%)
            <input
              type="number"
              min="0"
              max="100"
              className={input}
              value={min}
              onChange={(e) => setMin(e.target.value)}
            />
          </label>
          <label className={label}>
            Maximum progress (%)
            <input
              type="number"
              min="0"
              max="100"
              className={input}
              value={max}
              onChange={(e) => setMax(e.target.value)}
            />
          </label>
        </div>
      </details>
      <section
        aria-label="Group progress summary"
        className={card + ' grid gap-4 lg:grid-cols-[minmax(13rem,1fr)_minmax(0,2fr)]'}
      >
        <div className="min-w-0 rounded-xl mix-bg-primary/10 p-4">
          <h3 className="text-sm font-medium">Group completion</h3>
          <p className="my-2 text-[2.5rem] font-semibold leading-none tracking-tight tabular-nums">
            {completion}%
          </p>
          <progress
            aria-label="Group completion"
            max={100}
            value={completion}
            className={styles.completion}
          />
        </div>
        <dl className="grid grid-cols-2 content-center gap-x-4 gap-y-3 sm:grid-cols-3">
          {[
            ['Members shown', rows.length],
            ['Active members', active],
            ['Subjects', selectedSubjects.length],
            [
              'Items completed in period',
              rows.reduce(
                (sum, row) => sum + row.activeDays.reduce((n, date) => n + row.days[date], 0),
                0
              ),
            ],
            [
              'Average member progress',
              (avg.length
                ? Math.round(avg.reduce((sum, row) => sum + row.progress, 0) / avg.length)
                : 0) + '%',
            ],
          ].map(([title, value]) => (
            <div
              key={title}
              className="min-w-0 border-b border-[color:var(--color-separator)] px-1 pb-2"
            >
              <dt className="text-xs text-muted-foreground">{title}</dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      <div className={card + ' space-y-3'}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="font-semibold">Weekly learning activity</h3>
            <p className="text-sm text-muted-foreground">
              {rows.filter((row) => row.streak.current).length} members on a streak · Longest{' '}
              {Math.max(0, ...rows.map((row) => row.streak.longest))} days
            </p>
          </div>
          <label className={label}>
            Progress calculation
            <select
              className={input}
              value={mode}
              onChange={(e) => setMode(e.target.value as ProgressMode)}
            >
              <option value="subject">Subject-balanced</option>
              <option value="item">Item-weighted</option>
            </select>
          </label>
        </div>
        <p className="text-xs text-muted-foreground">
          {mode === 'subject'
            ? 'Each eligible subject contributes equally.'
            : 'Every eligible member-item pair contributes equally.'}
        </p>
        <div className="grid grid-cols-7 gap-2" aria-label="Daily completions this week">
          {weekly.map(({ date, count }) => (
            <div key={date} className="min-w-0 text-center text-xs tabular-nums">
              <div
                className="flex h-12 items-end rounded-lg bg-muted"
                role="img"
                aria-label={`${date}, ${count} completions`}
              >
                <div
                  className="w-full rounded-lg bg-primary"
                  style={{ height: `${(100 * count) / peak}%` }}
                />
              </div>
              <p className="mt-1">
                {new Date(date + 'T12:00:00Z').toLocaleDateString('en', { weekday: 'short' })}
              </p>
              <p className="text-muted-foreground">{count}</p>
            </div>
          ))}
        </div>
      </div>
      {rows.length === 0 ? (
        <p className={card + ' text-muted-foreground'}>No members match these filters.</p>
      ) : (
        <div
          className={card + ' overflow-x-auto'}
          tabIndex={0}
          aria-label="Scrollable member performance table"
        >
          <table className="w-full min-w-[700px] text-left text-sm">
            <caption className="pb-3 text-left font-semibold">Member performance</caption>
            <thead>
              <tr className="text-muted-foreground">
                {[
                  'Member',
                  'Progress',
                  'Subjects',
                  'Completed',
                  'Streak',
                  'Longest',
                  'Last active',
                  'Weekly targets',
                  'Reminder',
                ].map((title) => (
                  <th key={title} scope="col" className="px-2 py-2 font-medium">
                    {title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.member.id} className="border-t">
                  <th scope="row" className="px-2 py-2 font-normal">
                    <button
                      className="flex min-h-[44px] items-center gap-2 text-left hover:underline"
                      onClick={() => setProfile(row.member.id)}
                    >
                      <span
                        aria-hidden="true"
                        className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-muted font-semibold"
                      >
                        {initialsFor(row.member.name)}
                      </span>
                      <span className="break-words">
                        {row.member.name}
                        <small className="block capitalize text-muted-foreground">
                          {row.member.isHost
                            ? 'host'
                            : row.member.role === 'user'
                              ? 'member'
                              : row.member.role}
                        </small>
                      </span>
                    </button>
                  </th>
                  <td className="px-2">
                    {row.subjects.some((subject) => subject.total) ? row.progress + '%' : '—'}
                  </td>
                  <td className="px-2">
                    {row.subjects.map((s) => (
                      <div key={s.subjectId}>
                        {visibleSubjects.find((subject) => subject.id === s.subjectId)?.title}{' '}
                        {s.total ? progressPercent([s]) + '%' : '—'}
                      </div>
                    ))}
                  </td>
                  <td className="px-2">{row.completions}</td>
                  <td className="px-2">{row.streak.current}d</td>
                  <td className="px-2">{row.streak.longest}d</td>
                  <td className="whitespace-nowrap px-2">{row.dates.at(-1) ?? '—'}</td>
                  <td className="px-2">
                    {row.targets.length ? `${row.goalsMet}/${row.targets.length}` : '—'}
                  </td>
                  <td className="px-2">
                    {view.isMember && row.member.canNudge && (
                      <Bell name={row.member.name} onClick={() => onNudge(row.member)} />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {profileRow && (
        <Sheet title={profileRow.member.name} close={() => setProfile(null)}>
          <div className="space-y-4">
            {profileRow.subjects.map((subject) => (
              <div key={subject.subjectId} className="rounded-xl border p-3">
                <h3 className="font-medium">
                  {visibleSubjects.find((row) => row.id === subject.subjectId)?.title}
                </h3>
                <p className="text-sm text-muted-foreground">
                  {subject.completed} of {subject.total} completed ·{' '}
                  {streaks(Object.keys(subject.days), view.today).current} day streak
                </p>
                {subject.target > 0 && (
                  <p className="text-sm">
                    {weekCount(subject, view.week)} of {subject.target} toward this week’s target
                  </p>
                )}
              </div>
            ))}
            {view.canManage && !profileRow.member.isHost && profileRow.member.id !== view.me && (
              <button
                className={btn}
                disabled={membershipBusy}
                onClick={async () => {
                  if (!window.confirm('Remove this member from the group?')) return;
                  setMembershipBusy(true);
                  try {
                    if (await onRemove(profileRow.member.id)) setProfile(null);
                  } finally {
                    setMembershipBusy(false);
                  }
                }}
              >
                Remove member
              </button>
            )}
            <h3 className="font-medium">Recent activity</h3>
            {profileRow.dates.length ? (
              <ul className="space-y-1 text-sm">
                {profileRow.dates
                  .slice(-14)
                  .reverse()
                  .map((date) => (
                    <li key={date}>
                      {date} · {profileRow.days[date]} completed
                    </li>
                  ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No activity recorded yet.</p>
            )}
          </div>
        </Sheet>
      )}
    </section>
  );
}
