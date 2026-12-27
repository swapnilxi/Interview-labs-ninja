'use client';

import FlatIcon, { type FlatIconName } from '@/components/ui/FlatIcon';

export type TodoTab = 'today' | 'quick' | 'routines' | 'smart' | 'plan' | 'goals' | 'schedule';

interface TabSwitcherProps {
  activeTab: TodoTab;
  onTabChange: (tab: TodoTab) => void;
}

const TABS: { id: TodoTab; label: string; short: string; description: string; icon: FlatIconName }[] = [
  { id: 'today', label: 'Today', short: 'Today', description: 'Speak a task, see what’s due, get reminded', icon: 'calendar' },
  { id: 'quick', label: 'Quick Daily', short: 'Daily', description: 'Fast daily execution', icon: 'quick' },
  { id: 'routines', label: 'Routines', short: 'Routines', description: 'Dailies and the routines for weekdays, weekends and special days', icon: 'phase' },
  { id: 'smart', label: 'Smart To-Do', short: 'Tasks', description: 'Full task manager with AI breakdowns', icon: 'brain' },
  { id: 'plan', label: 'Plan & Project', short: 'Projects', description: 'Projects & roadmaps', icon: 'plan' },
  { id: 'goals', label: 'Goals', short: 'Goals', description: 'Big-picture planning', icon: 'trophy' },
  { id: 'schedule', label: 'Scheduler', short: 'Schedule', description: 'Ask, get reports and schedule anything with AI, by text or voice', icon: 'ai' },
];

/** Page-level navigation: a compact grid on phones, underlined tabs on larger screens. */
export default function TabSwitcher({ activeTab, onTabChange }: TabSwitcherProps) {
  return (
    <>
      <nav
        aria-label="To-Do sections"
        className="grid w-full grid-cols-4 gap-1 rounded-xl bg-muted p-1 sm:hidden"
      >
        {TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`todo-focus flex min-h-[44px] min-w-0 items-center justify-center gap-1 rounded-lg px-1 text-xs font-medium ${isActive ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground'}`}
            >
              {tab.short}
            </button>
          );
        })}
      </nav>
      <TabStrip activeTab={activeTab} onTabChange={onTabChange} />
    </>
  );
}

function TabStrip({ activeTab, onTabChange }: TabSwitcherProps) {
  return (
    <nav
      aria-label="To-Do sections"
      className="todo-tabs hidden w-full items-end gap-[1.25rem] overflow-x-auto border-b mix-border-foreground/10 scrollbar-none sm:flex sm:gap-[1.75rem]"
    >
      {TABS.map((tab) => {
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onTabChange(tab.id)}
            aria-current={isActive ? 'page' : undefined}
            title={tab.description}
            className="todo-tab todo-focus relative -mb-px flex shrink-0 items-center gap-2 whitespace-nowrap rounded-md py-3 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground aria-[current=page]:text-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full after:bg-primary after:opacity-0 after:transition-opacity aria-[current=page]:after:opacity-100 forced-colors:after:bg-[Highlight]"
          >
            <FlatIcon name={tab.icon} size={18} quiet className="text-current todo-tab-icon" />
            <span className="sm:hidden" aria-hidden="true">{tab.short}</span>
            <span className="sr-only sm:not-sr-only sm:whitespace-nowrap">{tab.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
