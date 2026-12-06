'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import Icon from '@/components/ui/AppIcon';
import Popover from '@/components/ui/Popover';
import { useLabProjects } from '@/modules/labs/common/project/useLabProjects';

const rowClass =
  'flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-foreground transition-colors hover:mix-bg-foreground/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary';

export default function ProjectSelector({ className = '' }: { className?: string }) {
  const { projects, selected, select, loaded, loading, error, refresh } = useLabProjects();
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement>(null);

  const pick = (id: number | null) => {
    select(id);
    setOpen(false);
  };

  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => {
          if (!open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
            event.preventDefault();
            setOpen(true);
          }
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={selected ? `Lab project: ${selected.name}` : 'Lab project'}
        title={selected?.name}
        className={`lab-project-trigger todo-focus inline-flex min-h-8 min-w-0 max-w-full items-center gap-2 rounded-lg border border-border bg-card px-3 text-[13px] font-medium text-foreground transition-colors hover:bg-muted aria-expanded:bg-muted [@media(pointer:coarse)]:min-h-[44px] ${className}`}
      >
        <Icon name="FolderIcon" size={15} className="shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="max-w-[13rem] truncate">{selected?.name ?? 'Lab project'}</span>
        <Icon name="ChevronDownIcon" size={12} className="shrink-0 text-muted-foreground" aria-hidden="true" />
      </button>

      <Popover
        open={open}
        anchorRef={anchorRef}
        onClose={() => setOpen(false)}
        label="Lab project"
        placement="bottom-end"
        className="w-[min(18rem,calc(100vw-1rem))] rounded-xl border border-border bg-card p-1.5 shadow-lg"
      >
        <p className="px-2.5 pb-1 pt-1.5 text-xs font-medium text-muted-foreground" aria-hidden="true">
          Lab project
        </p>

        <div role="group" aria-label="Project selection">
          {projects.map((project) => {
            const current = selected?.id === project.id;
            return (
              <button
                key={project.id}
                type="button"
                role="menuitemradio"
                aria-checked={current}
                data-autofocus={current || undefined}
                onClick={() => pick(project.id)}
                className={`${rowClass} ${current ? 'mix-bg-foreground/[0.06]' : ''}`}
              >
                <Icon name="FolderIcon" size={15} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block break-words">{project.name}</span>
                  {project.description && (
                    <span className="block truncate text-xs font-normal text-muted-foreground">{project.description}</span>
                  )}
                </span>
                {current && <Icon name="CheckIcon" size={15} className="shrink-0 text-primary" aria-hidden="true" />}
              </button>
            );
          })}
          {(loaded || projects.length > 0) && (
            <button
              type="button"
              role="menuitemradio"
              aria-checked={!selected}
              onClick={() => pick(null)}
              className={`${rowClass} ${!selected ? 'mix-bg-foreground/[0.06]' : ''}`}
            >
              <Icon name="MinusCircleIcon" size={15} className="shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="flex-1">No project</span>
              {!selected && <Icon name="CheckIcon" size={15} className="shrink-0 text-primary" aria-hidden="true" />}
            </button>
          )}
        </div>

        {!loaded && !error && (
          <p className="px-2.5 py-2 text-xs text-muted-foreground" role="status">Loading lab projects…</p>
        )}
        {error && (
          <>
            <p className="px-2.5 py-2 text-xs text-error" role="alert">Couldn’t load lab projects.</p>
            <button type="button" role="menuitem" className={rowClass} disabled={loading} onClick={() => void refresh()}>
              Retry
            </button>
          </>
        )}
        {loaded && projects.length === 0 && !error && (
          <p className="px-2.5 py-2 text-xs text-muted-foreground">No active lab projects yet.</p>
        )}

        <div role="group" aria-label="Manage lab projects" className="mt-1 border-t border-border pt-1">
          <Link href="/labs-project/new" role="menuitem" onClick={() => setOpen(false)} className={rowClass}>
            <Icon name="PlusIcon" size={15} className="shrink-0 text-muted-foreground" aria-hidden="true" />
            New project
          </Link>
          <Link href="/labs-project" role="menuitem" onClick={() => setOpen(false)} className={rowClass}>
            <Icon name="Squares2X2Icon" size={15} className="shrink-0 text-muted-foreground" aria-hidden="true" />
            Manage projects
          </Link>
        </div>
      </Popover>
    </>
  );
}
