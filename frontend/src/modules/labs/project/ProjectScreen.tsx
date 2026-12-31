'use client';

import { useState } from 'react';
import Link from 'next/link';
import Icon from '@/components/ui/AppIcon';
import BackButton from '@/components/ui/BackButton';
import { type LabProject } from '@/lib/services/labProjectsService';
import ProjectContextEditor from '@/modules/labs/project/ProjectContextEditor';
import ProjectSections from '@/modules/labs/project/ProjectSections';
import { selectProject, upsertProject } from '@/modules/labs/common/project/projectStore';
import { AGRIVISION_TOPICS, WORLDFORGE_TOPICS } from '@/modules/labs/cv-lab/agrivisionTopics';
import {
  deleteWithConfirm,
  setArchived,
  toggleUseInLabs,
} from '@/modules/labs/project/projectActions';
import { dangerButton, quietButton, StatusBadge, UsedBadge } from '@/modules/labs/project/ui';

export type ProjectTab = 'context' | 'sections';

/** One project: its header and actions, and its two areas, Context and Sections. */
export default function ProjectScreen({
  project,
  tab,
  inUse,
  onTab,
  onDeleted,
}: {
  project: LabProject;
  tab: ProjectTab;
  /** Selected as the project the labs generate for. */
  inUse: boolean;
  onTab: (tab: ProjectTab) => void;
  onDeleted: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const archived = project.status === 'archived';
  const legacyName = project.name.trim().toLowerCase();
  const template = project.templateId ?? (legacyName === 'agrivision ai' ? 'agrivision-ai' : legacyName === 'worldforge ai' ? 'worldforge-ai' : null);
  const curriculum = template === 'agrivision-ai' ? AGRIVISION_TOPICS : template === 'worldforge-ai' ? WORLDFORGE_TOPICS : [];

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  };

  const tabs: { id: ProjectTab; label: string; icon: string }[] = [
    { id: 'sections', label: `Sections (${project.sectionCount})`, icon: 'BookmarkIcon' },
    { id: 'context', label: 'Context', icon: 'DocumentTextIcon' },
  ];

  return (
    <div className="max-w-[880px]">
      <div className="mb-5">
        <BackButton href="/labs-project" label="Projects" />
      </div>

      <header className="lab-edge mb-6 rounded-2xl border ui-glass ui-ambient p-4 sm:p-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusBadge status={project.status} />
              {inUse && <UsedBadge />}
            </div>
            <h2 data-motion-shared-target={`lab-project-${project.id}`} className="mt-2 break-words font-heading ui-title font-semibold text-foreground">
              {project.name}
            </h2>
            {project.description && (
              <p className="mt-1 text-sm leading-relaxed mix-text-foreground/[0.68]">
                {project.description}
              </p>
            )}
          </div>
        </div>

        {archived && (
          <div className="mt-3 flex items-start gap-2 rounded-xl bg-amber-500/10 px-3 py-2.5 text-sm text-amber-800 dark:text-amber-200">
            <Icon name="ArchiveBoxIcon" size={15} className="mt-0.5 flex-shrink-0" />
            <span>
              This project is archived. Restore it to use it in the labs and save new sections.
            </span>
          </div>
        )}

        <div className="mt-3 flex flex-wrap gap-2">
          {!archived && (
            <button
              type="button"
              className={quietButton}
              onClick={() => toggleUseInLabs(project, inUse)}
            >
              <Icon name={inUse ? 'XMarkIcon' : 'BoltIcon'} size={14} />
              {inUse ? 'Stop using in labs' : 'Use in labs'}
            </button>
          )}
          <Link
            href={project.todoProjectId ? `/ai-todo?tab=plan&project=${project.todoProjectId}` : '/ai-todo?tab=plan'}
            className={quietButton}
          >
            <Icon name="MapIcon" size={14} />
            Open in Plan &amp; To-Do
          </Link>
          <button
            type="button"
            className={quietButton}
            disabled={busy}
            onClick={() => run(() => setArchived(project, !archived))}
          >
            <Icon name={archived ? 'ArrowUturnLeftIcon' : 'ArchiveBoxIcon'} size={14} />
            {archived ? 'Restore' : 'Archive'}
          </button>
          <button
            type="button"
            className={`${dangerButton} sm:ml-auto`}
            disabled={busy}
            onClick={() =>
              run(async () => {
                if (await deleteWithConfirm(project)) onDeleted();
              })
            }
          >
            <Icon name="TrashIcon" size={14} />
            Delete
          </button>
        </div>
      </header>

      {!archived && curriculum.length > 0 && (
        <section className="lab-edge mb-5 rounded-2xl border bg-card p-4" aria-label="Project CV Lab curriculum">
          <h3 className="ui-section font-semibold text-foreground">{project.name} curriculum</h3>
          <p className="mt-2 ui-body text-muted-foreground">Use this project in labs to generate project-specific implementation lessons and save them here.</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {curriculum.map((topic) => (
              <Link key={topic.id} href={`/cv-lab?topic=${encodeURIComponent(topic.id)}`} onClick={() => { if (!archived) { upsertProject(project); selectProject(project.id); } }}
                className="todo-focus rounded-lg border px-3 py-2 text-sm font-medium hover:underline">
                {topic.name}
              </Link>
            ))}
          </div>
        </section>
      )}

      <div
        role="tablist"
        aria-label="Project areas"
        className="mb-5 todo-segmented todo-segmented-accent self-start"
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`project-tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-pressed={tab === t.id}
            aria-controls={`project-panel-${t.id}`}
            onClick={() => onTab(t.id)}
            className="todo-segment text-[13px]"
          >
            <Icon name={t.icon} size={14} />
            {t.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`project-panel-${tab}`} aria-labelledby={`project-tab-${tab}`}>
        {tab === 'context' ? (
          <ProjectContextEditor key={project.id} project={project} />
        ) : (
          <ProjectSections project={project} />
        )}
      </div>
    </div>
  );
}
