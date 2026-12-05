'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { DSATopic } from '../labs/dsa-lab/types';
import { topicHref, type JourneyData } from './model';
import styles from './journey.module.css';

export default function MistakeNotebook({
  topics,
  data,
  update,
}: {
  topics: DSATopic[];
  data: JourneyData;
  update: (transform: (current: JourneyData) => JourneyData) => void;
}) {
  const [text, setText] = useState('');
  const [topicId, setTopicId] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [filter, setFilter] = useState('');
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState('recent');
  const records = data.notes
    .filter(
      (note) =>
        (!filter || (filter === 'resolved' ? note.resolved : !note.resolved)) &&
        (!category || topics.find((topic) => topic.id === note.topicId)?.category === category)
    )
    .sort((a, b) => (sort === 'frequent' ? b.count - a.count || b.at - a.at : b.at - a.at));
  return (
    <section className={styles.surface} aria-labelledby="notes-heading">
      <h2 id="notes-heading">Mistake notebook</h2>
      <form
        className={styles.exercise}
        onSubmit={(event) => {
          event.preventDefault();
          if (!text.trim() || !topicId) return;
          const at = Date.now();
          const note = {
            id: crypto.randomUUID(),
            topicId,
            text: text.trim(),
            at,
            count: 1,
            kind: 'manual' as const,
            resolved: false,
          };
          update((current) => ({ ...current, notes: [note, ...current.notes] }));
          setText('');
        }}
      >
        <label>
          Problem
          <select value={topicId} required onChange={(event) => setTopicId(event.target.value)}>
            <option value="">Select a problem</option>
            {topics.map((topic) => (
              <option key={topic.id} value={topic.id}>
                {topic.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          What went wrong?
          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={3}
            required
            maxLength={1400}
          />
        </label>
        <button className={styles.primary} disabled={!text.trim() || !topicId}>
          Save mistake
        </button>
      </form>
      <div className={styles.sectionHead}>
        <h3>Recorded mistakes</h3>
        <select
          aria-label="Filter mistakes"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        >
          <option value="">All mistakes</option>
          <option value="open">Unresolved</option>
          <option value="resolved">Resolved</option>
        </select>
      </div>
      <div className={styles.patternActions}>
        <select
          aria-label="Filter mistakes by pattern"
          value={category}
          onChange={(event) => setCategory(event.target.value)}
        >
          <option value="">All patterns</option>
          {[...new Set(topics.map((topic) => topic.category))].map((pattern) => (
            <option key={pattern}>{pattern}</option>
          ))}
        </select>
        <select
          aria-label="Sort mistakes"
          value={sort}
          onChange={(event) => setSort(event.target.value)}
        >
          <option value="recent">Most recent</option>
          <option value="frequent">Most frequent</option>
        </select>
      </div>
      {records.length === 0 && (
        <p className={styles.empty}>Incorrect quiz answers and your notes appear here.</p>
      )}
      <ul className={styles.plainList}>
        {records.map((note) => {
          const topic = topics.find(({ id }) => id === note.topicId);
          return (
            <li key={note.id}>
              <p className={styles.meta}>
                {topic ? `${topic.category} · ${topic.name}` : 'DSA problem'} ·{' '}
                {note.kind === 'quiz'
                  ? 'Quiz'
                  : note.kind === 'code'
                    ? 'Code test'
                    : 'Practice note'}{' '}
                · {note.count} occurrence{note.count === 1 ? '' : 's'} ·{' '}
                {new Date(note.at).toLocaleDateString()}
              </p>
              {editing === note.id ? (
                <form
                  className={styles.exercise}
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (!editText.trim()) return;
                    update((current) => ({
                      ...current,
                      notes: current.notes.map((item) =>
                        item.id === note.id ? { ...item, text: editText.trim() } : item
                      ),
                    }));
                    setEditing(null);
                  }}
                >
                  <textarea
                    aria-label="Edit mistake"
                    value={editText}
                    rows={3}
                    maxLength={1400}
                    onChange={(event) => setEditText(event.target.value)}
                  />
                  <div className={styles.patternActions}>
                    <button className={styles.primary}>Save edit</button>
                    <button
                      className={styles.button}
                      type="button"
                      onClick={() => setEditing(null)}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              ) : (
                <p>{note.text}</p>
              )}
              <div className={styles.patternActions}>
                <button
                  className={styles.button}
                  type="button"
                  onClick={() => {
                    setEditing(note.id);
                    setEditText(note.text);
                  }}
                >
                  Edit
                </button>
                <button
                  className={styles.button}
                  type="button"
                  onClick={() =>
                    update((current) => ({
                      ...current,
                      notes: current.notes.map((item) =>
                        item.id === note.id ? { ...item, resolved: !item.resolved } : item
                      ),
                    }))
                  }
                >
                  {note.resolved ? 'Reopen' : 'Mark resolved'}
                </button>
                {topic && (
                  <Link className={styles.textLink} href={topicHref(topic.id, 'recall')}>
                    Practice recall
                  </Link>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
