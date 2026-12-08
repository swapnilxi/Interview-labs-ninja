'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Icon from '@/components/ui/AppIcon';
import FlatIcon from '@/components/ui/FlatIcon';
import { reportFailure } from '@/lib/services/mutationFeedback';
import {
  ROUTINES_CHANGED_EVENT,
  routineService,
  type RoutineGroup,
  type RoutineItem,
} from '@/lib/services/routineService';
import RoutineItemRow from './RoutineItemRow';
import { isDoneToday, isOnToday, tickDay } from './routineDays';

const COLLAPSED_KEY = 'labninja.todo.today.routine-collapsed';

function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Today's routine on the Today tab: Dailies plus every group that is on today (its weekday, or switched on for today),
 * ticked off right here. Shows nothing until a group on today has an item; editing lives in the Routines tab.
 */
export default function TodayRoutine({ now }: { now: Date }) {
  const [groups, applyGroupsRead] = useState<RoutineGroup[] | null>(null);
  // A refresh may finish after a newer refresh or after a confirmed local edit.
  const readVersion = useRef(0);
  const setGroups = useCallback((update: Parameters<typeof applyGroupsRead>[0]) => {
    readVersion.current += 1;
    applyGroupsRead(update);
  }, []);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => setCollapsed(readCollapsed()), []);

  const load = useCallback(async () => {
    const version = ++readVersion.current;
    try {
      const list = await routineService.list();
      if (version === readVersion.current) applyGroupsRead(list);
    } catch {
      // Today still works without it; the Routines tab shows the error.
      // Keep the last known groups instead of reporting them as empty.
    }
  }, []);

  useEffect(() => {
    void load();
    const onChange = () => void load();
    const onVisible = () => document.visibilityState === 'visible' && void load();
    window.addEventListener(ROUTINES_CHANGED_EVENT, onChange);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener(ROUTINES_CHANGED_EVENT, onChange);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  const onToday = useMemo(
    () => (groups ?? []).filter((g) => isOnToday(g, now) && g.items.length > 0),
    [groups, now]
  );
  const items = onToday.flatMap((g) => g.items);
  const done = onToday.reduce(
    (n, g) => n + g.items.filter((i) => isDoneToday(i, g, now)).length,
    0
  );

  if (!items.length) return null;

  const toggleCollapsed = () => {
    setCollapsed((v) => {
      try {
        window.localStorage.setItem(COLLAPSED_KEY, v ? '0' : '1');
      } catch {
        /* private mode: it just won't be remembered */
      }
      return !v;
    });
  };

  const toggle = async (group: RoutineGroup, item: RoutineItem, isDone: boolean) => {
    // A Dailies tick belongs to the day that started at 8 am (tickDay); every other group's to the calendar date.
    const today = tickDay(group, new Date());
    const patch = (doneOn: string | null) =>
      setGroups(
        (list) =>
          list?.map((g) => ({
            ...g,
            items: g.items.map((i) => (i.id === item.id ? { ...i, done_on: doneOn } : i)),
          })) ?? list
      );
    try {
      await routineService.updateItem(item.id, { done_on: isDone ? today : null });
      patch(isDone ? today : null);
    } catch (err) {
      reportFailure('save that tick', err);
    }
  };

  return (
    <section aria-labelledby="agenda-routine" className="agenda-group" data-group="routine">
      <header className="agenda-head">
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-expanded={!collapsed}
          aria-controls="agenda-routine-list"
          className="todo-focus -ml-1 flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1 text-left"
        >
          <FlatIcon name="phase" size={18} quiet className="text-muted-foreground" />
          <h3 id="agenda-routine" className="agenda-title">
            Routine
          </h3>
          <span className="agenda-count">
            {done === items.length ? 'All done' : `${done} of ${items.length} done`}
          </span>
          <Icon
            name="ChevronDownIcon"
            size={14}
            className={`text-muted-foreground transition-transform ${collapsed ? '-rotate-90' : ''}`}
          />
        </button>
        <Link
          href="/ai-todo?tab=routines"
          className="todo-btn todo-btn-ghost ml-auto h-8 shrink-0 px-2.5 text-[13px]"
        >
          Edit
        </Link>
      </header>
      {!collapsed && (
        <div id="agenda-routine-list">
          {onToday.map((group) => (
            <div key={group.id}>
              {onToday.length > 1 && <p className="rt-today-sub">{group.name}</p>}
              <ul className="agenda-list">
                {group.items.map((item) => (
                  <RoutineItemRow
                    key={item.id}
                    item={item}
                    done={isDoneToday(item, group, now)}
                    onToggle={(d) => void toggle(group, item, d)}
                  />
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
