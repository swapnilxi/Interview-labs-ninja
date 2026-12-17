'use client';

import { useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/http/apiClient';
import type { DSATopic } from '../labs/dsa-lab/types';
import styles from './journey.module.css';

interface SnippetSummary {
  id: number;
  topic_id: string;
  subtopic_id: string;
  section_id: string;
  title: string;
  language: string;
}

export default function SavedCode({ topics }: { topics: DSATopic[] }) {
  const [items, setItems] = useState<SnippetSummary[] | null>(null);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const load = async () => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const response = await apiFetch(
        `/lab-sections/snippets/index?lab=dsa&offset=${items?.length ?? 0}`
      );
      if (!response.ok) throw new Error('Saved code unavailable');
      const result: { snippets: SnippetSummary[]; has_more: boolean } = await response.json();
      setItems((previous) => [...(previous ?? []), ...result.snippets]);
      setMore(result.has_more);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <details
      className={styles.surface}
      onToggle={(event) => {
        if (event.currentTarget.open && !items && !failed) void load();
      }}
    >
      <summary>Saved code snippets</summary>
      {busy && <p role="status">Loading saved code…</p>}
      {failed && (
        <p role="alert">
          Saved code could not load.{' '}
          <button type="button" className={styles.button} onClick={load}>
            Retry
          </button>
        </p>
      )}
      {items?.length === 0 && (
        <p>Save a snippet from the Approaches or Implement stage to find it here.</p>
      )}
      {items && (
        <ul className={styles.plainList}>
          {items.map((snippet) => {
            const topic = topics.find(({ id }) => id === snippet.topic_id);
            const query = new URLSearchParams({
              topic: snippet.topic_id,
              stage: 'overview',
              section: snippet.section_id,
              from: 'journey',
            });
            if (snippet.subtopic_id) query.set('sub', snippet.subtopic_id);
            return (
              <li key={snippet.id}>
                {topic ? (
                  <Link className={styles.textLink} href={`/dsa-lab?${query}`}>
                    {snippet.title || 'Untitled snippet'}
                  </Link>
                ) : (
                  <strong>{snippet.title || 'Untitled snippet'}</strong>
                )}
                <p>
                  {topic?.name ?? 'Topic unavailable'} · {snippet.language}
                </p>
              </li>
            );
          })}
        </ul>
      )}
      {more && (
        <button type="button" className={styles.button} disabled={busy} onClick={load}>
          Load more
        </button>
      )}
    </details>
  );
}
