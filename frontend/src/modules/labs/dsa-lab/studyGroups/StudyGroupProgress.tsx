'use client';

import { useMemo } from 'react';
import Icon from '@/components/ui/AppIcon';
import { initialsFor } from '@/lib/ui/initials';

export type WeeklyActivity = {
  today: string;
  thisWeekStart: string;
  lastWeekStart: string;
  byMember: Record<string, Record<string, number>>;
};

type Member = { id: number; name: string };
type Day = { key: string; label: string; date: number; fullLabel: string; future: boolean };
type Week = { label: string; days: Day[]; range: string };
const dayLabels = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const longDate = new Intl.DateTimeFormat('en-IN', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
const shortDate = new Intl.DateTimeFormat('en-IN', { month: 'short', day: 'numeric', timeZone: 'UTC' });

function buildWeek(label: string, start: string, today: string): Week {
  const monday = Date.parse(start + 'T00:00:00Z');
  const dates = dayLabels.map((_, index) => new Date(monday + index * 86_400_000));
  const days = dates.map((date, index) => {
    const key = date.toISOString().slice(0, 10);
    return { key, label: dayLabels[index], date: date.getUTCDate(), fullLabel: longDate.format(date), future: key > today };
  });
  return { label, days, range: shortDate.formatRange(dates[0], dates[6]) };
}

export function Progress({ done, total, label = 'Group progress' }: { done: number; total: number; label?: string }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={label} aria-valuenow={done} aria-valuemax={total || 1}>
      <div className="h-full rounded-full bg-primary" style={{ width: total ? 100 * done / total + '%' : '0%' }} />
    </div>
  );
}

function percent(done: number, total: number) {
  return total ? Math.round(done * 100 / total) + '%' : '—';
}

function ActivityStrip({ days, counts }: { days: Day[]; counts: number[] }) {
  return (
    <ol aria-label="This week’s daily completions" className="grid min-w-0 grid-cols-7 gap-1">
      {days.map((day, index) => {
        const count = counts[index];
        const status = day.future ? 'Upcoming' : count ? count + ' completed' : 'No completions';
        return (
          <li key={day.key} title={day.fullLabel + ' · ' + status}
            className={`flex min-w-0 flex-col items-center gap-1 rounded-lg border px-0.5 py-2 ${count ? 'border-amber-500/40 bg-amber-500/10' : 'border-border'}`}>
            <span className="sr-only">{day.fullLabel}, {status}</span>
            <Icon name="FireIcon" size={17} variant={count ? 'solid' : 'outline'} aria-hidden="true"
              className={count ? 'text-amber-700 dark:text-amber-400' : day.future ? 'text-muted-foreground opacity-40' : 'text-muted-foreground'} />
            <span aria-hidden="true" className="text-[11px] font-medium leading-none text-muted-foreground">
              {day.label}<span className="ml-0.5 tabular-nums text-foreground">{day.date}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function GroupActivity({ weeks, members, questionCount, activity }: {
  weeks: Week[];
  members: Member[];
  questionCount: number;
  activity: WeeklyActivity;
}) {
  const total = members.length * questionCount;
  return (
    <div className="space-y-3 rounded-xl border border-border bg-muted/30 p-3 sm:p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="text-sm font-semibold">Group activity</h3>
        <p className="text-xs text-muted-foreground">Weeks start Monday at 12:00 am IST</p>
      </div>
      <table className="w-full table-fixed text-center text-xs">
        <caption className="sr-only">Weekly group performance and active members by day</caption>
        <colgroup>
          <col className="w-[4.5rem] sm:w-[8rem]" />
          <col span={7} />
          <col className="w-[3.4rem] sm:w-[5.5rem]" />
        </colgroup>
        <thead className="text-muted-foreground">
          <tr>
            <th scope="col" className="pb-2 text-left font-medium">Week</th>
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day, index) => (
              <th key={day} scope="col" aria-label={day} className="pb-2 font-medium">
                <span aria-hidden="true" className="sm:hidden">{dayLabels[index]}</span>
                <span aria-hidden="true" className="hidden sm:inline">{day}</span>
              </th>
            ))}
            <th scope="col" className="pb-2 text-right font-medium">Done</th>
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {weeks.map(week => {
            const cells = week.days.map(day => {
              const counts = members.map(member => activity.byMember[member.id]?.[day.key] ?? 0);
              return { ...day, active: counts.filter(Boolean).length, done: counts.reduce((sum, count) => sum + count, 0) };
            });
            const done = cells.reduce((sum, cell) => sum + cell.done, 0);
            return (
              <tr key={week.label} className="border-t border-border">
                <th scope="row" className="py-2 pr-1 text-left font-medium">
                  {week.label}<span className="block text-[11px] font-normal text-muted-foreground">{week.range}</span>
                </th>
                {cells.map(cell => (
                  <td key={cell.key} className="px-0.5 py-2">
                    <span
                      className={`block rounded-md py-1.5 ${cell.active ? 'mix-bg-primary/15 font-semibold text-primary' : 'text-muted-foreground'}`}
                      title={cell.fullLabel + (cell.future ? ' · Upcoming' : ` · ${cell.active} active, ${cell.done} completed`)}
                    >
                      <span aria-hidden="true">{cell.future ? '–' : cell.active}</span>
                      <span className="sr-only">{cell.future ? 'Upcoming' : `${cell.active} active, ${cell.done} completed`}</span>
                    </span>
                  </td>
                ))}
                <td className="py-2 pl-1 text-right">
                  <span className="block text-sm font-semibold">{percent(done, total)}</span>
                  <span className="text-[11px] text-muted-foreground">{done}/{total}</span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="text-xs text-muted-foreground">Daily cells show active members. The group score counts one completion per member per question.</p>
    </div>
  );
}

export default function StudyGroupProgress({ activity, members, questions, me, host, removeDisabled, onRemove, onNudge, canNudge }: {
  activity?: WeeklyActivity;
  members: Member[];
  questions: { doneBy: number[] }[];
  me: number;
  host: number;
  removeDisabled: boolean;
  onRemove?: (id: number) => void;
  canNudge?: (id: number) => boolean;
  onNudge?: (id: number) => void;
}) {
  const overall = useMemo(() => {
    const counts = new Map<number, number>();
    for (const { doneBy } of questions) {
      for (const id of doneBy) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return counts;
  }, [questions]);
  const weeks = activity ? [
    buildWeek('This week', activity.thisWeekStart, activity.today),
    buildWeek('Last week', activity.lastWeekStart, activity.today),
  ] : [];

  return (
    <>
      {activity && <GroupActivity weeks={weeks} members={members} questionCount={questions.length} activity={activity} />}
      <div className="grid gap-3 md:grid-cols-2">
        {members.map(member => {
          const overallCount = overall.get(member.id) ?? 0;
          const daily = activity?.byMember[member.id];
          const counts = weeks.map(week => week.days.map(day => daily?.[day.key] ?? 0));
          return (
            <article key={member.id} className="min-w-0 space-y-3 rounded-xl border border-border p-3 sm:p-4">
              <div className="flex min-h-10 items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span aria-hidden="true" className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full mix-bg-primary/15 text-xs font-semibold text-primary">
                    {initialsFor(member.name)}
                  </span>
                  <h3 className="break-words text-sm font-semibold">
                    {member.name}{member.id === me && <span className="font-normal text-muted-foreground"> (you)</span>}
                    {member.id === host && <span className="font-normal text-muted-foreground"> · Host</span>}
                  </h3>
                </div>
                {onNudge && canNudge?.(member.id) && <button type="button" className="min-h-[44px] min-w-[44px] rounded-xl border" aria-label={`Remind ${member.name}`} onClick={() => onNudge(member.id)}>
                    <Icon name="BellIcon" size={17} className="mx-auto" />
                  </button>}
                {onRemove && member.id !== host &&
                  <button type="button" disabled={removeDisabled} className="min-h-10 shrink-0 rounded-md px-2 text-xs text-muted-foreground hover:underline disabled:opacity-50" onClick={() => onRemove(member.id)}>
                    Remove<span className="sr-only"> {member.name}</span>
                  </button>}
              </div>
              {activity &&
                <div className="flex flex-wrap items-stretch gap-3">
                  <div className="min-w-0 flex-[2_1_13rem]">
                    <ActivityStrip days={weeks[0].days} counts={counts[0]} />
                  </div>
                  <dl className="grid flex-[1_1_8rem] grid-cols-2 gap-2">
                    {weeks.map((week, index) => {
                      const done = counts[index].reduce((sum, count) => sum + count, 0);
                      return (
                        <div key={week.label} className="rounded-lg bg-muted/50 px-2 py-1.5 text-center" title={`${done} of ${questions.length} questions completed`}>
                          <dt className="text-[11px] text-muted-foreground">{week.label}</dt>
                          <dd className="text-base font-semibold tabular-nums">{percent(done, questions.length)}</dd>
                        </div>
                      );
                    })}
                  </dl>
                </div>}
              <div className="space-y-1.5">
                <Progress done={overallCount} total={questions.length} label={`${member.name} overall progress`} />
                <p className="text-xs text-muted-foreground">{overallCount} / {questions.length} completed overall</p>
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}
