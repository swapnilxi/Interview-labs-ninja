'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Icon from '@/components/ui/AppIcon';
import ColorPickerInput from './ColorPickerInput';
import { lmsService } from '../services/lmsService';
import { extractMultipleFiles, mergeSourceNames } from '../utils/contextFiles';
import {
  fetchProjects,
  fetchSection,
  fetchSections,
  type LabProject,
} from '@/lib/services/labProjectsService';
import type { LmsClass } from '../types';

export default function CreateProjectPage({ classSlug }: { classSlug: string }) {
  const router = useRouter();
  const [targetClass, setTargetClass] = useState<LmsClass | null>(null);
  const [classLoading, setClassLoading] = useState(true);
  const [classError, setClassError] = useState<string | null>(null);

  const [labProjects, setLabProjects] = useState<LabProject[]>([]);
  const [labProjectsLoading, setLabProjectsLoading] = useState(true);
  const [selectedLabProjectId, setSelectedLabProjectId] = useState<string>('');
  const [includeSections, setIncludeSections] = useState(true);
  const [importing, setImporting] = useState(false);
  const [importNote, setImportNote] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [projectContext, setProjectContext] = useState('');
  const [sourceName, setSourceName] = useState('');
  const [accentColor, setAccentColor] = useState('#8b5cf6');
  const [isUploading, setIsUploading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    setClassLoading(true);
    setClassError(null);
    lmsService
      .getClass(classSlug)
      .then((cls) => {
        if (!cancelled) setTargetClass(cls);
      })
      .catch((err) => {
        if (!cancelled) setClassError(err instanceof Error ? err.message : 'Class not found');
      })
      .finally(() => {
        if (!cancelled) setClassLoading(false);
      });

    fetchProjects('all')
      .then((list) => {
        if (!cancelled) {
          setLabProjects(list);
          if (list.length > 0) setSelectedLabProjectId(String(list[0].id));
        }
      })
      .catch(() => {
        if (!cancelled) setLabProjects([]);
      })
      .finally(() => {
        if (!cancelled) setLabProjectsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [classSlug]);

  const handleImportLabProject = async () => {
    const id = Number(selectedLabProjectId);
    const project = labProjects.find((p) => p.id === id);
    if (!project) return;

    setImporting(true);
    setError(null);
    setImportNote(null);
    try {
      const parts: string[] = [];
      if (project.context.trim()) {
        parts.push(project.context.trim());
      }
      let importedSections = 0;
      if (includeSections && project.sectionCount > 0) {
        const summaries = await fetchSections(project.id);
        const fullSections = await Promise.all(
          summaries.slice(0, 12).map((s) => fetchSection(project.id, s.id).catch(() => s))
        );
        for (const sec of fullSections) {
          const body = sec.content?.trim() || sec.excerpt?.trim();
          if (body) {
            parts.push(`## ${sec.title} (${sec.sourceLabName})\n${body}`);
            importedSections += 1;
          }
        }
      }

      setName(project.name);
      setDescription(project.description || '');
      setProjectContext(parts.join('\n\n'));
      setSourceName(`Labs Project: ${project.name}`);
      setImportNote(
        importedSections > 0
          ? `Imported "${project.name}" with ${importedSections} saved ${importedSections === 1 ? 'section' : 'sections'}.`
          : `Imported "${project.name}".`
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to import Labs Project');
    } finally {
      setImporting(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setIsUploading(true);
    setError(null);
    try {
      const { combinedText, fileNames, errors } = await extractMultipleFiles(files);
      if (combinedText) {
        setProjectContext((prev) => (prev.trim() ? `${prev.trim()}\n\n${combinedText}` : combinedText));
      }
      if (fileNames.length) {
        setSourceName((prev) => mergeSourceNames(prev, fileNames));
      }
      const errorEntries = Object.entries(errors);
      if (errorEntries.length) {
        setError(errorEntries.map(([fileName, msg]) => `${fileName}: ${msg}`).join(' '));
      }
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetClass || !name.trim()) return;

    setLoading(true);
    setError(null);
    try {
      const created = await lmsService.createProject(targetClass.id, {
        name: name.trim(),
        description: description.trim(),
        project_context: projectContext.trim(),
        context_source_name: sourceName,
        accent_color: accentColor,
      });
      router.push(
        created?.slug
          ? `/ai-lms/classes/${classSlug}/${created.slug}`
          : `/ai-lms/classes/${classSlug}`
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create project');
      setLoading(false);
    }
  };

  if (classLoading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <div className="h-8 w-48 animate-pulse rounded-lg bg-muted" />
        <div className="mt-6 h-96 animate-pulse rounded-xl bg-muted" />
      </div>
    );
  }

  if (classError || !targetClass) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <div className="rounded-xl border border-rose-500/20 bg-rose-500/10 p-6 text-sm text-rose-500">
          {classError || 'Class not found.'}
        </div>
        <Link
          href={`/ai-lms/classes/${classSlug}`}
          className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
        >
          <Icon name="ArrowLeftIcon" size={14} />
          Back to class
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <div className="mb-6">
        <Link
          href={`/ai-lms/classes/${classSlug}`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
        >
          <Icon name="ArrowLeftIcon" size={14} />
          Back to {targetClass.name}
        </Link>
        <div className="mt-3 flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-indigo-500/10 text-indigo-500">
            <Icon name="CodeBracketSquareIcon" size={22} />
          </div>
          <div>
            <h1 className="font-heading text-2xl font-bold text-foreground">
              Add Project to {targetClass.name}
            </h1>
            <p className="text-sm text-muted-foreground">
              Describe what you want to build or import an existing Labs Project — AI turns it into implementation modules.
            </p>
          </div>
        </div>
      </div>

      {/* Import from Labs Project */}
      <section className="mb-6 rounded-xl border border-border bg-card p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Icon name="FolderOpenIcon" size={16} className="text-indigo-500" />
              Import from Labs Project
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Pre-fill name, description, and context from one of your saved Labs Projects.
            </p>
          </div>
          <Link
            href="/labs-project"
            className="text-xs font-medium text-indigo-500 hover:underline"
          >
            Manage Labs Projects
          </Link>
        </div>

        {labProjectsLoading ? (
          <p className="mt-3 text-xs text-muted-foreground">Loading your Labs Projects…</p>
        ) : labProjects.length === 0 ? (
          <p className="mt-3 text-xs text-muted-foreground">
            You don&apos;t have any saved Labs Projects yet. Fill in the details below or create one in{' '}
            <Link href="/labs-project" className="font-medium text-indigo-500 hover:underline">
              Labs Project
            </Link>
            .
          </p>
        ) : (
          <div className="mt-3 space-y-3">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <select
                aria-label="Select a Labs Project to import"
                value={selectedLabProjectId}
                onChange={(e) => setSelectedLabProjectId(e.target.value)}
                className="flex-1 px-3 py-2 rounded-lg border border-border bg-input text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                {labProjects.map((p) => (
                  <option key={p.id} value={String(p.id)}>
                    {p.name}
                    {p.sectionCount > 0 ? ` (${p.sectionCount} saved ${p.sectionCount === 1 ? 'section' : 'sections'})` : ''}
                    {p.status === 'archived' ? ' [Archived]' : ''}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={importing || !selectedLabProjectId}
                onClick={handleImportLabProject}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg border border-indigo-500/30 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 text-sm font-medium hover:bg-indigo-500/20 disabled:opacity-50 transition-colors"
              >
                {importing ? (
                  <>
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
                    <span>Importing…</span>
                  </>
                ) : (
                  <>
                    <Icon name="ArrowDownTrayIcon" size={14} />
                    <span>Import Project</span>
                  </>
                )}
              </button>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={includeSections}
                onChange={(e) => setIncludeSections(e.target.checked)}
                className="rounded border-border"
              />
              <span>Include saved lab sections from this Labs Project in the context</span>
            </label>
            {importNote && (
              <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                {importNote}
              </p>
            )}
          </div>
        )}
      </section>

      {error && (
        <div className="mb-4 p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-500 text-xs">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5 rounded-xl border border-border bg-card p-6 shadow-sm">
        <div>
          <label className="block text-xs font-semibold text-foreground uppercase tracking-wider mb-1.5">
            Project Name *
          </label>
          <input
            type="text"
            required
            placeholder="e.g. REST API with Auth & Rate Limiting"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-lg border border-border bg-input text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
            autoFocus
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-foreground uppercase tracking-wider mb-1.5">
            Description{' '}
            <span className="text-muted-foreground font-normal lowercase">(optional overview)</span>
          </label>
          <textarea
            rows={2}
            placeholder="One or two lines describing this project..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-lg border border-border bg-input text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 resize-none"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-semibold text-foreground uppercase tracking-wider flex items-center gap-1.5">
              <Icon name="DocumentTextIcon" size={13} className="text-indigo-500" />
              <span>README / Project Context</span>
            </label>
            <span className="text-[11px] font-medium text-indigo-500 bg-indigo-500/10 px-2 py-0.5 rounded-full">
              Required to generate modules
            </span>
          </div>
          <textarea
            rows={10}
            placeholder={
              'Describe the project: goals, tech stack, scope, constraints...\n\ne.g. "Build a REST API with auth, rate limiting, and a Postgres database. Node/Express, JWT auth, Postgres + Prisma. Should be deployable to a single VM."'
            }
            value={projectContext}
            onChange={(e) => setProjectContext(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-lg border border-indigo-500/30 bg-indigo-500/5 text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/40 resize-y placeholder:text-muted-foreground/60"
          />
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.txt,.md,.docx"
              multiple
              onChange={handleFileUpload}
              className="hidden"
              id="create-project-page-file-input"
            />
            <button
              type="button"
              disabled={isUploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-card text-foreground font-medium text-xs hover:bg-muted disabled:opacity-50 transition-colors shadow-sm"
            >
              {isUploading ? (
                <>
                  <div className="h-3 w-3 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                  <span>Reading Files...</span>
                </>
              ) : (
                <>
                  <Icon name="ArrowUpTrayIcon" size={13} className="text-indigo-500" />
                  <span>Upload Documents</span>
                </>
              )}
            </button>
            {sourceName && (
              <span className="text-[11px] text-muted-foreground truncate">
                Source: <span className="font-semibold text-foreground">{sourceName}</span>
              </span>
            )}
          </div>
          <p className="text-[11px] text-muted-foreground mt-2">
            Write the README directly, attach documents (PDF / MD / TXT / DOCX), or import from a Labs Project above.
          </p>
        </div>

        <ColorPickerInput
          value={accentColor}
          onChange={setAccentColor}
          label="Project Accent Color"
          description="Card border tint, icons, and badges across this project"
        />

        <div className="flex items-center justify-end gap-3 border-t border-border pt-4">
          <Link
            href={`/ai-lms/classes/${classSlug}`}
            className="px-4 py-2 text-sm font-medium text-foreground hover:bg-muted rounded-lg transition-colors"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={loading || !name.trim()}
            className="px-5 py-2 text-sm font-medium rounded-lg text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm"
          >
            {loading ? 'Creating...' : 'Create Project'}
          </button>
        </div>
      </form>
    </div>
  );
}
