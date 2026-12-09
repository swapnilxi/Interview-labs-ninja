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
  onClose,
}: {
  week: number;
  count: number;
  plan: WeekPlan;
  topics: DSATopic[];
  onAdd: (topic: DSATopic) => string | null;
  onClose: () => void;
}) {
  const titleId = useId();
  const searchId = useId();
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const matches = useMemo(
    () => findUnassignedQuestions(topics, plan, query),
    [topics, plan, query]
  );
  const full = count >= WEEK_CAP;

  return (
    <Modal
      isOpen
      onClose={onClose}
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
          className="todo-btn todo-btn-ghost px-2"
          aria-label="Close"
        >
          <Icon name="XMarkIcon" size={18} />
        </button>
      </div>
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
                  <p className="break-words text-sm font-medium text-foreground">{topic.name}</p>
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
                    if (!error) document.getElementById(searchId)?.focus({ preventScroll: true });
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
      <div className="flex justify-end px-4 py-3 sm:px-5">
        <button type="button" onClick={onClose} className="todo-btn todo-btn-primary px-4 py-2">
          Done
        </button>
      </div>
    </Modal>
  );
}
