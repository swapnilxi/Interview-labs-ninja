/**
 * "Export CSV" on My Plan: the active plan as an RFC 4180 CSV (UTF-8 BOM so Excel reads it as UTF-8), one row per
 * question in week order, then the questions in no week. Built from what the page already shows: no request.
 */
import type { DSATopic } from '../types';
import { lcNumber } from '../weekPlan';

export interface PlanCsvInput {
  planName: string;
  /** Questions of week 1..n, in the order the plan shows them. */
  weeks: readonly (readonly DSATopic[])[];
  labels: Readonly<Record<string, string>>;
  unplanned: readonly DSATopic[];
  /** Scheduled day per question id (YYYY-MM-DD), when a start date is set. */
  dates: ReadonlyMap<string, string>;
  /** null = progress has not loaded: the Status column stays empty rather than claiming "To do". */
  isDone: ((id: string) => boolean) | null;
}

function cell(value: string | number): string {
  let text = String(value);
  // A cell starting with = + - @ is run as a formula by spreadsheet apps: keep it plain text.
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function buildPlanCsv({
  planName,
  weeks,
  labels,
  unplanned,
  dates,
  isDone,
}: PlanCsvInput): string {
  const header = [
    'Plan',
    'Week',
    'Week focus',
    'Order',
    'Question',
    'LeetCode #',
    'Pattern',
    'Difficulty',
    'Scheduled date',
    'Status',
  ];
  const row = (week: string, focus: string, order: number | '', t: DSATopic) => [
    planName,
    week,
    focus,
    order,
    t.name,
    lcNumber(t.brief) ?? '',
    t.category ?? '',
    t.difficulty ?? '',
    dates.get(t.id) ?? '',
    isDone ? (isDone(t.id) ? 'Done' : 'To do') : '',
  ];
  const rows = [
    ...weeks.flatMap((list, i) =>
      list.map((t, j) => row(String(i + 1), labels[String(i + 1)] ?? '', j + 1, t))
    ),
    ...unplanned.map((t) => row('Not planned', '', '', t)),
  ];
  return '\uFEFF' + [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
}

export function downloadPlanCsv(input: PlanCsvInput): void {
  if (typeof window === 'undefined') return;
  const blob = new Blob([buildPlanCsv(input)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const slug =
    input.planName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'plan';
  const a = document.createElement('a');
  a.href = url;
  a.download = `dsa-${slug}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoke on the next tick: some browsers (WebViews) read the blob after click() returns.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
