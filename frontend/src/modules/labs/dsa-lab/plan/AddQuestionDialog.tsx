'use client';

import { useId, useMemo, useState } from 'react';
import Icon from '@/components/ui/AppIcon';
import Modal from '@/components/ui/Modal';
import type { DSATopic } from '../types';
import { DifficultyTag, LcTag } from '../ui';
import { findUnassignedQuestions, WEEK_CAP, type WeekPlan } from '../weekPlan';

const PAGE_SIZE = 25;

export default function AddQuestionDialog({
  week,
  count,
  plan,
  topics,
  onAdd,
  onCreate,
  onClose,
}: {
  week: number;
  count: number;
  plan: WeekPlan;
  topics: DSATopic[];
  onAdd: (topic: DSATopic) => string | null;
  onCreate: (name: string, brief: string) => Promise<void>;
  onClose: () => void;
}) {
  const titleId = useId();
  const searchId = useId();
  const nameId = useId();
  const briefId = useId();
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const matches = useMemo(
    () => findUnassignedQuestions(topics, plan, query),
    [topics, plan, query]
  );
  const full = count >= WEEK_CAP;
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [brief, setBrief] = useState('');
  const [pending, setPending] = useState(false);

  return (
    <Modal
      isOpen
      onClose={() => {
        if (!pending) onClose();
      }}
      labelledBy={titleId}
      className="dsa-type flex w-full max-w-lg flex-col overflow-hidden rounded-xl border bg-card shadow-lg"
    >
      <div className="flex items-start justify-between gap-2 px-4 pb-3 pt-4 sm:px-5">
        <div>
          <h2 id={titleId} className="text-base font-semibold text-foreground">
            Add questions to Week {week}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {full ? 'Week is full.' : `${WEEK_CAP - count} of ${WEEK_CAP} spots open`}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={pending}
          className="todo-btn todo-btn-ghost px-2"
          aria-label="Close"
        >
          <Icon name="XMarkIcon" size={18} />
        </button>
      </div>
      {creating ? (
        <form
          className="max-h-[60dvh] space-y-3 overflow-y-auto px-4 pb-4 sm:px-5"
          onSubmit={async (event) => {
            event.preventDefault();
            if (pending || full || !name.trim()) return;
            const title = name.trim();
            setPending(true);
            setMessage(null);
            try {
              await onCreate(title, brief.trim());
              setName('');
              setBrief('');
              setCreating(false);
              setMessage({
                text: `Added to Week ${week} and your private User Added section.`,
                error: false,
              });
            } catch (error) {
              setMessage({
                text:
                  error instanceof Error
                    ? error.message
                    : 'Could not save the question. Try again.',
                error: true,
              });
            } finally {
              setPending(false);
            }
          }}
        >
          <p className="text-sm text-muted-foreground">
            This question is only visible to you and will also appear under User Added.
          </p>
          <label className="block text-sm font-medium" htmlFor={nameId}>
            Question title
          </label>
          <input
            id={nameId}
            disabled={pending}
            required
            maxLength={160}
            autoFocus
            className="todo-input min-h-11 w-full px-3 py-2"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <label className="block text-sm font-medium" htmlFor={briefId}>
            Details (optional)
          </label>
          <textarea
            id={briefId}
            disabled={pending}
            rows={3}
            maxLength={2000}
            className="todo-input w-full px-3 py-2"
            value={brief}
            onChange={(event) => setBrief(event.target.value)}
          />
          {message?.error && (
            <p role="alert" className="text-sm text-error">
              {message.text}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              disabled={pending}
              className="todo-btn todo-btn-ghost min-h-11 px-4"
              onClick={() => {
                setCreating(false);
                setMessage(null);
              }}
            >
              Back to search
            </button>
            <button
              type="submit"
              disabled={pending || full || !name.trim()}
              className="todo-btn todo-btn-primary min-h-11 px-4"
            >
              {pending ? 'Saving…' : `Add to Week ${week}`}
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className="px-4 pb-3 sm:px-5">
            <label htmlFor={searchId} className="sr-only">
              Search questions
            </label>
            <input
              id={searchId}
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setLimit(PAGE_SIZE);
              }}
              placeholder="Search title, pattern, or LeetCode number"
              className="todo-input w-full px-3 py-2 text-sm"
            />
            <p
              role="status"
              className={`mt-1 min-h-5 text-xs ${message?.error ? 'text-error' : 'text-muted-foreground'}`}
            >
              {message?.text ?? 'Only questions not already in this plan are shown.'}
            </p>
          </div>
          <div className="max-h-[45dvh] overflow-y-auto overscroll-contain border-y px-4 sm:px-5">
            {matches.length ? (
              <ul className="divide-y">
                {matches.slice(0, limit).map((topic) => (
                  <li key={topic.id} className="flex items-center justify-between gap-2 py-2.5">
                    <div className="min-w-0">
                      <p className="break-words text-sm font-medium text-foreground">
                        {topic.name}
                      </p>
                      <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        <span>{topic.category}</span>
                        <LcTag brief={topic.brief} />
                        <DifficultyTag difficulty={topic.difficulty} />
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={full}
                      aria-label={`Add ${topic.name}`}
                      className="todo-btn todo-btn-secondary h-8 shrink-0 px-2.5"
                      onClick={() => {
                        const error = onAdd(topic);
                        setMessage({
                          text: error ?? `Added ${topic.name} to Week ${week}.`,
                          error: !!error,
                        });
                        if (!error)
                          document.getElementById(searchId)?.focus({ preventScroll: true });
                      }}
                    >
                      Add
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-4 text-sm text-muted-foreground">No unassigned questions match.</p>
            )}
            {matches.length > limit && (
              <button
                type="button"
                onClick={() => setLimit((n) => n + PAGE_SIZE)}
                className="todo-btn todo-btn-quiet my-2"
              >
                Show more questions
              </button>
            )}
          </div>
          <div className="flex flex-wrap justify-between gap-2 px-4 py-3 sm:px-5">
            <button
              type="button"
              disabled={full}
              className="todo-btn todo-btn-secondary min-h-11 px-4"
              onClick={() => {
                setMessage(null);
                setCreating(true);
              }}
            >
              Create my question
            </button>
            <button
              type="button"
              onClick={onClose}
              className="todo-btn todo-btn-primary min-h-11 px-4 py-2"
            >
              Done
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
