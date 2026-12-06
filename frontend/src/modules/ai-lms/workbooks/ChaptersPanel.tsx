'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Icon from '@/components/ui/AppIcon';
import ConfirmDialog from '../components/ConfirmDialog';
import { LmsRequestError } from '../services/lmsService';
import ChapterPreview from './ChapterPreview';
import { sectionStats, type ProgressState, type Stats } from './progress';
import { failureCode, workbookService, type GenerationFailureCode } from './workbookService';
import type { WorkbookDetail, WorkbookSection } from './types';

/** Why the last generation step failed, and which step (the plan, or a chapter id) so retry sits beside it. */
interface Failure {
  message: string;
  code: GenerationFailureCode | 'network' | null;
  task: 'plan' | string;
}

interface Run {
  /** What is being written right now, for the status line, and which chapter (none while planning). */
  label: string;
  sectionId?: string;
  done: number;
  total: number;
}

/**
 * The workbook's chapters, and (for whoever may edit it) generating them. Generation is two steps the server keeps
 * apart so no answer gets cut off: plan the chapters (one AI call), then write them one at a time (one call each).
 * This component walks the unwritten chapters in order; it can stop after any chapter and pick up later, because each
 * written chapter is saved as it arrives.
 */
export default function ChaptersPanel({
  workbook,
  onChange,
  learnerState,
  onOpen,
  finish,
}: {
  workbook: WorkbookDetail;
  onChange: (next: WorkbookDetail) => void;
  /** The viewer's own progress, for each chapter's "3 of 9 done" (null while loading or when not in use). */
  learnerState: ProgressState | null;
  /** Open a written chapter to work through it; absent when the workbook cannot be used yet. */
  onOpen?: (sectionId: string) => void;
  finish?: { label: string; busy: boolean; onClick: () => void };
}) {
  const [run, setRun] = useState<Run | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [confirmReplan, setConfirmReplan] = useState(false);
  const [rewriteId, setRewriteId] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const stopRef = useRef(false);
  const activeRun = useRef(false);
  const activeSection = useRef<string | null>(null);

  const sections = workbook.content?.sections ?? [];
  const written = sections.filter((s) => s.status === 'ready').length;
  const pending = sections.length - written;
  const canGenerate = workbook.can_edit && workbook.status !== 'published';
  const needsReplan = workbook.content?.needs_replan === true;
  const running = run !== null;

  useEffect(() => () => {
    stopRef.current = true;
  }, []);

  // The server saves chapters individually. Keep the author informed before leaving a batch.
  useEffect(() => {
    if (!running) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [running]);

  /** Write the given chapters in order, saving each; stops early on Stop or the first error. */
  const writeChapters = async (from: WorkbookDetail, ids: string[]) => {
    let current = from;
    for (let i = 0; i < ids.length; i++) {
      if (stopRef.current) break;
      activeSection.current = ids[i];
      const section = current.content?.sections.find((s) => s.id === ids[i]);
      setRun({ label: section?.title || 'Chapter', sectionId: ids[i], done: i, total: ids.length });
      current = await workbookService.generateSection(current.id, ids[i]);
      onChange(current);
    }
  };

  const start = async (task: 'plan' | 'remaining' | string) => {
    if (activeRun.current) return;
    activeRun.current = true;
    activeSection.current = null;
    stopRef.current = false;
    setPaused(false);
    setFailure(null);
    try {
      if (task === 'plan') {
        setRun({ label: 'Planning the chapters', done: 0, total: 0 });
        const planned = await workbookService.generateOutline(workbook.id);
        onChange(planned);
        setOpen(new Set());
      } else if (task === 'remaining') {
        await writeChapters(
          workbook,
          sections.filter((s) => s.status !== 'ready').map((s) => s.id)
        );
      } else {
        await writeChapters(workbook, [task]);
      }
      setPaused(stopRef.current);
    } catch (err) {
      const latest = await workbookService.get(workbook.id).catch(() => null);
      if (latest) onChange(latest);
      const failed = activeSection.current;
      const before = sections.find((section) => section.id === failed);
      const after = latest?.content?.sections.find((section) => section.id === failed);
      const ambiguous = !(err instanceof LmsRequestError) || err.status >= 500;
      const recovered = ambiguous && (task === 'plan'
        ? latest?.content && !latest.content.needs_replan &&
          latest.template_version > workbook.template_version &&
          latest.content.sections.every((section) => section.status === 'pending')
        : after?.status === 'ready' && (
            before?.status !== 'ready' || after.blocks[0]?.id !== before.blocks[0]?.id
          ));
      if (!recovered) {
        const code = failureCode(err) ?? (err instanceof LmsRequestError ? null : 'network');
        setFailure({
          message: err instanceof Error ? err.message : 'Generation stopped. Try again.',
          code,
          // A chapter that no longer exists after the reload (the outline changed) has no row to show it on.
          task: task === 'plan' || !failed || (latest && !after) ? 'plan' : failed,
        });
      }
    } finally {
      activeRun.current = false;
      setRun(null);
    }
  };

  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // ── Nothing planned yet ──────────────────────────────────────────────────────
  if (!sections.length) {
    return (
      <section
        className="wb-card space-y-4 p-5 sm:p-[1.5rem]"
        aria-labelledby="wb-chapters"
      >
        <h2 id="wb-chapters" className="text-base font-semibold text-foreground">
          {workbook.can_edit ? 'Chapter outline' : 'Not ready yet'}
        </h2>
        <p className="max-w-xl text-sm text-muted-foreground">
          {workbook.can_edit
            ? 'Plan an outline from your learning material. Review the chapter titles and goals before writing the exercises.'
            : 'The author has not generated this workbook yet. Check back soon.'}
        </p>
        {canGenerate && (
          <div className="flex flex-col items-start gap-3">
            {running ? (
              <RunStatus run={run} onStop={() => (stopRef.current = true)} />
            ) : (
              <button type="button" className="wb-btn wb-btn-primary" onClick={() => start('plan')}>
                <Icon name="SparklesIcon" size={16} />
                {failure ? 'Try planning again' : 'Plan chapters'}
              </button>
            )}
            {failure && <GenerationFailure failure={failure} className="max-w-md" />}
          </div>
        )}
      </section>
    );
  }

  // ── The chapters ─────────────────────────────────────────────────────────────
  const content = workbook.content!;
  return (
    <section className="wb-card space-y-5 p-5 sm:p-[1.5rem]" aria-labelledby="wb-chapters">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="wb-chapters" className="text-base font-semibold text-foreground">
            Chapters
          </h2>
          <p className="wb-hint mt-0.5">
            {sections.length} chapters · about {content.estimated_minutes} min
            {workbook.can_edit && pending > 0 ? ` · ${written} of ${sections.length} written` : ''}
          </p>
          {canGenerate && written === 0 && !running && (
            <p className="wb-hint mt-1">Review the outline, then write one chapter or all of them.</p>
          )}
        </div>
        {canGenerate && !running && (
          <div className="flex flex-wrap gap-2">
            {pending > 0 && !needsReplan && (
              <button
                type="button"
                className="wb-btn wb-btn-sm wb-btn-primary"
                onClick={() => start('remaining')}
              >
                <Icon name="SparklesIcon" size={14} />
                {pending === 1 ? 'Write remaining chapter' : written ? `Write remaining ${pending} chapters` : `Write all ${pending} chapters`}
              </button>
            )}
            {finish && (
              <button type="button" className="wb-btn wb-btn-sm wb-btn-primary" disabled={finish.busy} onClick={finish.onClick}>
                {finish.busy ? 'Saving…' : finish.label}
              </button>
            )}
            <button
              type="button"
              className={needsReplan ? 'wb-btn wb-btn-sm wb-btn-primary' : 'wb-btn wb-btn-sm'}
              onClick={() => setConfirmReplan(true)}
            >
              <Icon name="ArrowPathIcon" size={14} />
              Replace outline
            </button>
          </div>
        )}
      </div>

      {workbook.can_edit && pending > 0 && (
        <div className="wb-progress" aria-hidden="true">
          <span style={{ width: `${Math.round((written / sections.length) * 100)}%` }} />
        </div>
      )}

      {running && <RunStatus run={run} onStop={() => (stopRef.current = true)} />}
      {needsReplan && (
        <p className="wb-hint" role="status">The material or instructions changed. Replace the outline before writing more chapters.</p>
      )}
      {paused && <p className="wb-hint" role="status">Paused. Written chapters are saved.</p>}
      {failure && failure.task === 'plan' && (
        <div className="flex flex-col items-start gap-2">
          <GenerationFailure failure={failure} />
          {canGenerate && !running && failure.code !== 'ai_not_configured' && (
            <button type="button" className="wb-btn wb-btn-sm" onClick={() => setConfirmReplan(true)}>
              <Icon name="ArrowPathIcon" size={14} />
              Try planning again
            </button>
          )}
        </div>
      )}

      {(content.summary || content.outcomes.length > 0) && (
        <div className="wb-notice flex-col gap-2">
          {content.summary && <p className="whitespace-pre-line">{content.summary}</p>}
          {content.outcomes.length > 0 && (
            <div>
              <p className="mb-1 font-semibold">By the end you can</p>
              <ul className="list-disc space-y-0.5 pl-5">
                {content.outcomes.map((outcome, i) => (
                  <li key={i}>{outcome}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <ol className="space-y-2.5">
        {sections.map((section, i) => (
          <ChapterRow
            key={section.id}
            section={section}
            number={i + 1}
            canEdit={workbook.can_edit}
            canGenerate={canGenerate && !running && !needsReplan}
            writing={run?.sectionId === section.id}
            open={open.has(section.id)}
            onToggle={() => toggle(section.id)}
            onWrite={() => section.status === 'ready' ? setRewriteId(section.id) : start(section.id)}
            failure={failure && failure.task === section.id ? failure : null}
            stats={learnerState ? sectionStats(section, learnerState) : null}
            onOpen={onOpen && section.status === 'ready' ? () => onOpen(section.id) : undefined}
          />
        ))}
      </ol>

      {workbook.can_edit && workbook.status === 'published' && (
        <p className="wb-hint">
          Learners are working through this workbook, so its chapters are locked. Move it back to
          draft to plan or rewrite them.
        </p>
      )}

      <ConfirmDialog
        isOpen={confirmReplan}
        title="Plan the chapters again"
        message={written
          ? 'This replaces the outline and clears the current chapters. Completion starts fresh for the new exercises.'
          : 'This replaces the current chapter titles and goals.'}
        confirmLabel="Plan again"
        isDestructive={written > 0}
        onConfirm={() => {
          setConfirmReplan(false);
          start('plan');
        }}
        onCancel={() => setConfirmReplan(false)}
      />
      <ConfirmDialog
        isOpen={rewriteId !== null}
        title="Rewrite chapter"
        message="This replaces the exercises in this chapter. Completion starts fresh for the new exercises."
        confirmLabel="Rewrite chapter"
        isDestructive
        onConfirm={() => {
          const id = rewriteId;
          setRewriteId(null);
          if (id) start(id);
        }}
        onCancel={() => setRewriteId(null)}
      />
    </section>
  );
}

function RunStatus({ run, onStop }: { run: Run | null; onStop: () => void }) {
  const [stopping, setStopping] = useState(false);
  if (!run) return null;
  return (
    <div className="wb-run" role="status" aria-live="polite">
      <span className="wb-spinner" aria-hidden="true" />
      <span className="min-w-0 flex-1 break-words text-sm text-foreground">
        {run.total
          ? `Writing chapter ${run.done + 1} of ${run.total}: ${run.label}`
          : `${run.label}…`}
      </span>
      {run.total > 1 && run.done + 1 < run.total && (
        <button
          type="button"
          className="wb-btn wb-btn-sm"
          disabled={stopping}
          onClick={() => {
            setStopping(true);
            onStop();
          }}
        >
          {stopping ? 'Stopping after this chapter' : 'Stop after this chapter'}
        </button>
      )}
    </div>
  );
}

function ChapterRow({
  section,
  number,
  canEdit,
  canGenerate,
  writing,
  open,
  onToggle,
  onWrite,
  failure,
  stats,
  onOpen,
}: {
  stats: Stats | null;
  onOpen?: () => void;
  section: WorkbookSection;
  number: number;
  canEdit: boolean;
  canGenerate: boolean;
  writing: boolean;
  open: boolean;
  onToggle: () => void;
  onWrite: () => void;
  failure: Failure | null;
}) {
  const ready = section.status === 'ready';
  const exercises = section.blocks.filter((b) => b.type !== 'reading' && b.type !== 'key_points');
  const complete = !!stats && stats.total > 0 && stats.done === stats.total;
  const begun = !!stats && stats.done > 0;
  return (
    <li className="wb-chapter">
      <div className="flex items-start gap-3">
        <span
          className={`wb-chapter-number ${complete ? 'wb-chapter-ready' : ''}`}
          aria-hidden="true"
        >
          {complete ? <Icon name="CheckIcon" size={14} /> : number}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="break-words text-sm font-semibold text-foreground">
            <span className="sr-only">Chapter {number}: </span>
            {section.title}
          </h3>
          {section.summary && (
            <p className="mt-0.5 text-sm text-muted-foreground">{section.summary}</p>
          )}
          <p className="wb-hint mt-1.5">
            {section.minutes} min
            {ready ? ` · ${exercises.length} exercises` : ''}
            {writing ? ' · Writing…' : canEdit && !ready ? ' · Not written yet' : ''}
            {stats && stats.total > 0 && begun ? ` · ${stats.done} of ${stats.total} done` : ''}
          </p>
        </div>
      </div>
      {(onOpen || (canEdit && (ready || canGenerate))) && (
        <div className="mt-3 flex flex-wrap gap-2 pl-[2.6rem]">
          {onOpen && (
            <button type="button" className="wb-btn wb-btn-sm wb-btn-primary" onClick={onOpen}>
              {complete ? 'Review' : begun ? 'Continue' : 'Open'}
              <Icon name="ArrowRightIcon" size={14} />
            </button>
          )}
          {canEdit && ready && (
            <button
              type="button"
              className="wb-btn wb-btn-sm"
              aria-expanded={open}
              onClick={onToggle}
            >
              <Icon name={open ? 'ChevronUpIcon' : 'EyeIcon'} size={14} />
              {open ? 'Hide preview' : 'Preview with answers'}
            </button>
          )}
          {canGenerate && (
            <button type="button" className="wb-btn wb-btn-sm" onClick={onWrite}>
              <Icon name={ready ? 'ArrowPathIcon' : 'SparklesIcon'} size={14} />
              {failure ? 'Retry chapter' : ready ? 'Rewrite' : 'Write chapter'}
            </button>
          )}
        </div>
      )}
      {failure && <GenerationFailure failure={failure} className="mt-3 sm:pl-[2.6rem]" />}
      {canEdit && !ready && section.goals.length > 0 && (
        <ul className="mt-3 list-disc space-y-1 pl-[3.5rem] text-sm text-muted-foreground">
          {section.goals.map((goal, index) => <li key={index}>{goal}</li>)}
        </ul>
      )}
      {canEdit && ready && open && (
        <div className="mt-4 sm:pl-[2.6rem]">
          <ChapterPreview blocks={section.blocks} />
        </div>
      )}
    </li>
  );
}

/** What went wrong, worded by the kind of failure (the server's code), with the server's own text underneath. */
function GenerationFailure({ failure, className = '' }: { failure: Failure; className?: string }) {
  const lead: Record<string, string> = {
    ai_not_configured:
      'No AI model is set up for your account. Your draft and written chapters are kept.',
    ai_timeout: 'The AI took too long to answer. Written chapters are saved; try again.',
    ai_unusable: 'The AI answered, but not with something usable. Nothing was replaced; try again.',
    ai_failed: 'The AI provider returned an error. Written chapters are saved.',
    conflict: 'The workbook changed while this was being written, so the result was not saved.',
    network: 'The connection dropped. The workbook was reloaded; written chapters are saved.',
  };
  const headline = failure.code ? lead[failure.code] : null;
  return (
    <div role="alert" className={`text-sm ${className}`}>
      <p className="font-medium text-error">
        {headline ?? failure.message}
        {failure.code === 'ai_not_configured' && (
          <>
            {' '}
            <Link href="/config" className="underline underline-offset-2 hover:opacity-80">
              Open Config
            </Link>
          </>
        )}
      </p>
      {headline && failure.code !== 'ai_not_configured' && (
        <p className="mt-0.5 break-words text-xs text-muted-foreground">{failure.message}</p>
      )}
    </div>
  );
}
