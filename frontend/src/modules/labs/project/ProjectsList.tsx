'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import Icon from '@/components/ui/AppIcon';
import { formatServerDate, projectHref, type LabProject } from '@/lib/services/labProjectsService';
import { exampleHref, PROJECT_TEMPLATES } from '@/modules/labs/project/projectTemplates';
import {
  deleteWithConfirm,
  setArchived,
  toggleUseInLabs,
} from '@/modules/labs/project/projectActions';
import {
  EmptyState,
  fieldClass,
  primaryButton,
  StatusBadge,
  UsedBadge,
} from '@/modules/labs/project/ui';

export type StatusFilter = 'active' | 'archived' | 'all';

const FILTERS: { id: StatusFilter; label: string }[] = [
  { id: 'active', label: 'Active' },
  { id: 'archived', label: 'Archived' },
  { id: 'all', label: 'All' },
];

/** Projects: search, filter by status, open one, and the quick actions (use in labs, archive, delete). */
export default function ProjectsList({
  projects,
  selectedId,
  status,
  onStatusChange,
  onNew,
}: {
  projects: LabProject[];
  selectedId: number | null;
  status: StatusFilter;
  onStatusChange: (status: StatusFilter) => void;
  onNew: () => void;
}) {
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);

  const counts = useMemo(
    () => ({
      active: projects.filter((p) => p.status === 'active').length,
      archived: projects.filter((p) => p.status === 'archived').length,
      all: projects.length,
    }),
    [projects]
  );

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects
      .filter((p) => status === 'all' || p.status === status)
      .filter(
        (p) => !q || p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q)
      );
  }, [projects, status, query]);

  const run = async (id: number, action: () => Promise<unknown>) => {
    setBusyId(id);
    try {
      await action();
    } finally {
      setBusyId(null);
    }
  };

  if (projects.length === 0) {
    return (
      <EmptyState icon="FolderPlusIcon" title="No projects yet">
        <p>
          A project holds the background of something you are building. Pick one in any lab and its
          answers are written for it; save the answers you like back into the project to build up
          its knowledge.
        </p>
        <button type="button" onClick={onNew} className={`${primaryButton} mt-4`}>
          <Icon name="PlusIcon" size={16} />
          Create your first project
        </button>
        <div className="mx-auto mt-[1.5rem] max-w-md border-t border-border pt-4 text-left">
          <p className="text-[13px] font-medium text-foreground">Or start from an example</p>
          <ul className="mt-2 space-y-1">
            {PROJECT_TEMPLATES.map((t) => (
              <li key={t.id}>
                <Link
                  href={exampleHref(t.id)}
                  className="todo-focus rounded text-sm lab-ink hover:underline"
                >
                  {t.name}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </EmptyState>
    );
  }

  const actionBtn =
    'todo-focus inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold text-muted-foreground transition-colors hover:mix-bg-foreground/[0.06] hover:text-foreground disabled:opacity-50';
  const dangerActionBtn =
    'todo-focus inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold transition-colors text-muted-foreground hover:mix-bg-error/10 hover:text-[color:color-mix(in_srgb,var(--color-error)_85%,var(--color-foreground))] disabled:opacity-50';

  return (
    <section aria-labelledby="projects-heading">
      <h2 id="projects-heading" className="sr-only">
        Projects
      </h2>
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="group"
          aria-label="Filter projects by status"
          className="todo-segmented todo-segmented-accent"
        >
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={status === f.id}
              onClick={() => onStatusChange(f.id)}
              className="todo-segment text-sm"
            >
              {f.label}
              <span className="font-normal tabular-nums opacity-70">{counts[f.id]}</span>
            </button>
          ))}
        </div>
        <div className="relative sm:w-[18rem]">
          <Icon
            name="MagnifyingGlassIcon"
            size={15}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search projects"
            aria-label="Search projects"
            className={`${fieldClass} pl-9`}
          />
        </div>
      </div>

      {shown.length === 0 ? (
        <EmptyState icon="MagnifyingGlassIcon" title="No projects match">
          <p>
            {query
              ? 'Nothing matches that search in this view.'
              : status === 'archived'
                ? 'You have no archived projects.'
                : 'You have no active projects.'}
          </p>
        </EmptyState>
      ) : (
        <ul className="grid gap-[1rem] sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((p) => {
            const inUse = p.id === selectedId;
            const busy = busyId === p.id;
            return (
              <li
                key={p.id}
                className={`group flex flex-col rounded-2xl border bg-card transition-all ${
                  inUse
                    ? 'mix-border-primary/50 shadow-sm mix-ring-primary/20 ring-1'
                    : 'lab-edge lab-edge-link'
                }`}
              >
                <Link href={projectHref(p.id)} data-motion-shared-trigger="" className="todo-focus flex-1 rounded-t-2xl p-4">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge status={p.status} />
                    {inUse && <UsedBadge />}
                  </div>
                  <h3 data-motion-shared-source={`lab-project-${p.id}`} className="mt-2.5 break-words font-heading text-[0.9375rem] font-semibold leading-snug text-foreground">
                    {p.name}
                  </h3>
                  <p className="mt-1 line-clamp-2 text-sm leading-relaxed mix-text-foreground/[0.68]">
                    {p.description || (p.context ? p.context : 'No description yet.')}
                  </p>
                  <div className="mt-3 flex items-center gap-2 text-xs font-medium text-muted-foreground">
                    <Icon name="BookmarkIcon" size={11} className="flex-shrink-0" />
                    {p.sectionCount} section{p.sectionCount === 1 ? '' : 's'}
                    <span className="opacity-50">·</span>
                    {formatServerDate(p.updatedAt)}
                  </div>
                </Link>
                <div className="flex flex-wrap items-center gap-0.5 border-t border-border px-2.5 py-2">
                  {p.status === 'active' && (
                    <button
                      type="button"
                      className={actionBtn}
                      onClick={() => toggleUseInLabs(p, inUse)}
                    >
                      <Icon name={inUse ? 'XMarkIcon' : 'BoltIcon'} size={12} />
                      {inUse ? 'Stop using' : 'Use in labs'}
                    </button>
                  )}
                  <Link
                    href={p.todoProjectId ? `/ai-todo?tab=plan&project=${p.todoProjectId}` : '/ai-todo?tab=plan'}
                    className={actionBtn}
                    title="Open this project in AI To-Do Plan & Project"
                  >
                    <Icon name="MapIcon" size={12} />
                    Plan &amp; To-Do
                  </Link>
                  <button
                    type="button"
                    className={actionBtn}
                    disabled={busy}
                    onClick={() => run(p.id, () => setArchived(p, p.status === 'active'))}
                  >
                    <Icon
                      name={p.status === 'active' ? 'ArchiveBoxIcon' : 'ArrowUturnLeftIcon'}
                      size={12}
                    />
                    {p.status === 'active' ? 'Archive' : 'Restore'}
                  </button>
                  <button
                    type="button"
                    className={`${dangerActionBtn} ml-auto`}
                    disabled={busy}
                    onClick={() => run(p.id, () => deleteWithConfirm(p))}
                  >
                    <Icon name="TrashIcon" size={12} />
                    Delete
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
