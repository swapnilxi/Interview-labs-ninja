'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Icon from '@/components/ui/AppIcon';
import AiError from '@/modules/labs/common/AiError';
import ChapterView from '@/modules/ai-lms/workbooks/ChapterView';
import { emptyState, workbookStats } from '@/modules/ai-lms/workbooks/progress';
import type { WorkbookSection } from '@/modules/ai-lms/workbooks/types';
import { splitSource } from 'fe-apis/lms/workbookGen';
import { useUrlState } from '@/lib/navigation/urlState';
import { confirmDialog } from '@/lib/ui/confirm';
import type { PdfDocument } from '../../types';
import { docUnits, unitsText } from '../../utils/library';
import { normalizeFormat, unitName } from '../../utils/formats';
import { readerAiService } from '../../utils/readerAiService';
import { readerStore, type ReaderWorkbook, type WorkbookScope } from '../../utils/readerStore';
import { useLocalWorkbookProgress } from './useLocalWorkbookProgress';

/** The material a workbook may be planned from (the server's limit, in characters). */
const SOURCE_MAX = 1_000_000;

/**
 * The Workbook mode of a document (`?mode=workbook`): its workbooks (`&wb=` absent), a new one (`&wb=new`, optionally
 * `&from=&to=`), or one workbook (`&wb=<id>`, `&chapter=<id>`). A workbook is planned in one AI call (the outline:
 * chapters, all pending), and each chapter is written only when the reader asks for it: never the whole book at once.
 * Everything is kept on this device (utils/readerStore).
 */
export default function ReaderWorkbooks({ doc }: { doc: PdfDocument }) {
  const { get, update } = useUrlState();
  const wb = get('wb');
  if (wb === 'new')
    return (
      <NewWorkbook
        doc={doc}
        onCreated={(id) => update({ wb: id, from: null, to: null }, 'replace')}
      />
    );
  if (wb) return <WorkbookScreen id={wb} doc={doc} />;
  return <WorkbookList doc={doc} />;
}

function scopeLabel(scope: WorkbookScope): string {
  if (scope.kind === 'all') return 'Whole document';
  const unit = scope.unit === 'page' ? 'Page' : 'Part';
  return scope.from === scope.to ? `${unit} ${scope.from}` : `${unit}s ${scope.from}–${scope.to}`;
}

// ── The list ──────────────────────────────────────────────────────────────────────────────────────────────────────

function WorkbookList({ doc }: { doc: PdfDocument }) {
  const { update } = useUrlState();
  const [items, setItems] = useState<ReaderWorkbook[] | null>(null);

  useEffect(() => {
    readerStore
      .listWorkbooks(doc.id)
      .then(setItems)
      .catch(() => setItems([]));
  }, [doc.id]);

  return (
    <div className="wb-accent mx-auto w-full max-w-2xl space-y-4">
      <header className="wb-card wb-wash space-y-2 p-5 sm:p-[1.5rem]">
        <h2 className="text-xl font-semibold text-foreground">Interactive workbooks</h2>
        <p className="text-sm text-muted-foreground">
          Turn a page, a few pages or the whole document into short readings and exercises you fill
          in: reflections, checklists, planners and quizzes. The AI plans the chapters first, then
          writes each one when you open it.
        </p>
        <div>
          <button
            type="button"
            className="wb-btn wb-btn-primary mt-1"
            onClick={() => update({ wb: 'new' })}
          >
            <Icon name="PlusIcon" size={16} />
            New workbook
          </button>
        </div>
      </header>

      {items === null ? (
        <div className="wb-card h-[6rem] animate-pulse" />
      ) : items.length === 0 ? (
        <p className="px-1 text-sm text-muted-foreground">No workbooks for this document yet.</p>
      ) : (
        <ul className="space-y-2">
          {items.map((item) => {
            const stats = workbookStats(item.content, item.progress);
            const ready = item.content?.sections.filter((s) => s.status === 'ready').length ?? 0;
            const total = item.content?.sections.length ?? 0;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => update({ wb: item.id })}
                  className="wb-card wb-card-link w-full gap-2 p-4 text-left"
                >
                  <span className="break-words font-semibold text-foreground">{item.title}</span>
                  <span className="wb-hint">
                    {scopeLabel(item.scope)} · {ready} of {total} chapters written · {stats.percent}
                    % done
                  </span>
                  <span className="wb-progress" aria-hidden="true">
                    <span style={{ width: `${stats.percent}%` }} />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// ── A new workbook ────────────────────────────────────────────────────────────────────────────────────────────────

const IDEAS = [
  'More quizzes to test myself',
  'Practical exercises for my job',
  'Explain it like I am new to the topic',
  'Exam revision: key facts and definitions',
  'Short daily habits to apply it',
];

function NewWorkbook({ doc, onCreated }: { doc: PdfDocument; onCreated: (id: string) => void }) {
  const { get, update } = useUrlState();
  const units = useMemo(() => docUnits(doc), [doc]);
  const format = normalizeFormat(doc.sourceType);
  const unit =
    units.length && format === 'pdf' && units[0].label.startsWith('Page') ? 'page' : 'part';
  const max = Math.max(1, units.length);
  const clampUnit = (v: number) => Math.min(max, Math.max(1, Math.round(v) || 1));

  const askedFrom = Number(get('from')) || 0;
  const askedTo = Number(get('to')) || askedFrom;
  const [kind, setKind] = useState<'all' | 'one' | 'range'>(
    askedFrom ? (askedFrom === askedTo ? 'one' : 'range') : 'all'
  );
  const [from, setFrom] = useState(clampUnit(askedFrom || 1));
  const [to, setTo] = useState(clampUnit(askedTo || Math.min(max, (askedFrom || 1) + 2)));
  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const range =
    kind === 'all'
      ? [1, max]
      : kind === 'one'
        ? [from, from]
        : [Math.min(from, to), Math.max(from, to)];
  const source = useMemo(() => unitsText(units, range[0], range[1]), [units, range[0], range[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  const tooLong = source.length > SOURCE_MAX;
  const scope: WorkbookScope = {
    kind: kind === 'all' ? 'all' : 'range',
    from: range[0],
    to: range[1],
    unit,
  };
  const defaultTitle =
    kind === 'all' ? `${doc.name}: workbook` : `${doc.name}: ${scopeLabel(scope).toLowerCase()}`;

  const create = async () => {
    if (!source.trim()) {
      setError(
        `There is no text on ${kind === 'all' ? 'this document' : `this ${unitName(format)}`} to work from.`
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const parts = splitSource(source);
      const wbTitle = title.trim() || defaultTitle;
      const { content } = await readerAiService.outline(wbTitle, instructions.trim(), parts);
      const now = new Date().toISOString();
      const id = `wb-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      await readerStore.saveWorkbook({
        id,
        docId: doc.id,
        docName: doc.name,
        title: wbTitle.slice(0, 120),
        instructions: instructions.trim(),
        scope,
        parts,
        content,
        progress: emptyState(),
        createdAt: now,
        updatedAt: now,
      });
      onCreated(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The workbook could not be planned.');
      setBusy(false);
    }
  };

  const option = (id: typeof kind, label: string, hint: string) => (
    <label
      className={`wb-chapter flex cursor-pointer items-start gap-3 ${kind === id ? 'border-[color:var(--wb-accent)]' : ''}`}
    >
      <input
        type="radio"
        name="wb-scope"
        checked={kind === id}
        onChange={() => setKind(id)}
        className="mt-1 accent-[color:var(--wb-accent)]"
      />
      <span>
        <span className="block text-sm font-medium text-foreground">{label}</span>
        <span className="wb-hint">{hint}</span>
      </span>
    </label>
  );

  const numberField = (label: string, value: number, set: (v: number) => void) => (
    <label className="flex items-center gap-2 text-sm text-foreground">
      {label}
      <input
        type="number"
        min={1}
        max={max}
        value={value}
        onChange={(e) => set(clampUnit(Number(e.target.value)))}
        className="wb-field w-[5.5rem]"
      />
    </label>
  );

  return (
    <div className="wb-accent mx-auto w-full max-w-2xl space-y-4">
      <button
        type="button"
        className="wb-btn wb-btn-sm"
        onClick={() => update({ wb: null, from: null, to: null })}
      >
        <Icon name="ArrowLeftIcon" size={14} />
        Workbooks
      </button>
      <section className="wb-card wb-wash space-y-5 p-5 sm:p-[1.5rem]">
        <div>
          <h2 className="text-xl font-semibold text-foreground">New workbook</h2>
          <p className="text-sm text-muted-foreground">
            From “{doc.name}”. The AI plans the chapters now; each chapter is written when you open
            it.
          </p>
        </div>

        <fieldset className="space-y-2">
          <legend className="wb-label mb-1">What should it cover?</legend>
          {option('all', 'The whole document', `${max} ${unitName(format, max !== 1)}`)}
          {option('one', `One ${unitName(format)}`, `Just the ${unitName(format)} you are on`)}
          {option('range', `A few ${unitName(format, true)}`, 'From one to another')}
          {kind === 'one' && (
            <div className="pl-1">
              {numberField(unit === 'page' ? 'Page' : 'Part', from, setFrom)}
            </div>
          )}
          {kind === 'range' && (
            <div className="flex flex-wrap gap-3 pl-1">
              {numberField('From', from, setFrom)}
              {numberField('to', to, setTo)}
            </div>
          )}
          {kind !== 'all' && units[range[0] - 1] && (
            <p className="wb-hint break-words">
              {range[0] === range[1]
                ? units[range[0] - 1].label
                : `${units[range[0] - 1].label} … ${units[range[1] - 1]?.label ?? ''}`}
            </p>
          )}
          <p className={`wb-hint ${tooLong ? 'text-rose-600 dark:text-rose-400' : ''}`}>
            {source.length.toLocaleString()} characters
            {tooLong
              ? ` — the most a workbook can use is ${SOURCE_MAX.toLocaleString()}. Choose fewer ${unitName(format, true)}.`
              : ''}
          </p>
        </fieldset>

        <label className="block space-y-1">
          <span className="wb-label">Title</span>
          <input
            className="wb-field w-full"
            value={title}
            maxLength={120}
            placeholder={defaultTitle}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>

        <div className="space-y-2">
          <label htmlFor="wb-instructions" className="wb-label">
            What do you want in it? (optional)
          </label>
          <textarea
            id="wb-instructions"
            className="wb-field w-full"
            rows={4}
            maxLength={4000}
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder="Your goal, your level, the kind of exercises you like, what to focus on or skip…"
          />
          <div className="flex flex-wrap gap-1.5">
            {IDEAS.map((idea) => (
              <button
                key={idea}
                type="button"
                className="wb-chip"
                onClick={() => setInstructions((v) => (v.trim() ? `${v.trim()}\n${idea}` : idea))}
              >
                + {idea}
              </button>
            ))}
          </div>
        </div>

        {error && <AiError message={error} />}

        {busy ? (
          <div className="wb-run" role="status">
            <span className="wb-spinner" aria-hidden="true" />
            <span className="text-sm text-foreground">
              Planning the chapters… this takes a few seconds.
            </span>
          </div>
        ) : (
          <button
            type="button"
            className="wb-btn wb-btn-primary"
            disabled={tooLong}
            onClick={create}
          >
            <Icon name="SparklesIcon" size={16} />
            Plan the workbook
          </button>
        )}
      </section>
    </div>
  );
}

// ── One workbook ──────────────────────────────────────────────────────────────────────────────────────────────────

function WorkbookScreen({ id, doc }: { id: string; doc: PdfDocument }) {
  const { get, update } = useUrlState();
  const chapterId = get('chapter');
  const [wb, setWb] = useState<ReaderWorkbook | null | undefined>(undefined);
  const [writing, setWriting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const progress = useLocalWorkbookProgress(wb ?? null);

  useEffect(() => {
    readerStore
      .getWorkbook(id)
      .then((found) => setWb(found ?? null))
      .catch(() => setWb(null));
  }, [id]);

  const sections = wb?.content?.sections ?? [];
  const ready = sections.filter((s) => s.status === 'ready');
  const chapter = chapterId ? sections.find((s) => s.id === chapterId) : undefined;

  /** Write one chapter (one AI call), then keep it. Only for the chapter the reader asked for. */
  const write = useCallback(
    async (section: WorkbookSection) => {
      if (!wb?.content || writing) return;
      setWriting(section.id);
      setError(null);
      try {
        const index = wb.content.sections.findIndex((s) => s.id === section.id);
        const { blocks } = await readerAiService.section(
          wb.title,
          wb.instructions,
          wb.content.sections,
          index,
          wb.parts
        );
        const fresh = (await readerStore.getWorkbook(wb.id)) || wb;
        const content = fresh.content!;
        const next: ReaderWorkbook = {
          ...fresh,
          content: {
            ...content,
            sections: content.sections.map((s) =>
              s.id === section.id ? { ...s, status: 'ready', blocks } : s
            ),
          },
          updatedAt: new Date().toISOString(),
        };
        await readerStore.saveWorkbook(next);
        setWb(next);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'The chapter could not be written.');
      } finally {
        setWriting(null);
      }
    },
    [wb, writing]
  );

  // Opening a chapter that is not written yet writes it: that is the "on demand".
  useEffect(() => {
    if (chapter && chapter.status === 'pending' && !writing && !error) write(chapter);
  }, [chapter, writing, error, write]);

  if (wb === undefined)
    return (
      <div className="wb-accent mx-auto max-w-2xl">
        <div className="wb-card h-[10rem] animate-pulse" />
      </div>
    );
  if (wb === null || !wb.content) {
    return (
      <div className="wb-accent mx-auto max-w-2xl space-y-3">
        <p className="text-sm text-muted-foreground">This workbook is not on this device.</p>
        <button
          type="button"
          className="wb-btn"
          onClick={() => update({ wb: null, chapter: null })}
        >
          Back to workbooks
        </button>
      </div>
    );
  }

  const explain = (blockId: string, question: string) => {
    for (const s of ready) {
      const block = s.blocks.find((b) => b.id === blockId);
      if (block) return readerAiService.explain(wb.title, s.title, block, question);
    }
    return Promise.reject(new Error('That part of the workbook was not found.'));
  };

  if (chapter) {
    if (chapter.status === 'ready') {
      return (
        <div className="wb-accent mx-auto w-full max-w-2xl">
          <ChapterView
            workbookId={wb.id}
            sections={ready}
            section={chapter}
            progress={progress}
            explain={explain}
            onOpen={(sid) => {
              if (sid) progress.update((prev) => ({ ...prev, section: sid }), { quiet: true });
              update({ chapter: sid });
            }}
          />
        </div>
      );
    }
    return (
      <div className="wb-accent mx-auto w-full max-w-2xl space-y-3">
        <button
          type="button"
          className="wb-btn wb-btn-sm"
          onClick={() => update({ chapter: null })}
        >
          <Icon name="ArrowLeftIcon" size={14} />
          All chapters
        </button>
        <div className="wb-card wb-wash space-y-3 p-5">
          <h2 className="text-xl font-semibold text-foreground">{chapter.title}</h2>
          {chapter.summary && <p className="text-sm text-muted-foreground">{chapter.summary}</p>}
          {error ? (
            <>
              <AiError message={error} />
              <button
                type="button"
                className="wb-btn wb-btn-primary"
                onClick={() => {
                  setError(null);
                }}
              >
                Try again
              </button>
            </>
          ) : (
            <div className="wb-run" role="status">
              <span className="wb-spinner" aria-hidden="true" />
              <span className="text-sm text-foreground">
                Writing this chapter… about half a minute.
              </span>
            </div>
          )}
        </div>
      </div>
    );
  }

  const stats = workbookStats(wb.content, progress.state);

  return (
    <div className="wb-accent mx-auto w-full max-w-2xl space-y-4">
      <button type="button" className="wb-btn wb-btn-sm" onClick={() => update({ wb: null })}>
        <Icon name="ArrowLeftIcon" size={14} />
        Workbooks
      </button>
      <header className="wb-card wb-wash space-y-3 p-5 sm:p-[1.5rem]">
        <p className="wb-hint">
          {scopeLabel(wb.scope)} of {doc.name} · about {wb.content.estimated_minutes} min
        </p>
        <h2 className="break-words text-xl font-semibold text-foreground md:text-2xl">
          {wb.title}
        </h2>
        {wb.content.summary && (
          <p className="text-sm text-muted-foreground">{wb.content.summary}</p>
        )}
        {wb.content.outcomes.length > 0 && (
          <ul className="list-disc space-y-0.5 pl-5 text-sm text-foreground">
            {wb.content.outcomes.map((o, i) => (
              <li key={i}>{o}</li>
            ))}
          </ul>
        )}
        <div className="flex items-center gap-3">
          <div
            className="wb-progress flex-1"
            role="progressbar"
            aria-label="Workbook"
            aria-valuenow={stats.percent}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <span style={{ width: `${stats.percent}%` }} />
          </div>
          <span className="wb-hint whitespace-nowrap">{stats.percent}% done</span>
        </div>
      </header>

      {error && !chapter && <AiError message={error} />}

      <section className="space-y-2" aria-label="Chapters">
        <p className="wb-hint px-1">Each chapter is written when you open it, one at a time.</p>
        <ol className="space-y-2">
          {sections.map((s, i) => {
            const isReady = s.status === 'ready';
            const isWriting = writing === s.id;
            return (
              <li key={s.id} className="wb-chapter flex items-start gap-3">
                <span className={`wb-chapter-number ${isReady ? 'wb-chapter-ready' : ''}`}>
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="break-words font-medium text-foreground">{s.title}</p>
                  {s.summary && <p className="text-sm text-muted-foreground">{s.summary}</p>}
                  <p className="wb-hint">
                    {s.minutes} min ·{' '}
                    {isReady ? 'Ready' : isWriting ? 'Writing…' : 'Not written yet'}
                  </p>
                </div>
                <button
                  type="button"
                  className={`wb-btn wb-btn-sm ${isReady ? '' : 'wb-btn-primary'}`}
                  disabled={!!writing && !isWriting}
                  onClick={() => update({ chapter: s.id })}
                >
                  {isWriting ? <span className="wb-spinner" aria-hidden="true" /> : null}
                  {isReady ? 'Open' : isWriting ? 'Writing' : 'Write & open'}
                </button>
              </li>
            );
          })}
        </ol>
      </section>

      <div className="flex flex-wrap gap-2 border-t pt-4">
        <button
          type="button"
          className="wb-btn wb-btn-sm wb-btn-danger"
          onClick={async () => {
            const ok = await confirmDialog({
              title: 'Delete this workbook?',
              message: 'Its chapters and your answers are removed from this device.',
              confirmLabel: 'Delete',
              tone: 'danger',
            });
            if (!ok) return;
            await readerStore.deleteWorkbook(wb.id);
            update({ wb: null, chapter: null }, 'replace');
          }}
        >
          <Icon name="TrashIcon" size={14} />
          Delete workbook
        </button>
      </div>
    </div>
  );
}
