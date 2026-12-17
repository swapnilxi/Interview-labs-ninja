'use client';

import { useId, useState } from 'react';
import Icon from '@/components/ui/AppIcon';
import { confirmDialog } from '@/lib/ui/confirm';
import { toast } from '@/lib/ui/toast';
import type { Guided } from './useGuided';
import { Spinner } from './ui';
import type { Difficulty, QuestionKind } from './types';

const KINDS: { value: QuestionKind; label: string }[] = [
  { value: 'concept', label: 'Concept' },
  { value: 'implementation', label: 'Implementation' },
  { value: 'algorithm', label: 'Algorithm' },
  { value: 'scenario', label: 'Scenario' },
];
const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard'];
const MIN_TITLE = 3;
const MAX_TITLE = 400;

const selectClass = 'h-9 rounded-[10px] border border-border bg-card px-2 text-xs text-foreground';

/**
 * "Write your own": a question typed by hand, no AI. A learner adds it to this phase of their own path. An admin can tick
 * "Add for everyone" instead: it goes to the "Added for everyone" phase at the top of every learner's path on this page.
 * In the shared phase itself (`sharedOnly`) the form only shares.
 */
export default function WriteQuestionForm({
  guided,
  phaseId,
  sharedOnly = false,
}: {
  guided: Guided;
  phaseId: string;
  sharedOnly?: boolean;
}) {
  const ids = useId();
  const canShare = guided.shared.canShare;
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [objective, setObjective] = useState('');
  const [kind, setKind] = useState<QuestionKind>('concept');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [forEveryone, setForEveryone] = useState(sharedOnly);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (sharedOnly && !canShare) return null;
  const share = sharedOnly || (canShare && forEveryone);

  const reset = () => {
    setTitle('');
    setObjective('');
    setKind('concept');
    setDifficulty('medium');
    setError(null);
  };

  const submit = async () => {
    const t = title.trim();
    if (t.length < MIN_TITLE) {
      setError('Write the question first.');
      return;
    }
    setError(null);
    if (share) {
      setBusy(true);
      const err = await guided.actions.shareQuestion({ title: t, objective, kind, difficulty });
      setBusy(false);
      if (err) {
        setError(err);
        return;
      }
      toast.success('Added for everyone on this topic.');
    } else {
      const err = guided.actions.addOwn(phaseId, { title: t, objective, kind, difficulty });
      if (err) {
        setError(err);
        return;
      }
      toast.success('Question added.');
    }
    reset();
    setOpen(false);
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="todo-btn todo-btn-quiet"
        aria-expanded={false}
      >
        <Icon name="PencilSquareIcon" size={15} aria-hidden="true" />
        {sharedOnly ? 'Add a question for everyone' : 'Write your own'}
      </button>
    );
  }

  return (
    <form
      className="mt-1 w-full rounded-xl border bg-[var(--color-fill)] p-3"
      aria-label={share ? 'Add a question for everyone' : 'Write your own question'}
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <label htmlFor={`${ids}-title`} className="text-[13px] font-medium text-foreground">
        Question
      </label>
      <textarea
        id={`${ids}-title`}
        value={title}
        onChange={(e) => {
          setTitle(e.target.value);
          setError(null);
        }}
        maxLength={MAX_TITLE}
        rows={2}
        autoFocus
        placeholder="e.g. How does a hash map handle two keys with the same hash?"
        className="todo-input todo-input-quiet mt-1 w-full resize-y px-3 py-2 text-[16px] sm:text-sm"
      />
      <label
        htmlFor={`${ids}-objective`}
        className="mt-2 block text-[13px] font-medium text-foreground"
      >
        What it should teach <span className="font-normal text-muted-foreground">(optional)</span>
      </label>
      <input
        id={`${ids}-objective`}
        value={objective}
        onChange={(e) => setObjective(e.target.value)}
        maxLength={800}
        className="todo-input todo-input-quiet mt-1 w-full px-3 py-2 text-[16px] sm:text-sm"
      />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value as QuestionKind)}
          aria-label="Kind of question"
          className={selectClass}
        >
          {KINDS.map((k) => (
            <option key={k.value} value={k.value}>
              {k.label}
            </option>
          ))}
        </select>
        <select
          value={difficulty}
          onChange={(e) => setDifficulty(e.target.value as Difficulty)}
          aria-label="Difficulty"
          className={selectClass}
        >
          {DIFFICULTIES.map((d) => (
            <option key={d} value={d}>
              {d[0].toUpperCase() + d.slice(1)}
            </option>
          ))}
        </select>
      </div>
      {canShare && !sharedOnly && (
        <label className="mt-2.5 flex cursor-pointer items-start gap-2 text-[13px]">
          <input
            type="checkbox"
            checked={forEveryone}
            onChange={(e) => setForEveryone(e.target.checked)}
            className="mt-0.5"
          />
          <span>
            <span className="font-medium text-foreground">Add for everyone</span>
            <span className="block text-xs text-muted-foreground">
              Goes to “Added for everyone” at the top of every learner’s path on this topic.
            </span>
          </span>
        </label>
      )}
      {error && (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {error}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="submit" disabled={busy} className="todo-btn todo-btn-primary">
          {busy ? <Spinner size={14} /> : <Icon name="PlusIcon" size={15} aria-hidden="true" />}
          {share ? 'Add for everyone' : 'Add question'}
        </button>
        <button
          type="button"
          onClick={() => {
            reset();
            setOpen(false);
          }}
          className="todo-btn todo-btn-quiet"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

/** Admin only, in the shared phase: the shared questions with a button that removes one for everyone. */
export function SharedQuestionAdmin({ guided }: { guided: Guided }) {
  const [busyId, setBusyId] = useState<number | null>(null);
  if (!guided.shared.canShare || !guided.shared.questions.length) return null;

  const remove = async (id: number, title: string) => {
    const ok = await confirmDialog({
      title: 'Remove for everyone?',
      message: `“${title}” leaves every learner’s path on this topic. Learners who already worked on it keep it.`,
      confirmLabel: 'Remove',
      tone: 'danger',
    });
    if (!ok) return;
    setBusyId(id);
    const err = await guided.actions.unshareQuestion(id);
    setBusyId(null);
    if (err) toast.error(err);
    else toast.success('Removed for everyone.');
  };

  return (
    <details className="mt-2 w-full px-0.5">
      <summary className="cursor-pointer text-xs text-muted-foreground">
        Manage shared questions (admin)
      </summary>
      <ul className="mt-1.5 space-y-1">
        {guided.shared.questions.map((q) => (
          <li key={q.id} className="flex items-start gap-2 text-[13px]">
            <span className="min-w-0 flex-1 leading-snug text-foreground">{q.title}</span>
            <button
              type="button"
              onClick={() => void remove(q.id, q.title)}
              disabled={busyId === q.id}
              className="todo-btn todo-btn-quiet shrink-0"
              aria-label={`Remove “${q.title}” for everyone`}
            >
              {busyId === q.id ? (
                <Spinner size={14} />
              ) : (
                <Icon name="TrashIcon" size={15} aria-hidden="true" />
              )}
              Remove
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}
