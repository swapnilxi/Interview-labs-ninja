export const AGENDA_GROUP_IDS = ['pinned', 'overdue', 'today', 'tomorrow', 'upcoming', 'anytime'] as const;
export type AgendaGroupId = (typeof AGENDA_GROUP_IDS)[number];
export type AgendaScope = 'all' | 'focus';

type AgendaTask = { title: string; context?: string | null; parent_id: number | null };
type AgendaGroups<T> = Record<AgendaGroupId, readonly T[]>;
const LATER_GROUPS = ['tomorrow', 'upcoming', 'anytime'] as const;

const searchable = (text: string) => text.normalize('NFKC').toLowerCase().trim();

/** Scope and search only change what is shown. Existing groups, order and counts remain intact. */
export function selectAgenda<T extends AgendaTask>(
  groups: AgendaGroups<T>,
  completed: readonly T[],
  scope: AgendaScope,
  query: string,
  byId: ReadonlyMap<number, { title: string }>,
) {
  const words = searchable(query).split(/\s+/).filter(Boolean);
  const searching = words.length > 0;
  const matches = (task: T) => {
    const parent = task.parent_id === null ? undefined : byId.get(task.parent_id);
    const text = searchable([task.title, task.context, parent?.title].filter(Boolean).join(' '));
    return words.every((word) => text.includes(word));
  };

  // A search always looks across the whole Today agenda, even from Focus.
  const rows = { ...groups };
  for (const id of AGENDA_GROUP_IDS) {
    if (searching) rows[id] = groups[id].filter(matches);
    else if (scope === 'focus' && LATER_GROUPS.some((key) => key === id)) rows[id] = [];
  }
  const finished = searching ? completed.filter(matches) : completed;
  const openCount = AGENDA_GROUP_IDS.reduce((sum, id) => sum + rows[id].length, 0);
  const hiddenCount = !searching && scope === 'focus'
    ? LATER_GROUPS.reduce((sum, id) => sum + groups[id].length, 0)
    : 0;
  return { rows, finished, searching, openCount, hiddenCount, matchCount: openCount + finished.length };
}
