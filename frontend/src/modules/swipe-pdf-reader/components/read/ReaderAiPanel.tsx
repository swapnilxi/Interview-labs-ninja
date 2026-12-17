'use client';

import { useState } from 'react';
import Icon from '@/components/ui/AppIcon';
import AiError from '@/modules/labs/common/AiError';
import type { PdfDocument } from '../../types';
import { readerAiService, type AssistAction } from '../../utils/readerAiService';
import { docUnits, wholeText } from '../../utils/library';
import { normalizeFormat } from '../../utils/formats';

type Target = 'selection' | 'page' | 'document';

interface Answer {
  id: number;
  action: AssistAction;
  target: string;
  question?: string;
  text: string;
}

const ACTIONS: Array<{ id: Exclude<AssistAction, 'ask'>; label: string; icon: string }> = [
  { id: 'explain', label: 'Explain', icon: 'LightBulbIcon' },
  { id: 'simplify', label: 'Simplify', icon: 'SparklesIcon' },
  { id: 'summarize', label: 'Summarize', icon: 'Bars3BottomLeftIcon' },
  { id: 'key_points', label: 'Key points', icon: 'ListBulletIcon' },
];

const ACTION_LABEL: Record<AssistAction, string> = {
  explain: 'Explanation',
  simplify: 'In simpler words',
  summarize: 'Summary',
  key_points: 'Key points',
  ask: 'Answer',
};

/**
 * Help while reading: explain, simplify, summarize or list the key points of the selected text, the page in view
 * (PDF) or the whole document, or ask a question about it. One AI call per click; answers stay in the panel for this
 * visit (newest first) and are never saved. Also the way into Swipe cards and a workbook for this page.
 */
export default function ReaderAiPanel({
  doc,
  selection,
  page,
  onClearSelection,
  onWorkbookForPage,
  onSwipe,
  onClose,
}: {
  doc: PdfDocument;
  selection: string;
  /** The PDF page in view (0 when the document has no pages). */
  page: number;
  onClearSelection: () => void;
  onWorkbookForPage?: (page: number) => void;
  onSwipe: () => void;
  onClose?: () => void;
}) {
  const isPdf = normalizeFormat(doc.sourceType) === 'pdf' && page > 0;
  const [target, setTarget] = useState<Target>(
    selection ? 'selection' : isPdf ? 'page' : 'document'
  );
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState<AssistAction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [lastSelection, setLastSelection] = useState(selection);

  // A new selection makes "Selection" the target (the reader just pointed at something).
  if (selection !== lastSelection) {
    setLastSelection(selection);
    if (selection) setTarget('selection');
    else if (target === 'selection') setTarget(isPdf ? 'page' : 'document');
  }

  const effective: Target =
    target === 'selection' && !selection ? (isPdf ? 'page' : 'document') : target;

  const targetText = (): { text: string; label: string } => {
    if (effective === 'selection') return { text: selection, label: 'Selection' };
    if (effective === 'page') {
      const unit = docUnits(doc)[page - 1];
      return { text: unit?.text || '', label: `Page ${page}` };
    }
    return { text: wholeText(doc), label: 'Whole document' };
  };

  const run = async (action: AssistAction) => {
    const { text, label } = targetText();
    if (!text.trim()) {
      setError(
        effective === 'page'
          ? 'This page has no text to work with.'
          : 'There is no text to work with.'
      );
      return;
    }
    if (action === 'ask' && !question.trim()) return;
    setBusy(action);
    setError(null);
    try {
      const res = await readerAiService.assist(
        action,
        doc.name,
        text,
        action === 'ask' ? question.trim() : ''
      );
      setAnswers((prev) => [
        {
          id: Date.now(),
          action,
          target: label,
          question: action === 'ask' ? question.trim() : undefined,
          text: res.text,
        },
        ...prev,
      ]);
      if (action === 'ask') setQuestion('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The AI could not answer.');
    } finally {
      setBusy(null);
    }
  };

  const chip = (id: Target, label: string, disabled = false) => (
    <button
      key={id}
      type="button"
      role="radio"
      aria-checked={effective === id}
      disabled={disabled}
      onClick={() => setTarget(id)}
      className={`min-h-[36px] rounded-full px-3 text-xs font-medium transition-colors disabled:opacity-40 ${
        effective === id
          ? 'bg-foreground text-background'
          : 'bg-muted text-muted-foreground hover:text-foreground'
      }`}
    >
      {label}
    </button>
  );

  return (
    <aside className="flex h-full flex-col" aria-label="AI reading help">
      <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
        <div className="flex items-center gap-2">
          <Icon name="SparklesIcon" size={18} className="lab-ink" />
          <h2 className="text-sm font-semibold text-foreground">Reading help</h2>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close reading help"
            className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <Icon name="XMarkIcon" size={18} />
          </button>
        )}
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
        <section className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground">Work on</p>
          <div role="radiogroup" aria-label="Work on" className="flex flex-wrap gap-1.5">
            {chip('selection', 'Selection', !selection)}
            {isPdf && chip('page', `Page ${page}`)}
            {chip('document', 'Whole document')}
          </div>
          {selection ? (
            <div className="flex items-start gap-2 rounded-xl bg-muted px-3 py-2">
              <p className="line-clamp-3 flex-1 text-xs text-muted-foreground">“{selection}”</p>
              <button
                type="button"
                onClick={onClearSelection}
                className="shrink-0 text-xs font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground"
              >
                Clear
              </button>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              Select text in the document to work on just that.
            </p>
          )}
        </section>

        <section className="grid grid-cols-2 gap-2">
          {ACTIONS.map((a) => (
            <button
              key={a.id}
              type="button"
              disabled={busy !== null}
              onClick={() => run(a.id)}
              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border bg-card text-sm font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50"
            >
              <Icon
                name={busy === a.id ? 'ArrowPathIcon' : a.icon}
                size={16}
                className={busy === a.id ? 'animate-spin' : 'text-muted-foreground'}
              />
              {a.label}
            </button>
          ))}
        </section>

        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run('ask');
          }}
        >
          <label className="flex-1">
            <span className="sr-only">Ask about this</span>
            <textarea
              rows={2}
              value={question}
              maxLength={500}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  run('ask');
                }
              }}
              placeholder="Ask a question about it…"
              className="w-full resize-none rounded-xl border bg-background px-3 py-2 text-base text-foreground focus:outline-none focus:ring-2 focus:mix-ring-primary/40 sm:text-sm"
            />
          </label>
          <button
            type="submit"
            disabled={busy !== null || !question.trim()}
            aria-label="Ask"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground disabled:opacity-40"
          >
            <Icon
              name={busy === 'ask' ? 'ArrowPathIcon' : 'PaperAirplaneIcon'}
              size={18}
              className={busy === 'ask' ? 'animate-spin' : ''}
            />
          </button>
        </form>

        {error && <AiError message={error} />}

        {answers.map((a) => (
          <article key={a.id} className="space-y-2 rounded-2xl border bg-card p-4">
            <header className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted-foreground">
                {ACTION_LABEL[a.action]} · {a.target}
              </p>
              <button
                type="button"
                onClick={() => navigator.clipboard?.writeText(a.text).catch(() => {})}
                aria-label="Copy"
                className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <Icon name="ClipboardDocumentIcon" size={15} />
              </button>
            </header>
            {a.question && <p className="text-sm font-medium text-foreground">{a.question}</p>}
            <AnswerText text={a.text} />
          </article>
        ))}

        <section className="space-y-2 border-t pt-4">
          <p className="text-xs font-medium text-muted-foreground">Learn it another way</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onSwipe}
              className="flex min-h-[40px] items-center gap-1.5 rounded-full bg-muted px-3 text-sm text-foreground hover:mix-bg-muted/70"
            >
              <Icon name="Square3Stack3DIcon" size={16} />
              Swipe cards
            </button>
            {onWorkbookForPage && (
              <button
                type="button"
                onClick={() => onWorkbookForPage(isPdf ? page : 0)}
                className="flex min-h-[40px] items-center gap-1.5 rounded-full bg-muted px-3 text-sm text-foreground hover:mix-bg-muted/70"
              >
                <Icon name="BookOpenIcon" size={16} />
                {isPdf ? `Workbook for page ${page}` : 'Make a workbook'}
              </button>
            )}
          </div>
        </section>
      </div>
    </aside>
  );
}

/** Plain-text answer: paragraphs, and "- " lines as a list. */
function AnswerText({ text }: { text: string }) {
  const blocks = text
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);
  return (
    <div className="space-y-2 text-sm leading-relaxed text-foreground">
      {blocks.map((block, i) => {
        const lines = block.split('\n');
        if (lines.every((l) => /^\s*[-•*]\s+/.test(l))) {
          return (
            <ul key={i} className="list-disc space-y-1 pl-5">
              {lines.map((l, j) => (
                <li key={j}>{l.replace(/^\s*[-•*]\s+/, '')}</li>
              ))}
            </ul>
          );
        }
        return (
          <p key={i} className="whitespace-pre-wrap">
            {block}
          </p>
        );
      })}
    </div>
  );
}
