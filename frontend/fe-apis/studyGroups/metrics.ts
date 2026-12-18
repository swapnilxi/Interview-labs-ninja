export type ProgressCount = { completed: number; total: number };
export type ProgressMode = 'subject' | 'item';

export function progressPercent(counts: ProgressCount[], mode: ProgressMode = 'subject') {
  const eligible = counts.filter(({ total }) => total > 0);
  if (!eligible.length) return 0;
  if (mode === 'item') {
    return Math.round(
      (100 * eligible.reduce((sum, row) => sum + row.completed, 0)) /
        eligible.reduce((sum, row) => sum + row.total, 0)
    );
  }
  return Math.round(
    (100 * eligible.reduce((sum, row) => sum + row.completed / row.total, 0)) / eligible.length
  );
}

const DAY = 86_400_000;
const dayNumber = (date: string) => Date.parse(date + 'T00:00:00Z') / DAY;

export function streaks(dates: string[], today: string) {
  const end = dayNumber(today);
  const days = [...new Set(dates.map(dayNumber))].filter((day) => day <= end).sort((a, b) => a - b);
  let longest = 0,
    run = 0,
    previous = -Infinity;
  for (const day of days) {
    run = day === previous + 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = day;
  }
  return { current: previous >= end - 1 ? run : 0, longest };
}

const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' });

export function countWords(text: string) {
  return Array.from(segmenter.segment(text)).filter((part) => part.isWordLike).length;
}

export function learningCalendar(now = new Date()) {
  const ist = new Date(now.getTime() + 330 * 60_000);
  const today = ist.toISOString().slice(0, 10);
  const monday = new Date(ist.getTime() - ((ist.getUTCDay() + 6) % 7) * DAY);
  const week = Array.from({ length: 7 }, (_, i) =>
    new Date(monday.getTime() + i * DAY).toISOString().slice(0, 10)
  );
  return { today, week };
}
