import type { LmsProjectPlanItem } from '../types';

/** A flattened, addressable entry in a project's module/sublesson tree: lets the batch run and the per-row UI share
 *  one shape regardless of nesting depth. */
export interface FlatItem {
  key: string; // "m{i}" or "m{i}s{j}"
  moduleIndex: number;
  subIndex: number | null;
  item: LmsProjectPlanItem;
  depth: 0 | 1;
}

export function flattenPlan(plan: LmsProjectPlanItem[]): FlatItem[] {
  const flat: FlatItem[] = [];
  plan.forEach((mod, i) => {
    flat.push({ key: `m${i}`, moduleIndex: i, subIndex: null, item: mod, depth: 0 });
    (mod.sublessons || []).forEach((sub, j) => {
      flat.push({ key: `m${i}s${j}`, moduleIndex: i, subIndex: j, item: sub, depth: 1 });
    });
  });
  return flat;
}

/** The "User Questions Topics" group that holds question topics (older plans only have the title). */
export function isQuestionsModule(m: LmsProjectPlanItem): boolean {
  return m.kind === 'questions' || m.title.trim().toLowerCase() === 'user questions topics';
}

/**
 * Does this row produce one roadmap lesson? Question groups and question topics have their own flow, and a module
 * that has been broken down is represented by its sublessons, not by itself. The progress count, the remaining count
 * and "Generate N remaining lessons" all use this one rule, so the number shown is the number the batch writes.
 */
export function isLessonTarget(f: FlatItem): boolean {
  if (f.item.kind === 'question') return false;
  if (f.depth === 0 && isQuestionsModule(f.item)) return false;
  if (f.depth === 0 && (f.item.sublessons || []).length > 0) return false;
  return true;
}

export interface RoadmapCounts {
  /** Rows that each produce one lesson. */
  total: number;
  /** Of those, the ones whose lesson exists. */
  ready: number;
  /** The rows "Generate N remaining lessons" would write, in outline order. */
  remaining: FlatItem[];
}

export function roadmapCounts(flat: FlatItem[]): RoadmapCounts {
  const targets = flat.filter(isLessonTarget);
  const remaining = targets.filter((f) => !f.item.lesson_id);
  return { total: targets.length, ready: targets.length - remaining.length, remaining };
}
