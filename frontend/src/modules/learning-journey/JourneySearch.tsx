'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Icon from '@/components/ui/AppIcon';
import { useAuth } from '@/contexts/AuthContext';
import { LAB_NAV_CATALOG, LABS_PROJECT_LINK } from '../labs/common/labCatalog';
import { OPEN_JOURNEY_SEARCH, LEARNING_NAV } from './navigation';
import { topicHref } from './model';
import { useJourneyCatalogue } from './useJourney';
import styles from './journey.module.css';

const places = [
  ...LEARNING_NAV.flatMap((group) => [...group.links]),
  ...LAB_NAV_CATALOG,
  LABS_PROJECT_LINK,
  { label: 'Video Generator (Framecraft)', path: '/video-generator', icon: 'VideoCameraIcon' },
];

export default function JourneySearch() {
  const { user } = useAuth();
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const { topics, failed } = useJourneyCatalogue(open && Boolean(user));
  const q = query.trim().toLowerCase();
  const results = [
    ...places
      .filter(({ label }) => !q || label.toLowerCase().includes(q))
      .map(({ label, path, icon }) => ({ label, path, icon, category: 'Workspace' })),
    ...(q
      ? (topics ?? [])
          .filter((topic) => `${topic.name} ${topic.category}`.toLowerCase().includes(q))
          .map((topic) => ({
            label: topic.name,
            path: topicHref(topic.id),
            icon: 'DocumentTextIcon',
            category: topic.category,
          }))
      : []),
  ].slice(0, 12);

  useEffect(() => {
    if (!user) return;
    const show = () => {
      if (!dialog.current || dialog.current.open) return;
      setQuery('');
      setIndex(0);
      dialog.current.showModal();
      setOpen(true);
      input.current?.focus();
    };
    const shortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        show();
      }
    };
    window.addEventListener('keydown', shortcut);
    window.addEventListener(OPEN_JOURNEY_SEARCH, show);
    return () => {
      window.removeEventListener('keydown', shortcut);
      window.removeEventListener(OPEN_JOURNEY_SEARCH, show);
    };
  }, [user]);

  const go = (path: string) => {
    dialog.current?.close();
    router.push(path);
  };

  if (!user) return null;
  return (
    <dialog
      ref={dialog}
      className={styles.command}
      aria-labelledby="command-title"
      onClose={() => setOpen(false)}
    >
      <div className={styles.commandHead}>
        <h2 id="command-title">Search LabNinja</h2>
        <button
          className={styles.button}
          type="button"
          onClick={() => dialog.current?.close()}
          aria-label="Close search"
        >
          <Icon name="XMarkIcon" size={18} />
        </button>
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (results[index]) go(results[index].path);
        }}
      >
        <label className={styles.search}>
          <Icon name="MagnifyingGlassIcon" size={18} />
          <input
            ref={input}
            value={query}
            placeholder="Search problems and workspaces"
            aria-label="Search problems and workspaces"
            onChange={(event) => {
              setQuery(event.target.value);
              setIndex(0);
            }}
            onKeyDown={(event) => {
              if (!results.length || !['ArrowDown', 'ArrowUp'].includes(event.key)) return;
              event.preventDefault();
              setIndex(
                (previous) =>
                  (previous + (event.key === 'ArrowDown' ? 1 : results.length - 1)) % results.length
              );
            }}
          />
        </label>
      </form>
      <ul className={styles.commandResults}>
        {results.map((result, i) => (
          <li key={result.path}>
            <button
              type="button"
              className={styles.revisionLink}
              data-current={i === index}
              onClick={() => go(result.path)}
            >
              <Icon name={result.icon} size={18} />
              <span>{result.label}</span>
              <small>{result.category}</small>
            </button>
          </li>
        ))}
      </ul>
      {q && !topics && !failed && <p role="status">Loading problems…</p>}
      {q && failed && (
        <p role="status">Problem search is unavailable. Workspace links are still searchable.</p>
      )}
      {results.length === 0 && topics && <p role="status">No results.</p>}
    </dialog>
  );
}
