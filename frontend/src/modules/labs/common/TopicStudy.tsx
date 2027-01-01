'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import Icon from '@/components/ui/AppIcon';
import { useAuth } from '@/contexts/AuthContext';
import styles from './TopicStudy.module.css';

const NIGHT_KEY = 'lab-topic-night-reading';
const LEGACY_NIGHT_KEY = 'dsa-lab-night-reading';

export function useTopicNightReading() {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    try {
      const preference = localStorage.getItem(NIGHT_KEY) ?? localStorage.getItem(LEGACY_NIGHT_KEY);
      setEnabled(preference === 'on');
    } catch {
      // Reading controls remain available when storage is disabled.
    }
  }, []);

  return {
    enabled,
    toggle: () => {
      setEnabled(!enabled);
      try {
        localStorage.setItem(NIGHT_KEY, enabled ? 'off' : 'on');
      } catch {
        // Keep the preference in memory for this visit.
      }
    },
  };
}

export function TopicStudyHeader({
  title,
  description,
  metadata,
  visual,
  prerequisites,
  actions,
  readyCount,
  sectionCount,
  night,
  onGuide,
}: {
  title: string;
  description: string;
  metadata: ReactNode;
  visual?: ReactNode;
  prerequisites?: ReactNode;
  actions: ReactNode;
  readyCount: number;
  sectionCount: number;
  night: ReturnType<typeof useTopicNightReading>;
  onGuide?: () => void;
}) {
  return (
    <header className={`${styles.hero} ui-ambient`}>
      <div className={styles.heroTools}>
        {onGuide && (
          <button type="button" className={styles.quietButton} onClick={onGuide}>
            <Icon name="BookOpenIcon" size={16} />
            Lab guide
          </button>
        )}
        <button
          type="button"
          className={styles.quietButton}
          onClick={night.toggle}
          aria-pressed={night.enabled}
        >
          <Icon name="MoonIcon" size={16} />
          Night mode
        </button>
      </div>
      <div className={styles.heroBody} data-visual={Boolean(visual)}>
        <div>
          <div className={styles.metadata}>{metadata}</div>
          <h1 className={styles.title}>{title}</h1>
          <p className={styles.description}>{description}</p>
        </div>
        {visual}
      </div>
      {prerequisites}
      {sectionCount > 0 && (
        <div className={styles.progress}>
          <div className="mb-1.5 flex justify-between gap-3 text-sm text-muted-foreground">
            <span>Sections generated</span>
            <span className="font-semibold tabular-nums text-foreground">
              {readyCount} / {sectionCount}
            </span>
          </div>
          <progress
            className={styles.progressBar}
            aria-label="Sections generated"
            max={sectionCount}
            value={readyCount}
          />
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">{actions}</div>
    </header>
  );
}

const GROUPS = [
  { id: 'learn', title: 'Learn', description: 'Foundations, examples, and walkthroughs' },
  { id: 'review', title: 'Review', description: 'Trade-offs, pitfalls, and interview prep' },
  { id: 'practice', title: 'Practice', description: 'Exercises, quizzes, and guided practice' },
  { id: 'resources', title: 'Resources', description: 'References and videos' },
] as const;

type StudyGroup = (typeof GROUPS)[number]['id'];

const PRACTICE_IDS = new Set(['quiz', 'practice', 'drills', 'exercises']);
const REVIEW_IDS = new Set([
  'pitfalls',
  'hyperparameters',
  'comparison',
  'interview',
  'interview_tips',
  'realworld',
  'applications',
  'audience',
  'pythonic',
  'production',
  'patterns',
  'bottlenecks',
  'insights',
  'consistency',
]);

function groupFor(id: string): StudyGroup {
  if (PRACTICE_IDS.has(id)) return 'practice';
  if (REVIEW_IDS.has(id)) return 'review';
  if (id === 'paper' || id === 'references') return 'resources';
  return 'learn';
}

function readSavedSections(key: string): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(value)
      ? value.filter((item): item is string => typeof item === 'string')
      : [];
  } catch {
    return [];
  }
}

export function TopicStudyMaterial<T extends { id: string; label: string }>({
  lab,
  topicId,
  subtopicId,
  definitions,
  isReady,
  renderSection,
  practice,
  resources,
  activeSectionIds,
  revealSectionId,
}: {
  lab: string;
  topicId: string;
  subtopicId?: string;
  definitions: readonly T[];
  isReady: (id: string) => boolean;
  renderSection: (definition: T, bookmark: ReactNode) => ReactNode;
  practice?: ReactNode;
  resources?: ReactNode;
  activeSectionIds?: readonly string[];
  revealSectionId?: string;
}) {
  const { user } = useAuth();
  const storageKey = `lab-topic-revision:${JSON.stringify([user?.id, lab, topicId, subtopicId ?? ''])}`;
  const [saved, setSaved] = useState<string[]>([]);
  const root = useRef<HTMLElement>(null);

  useEffect(() => {
    const sync = () => setSaved(readSavedSections(storageKey));
    const onStorage = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === null) sync();
    };
    sync();
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [storageKey]);

  const toggleBookmark = (id: string) => {
    const next = saved.includes(id) ? saved.filter((item) => item !== id) : [...saved, id];
    setSaved(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // Bookmarks can still be used during this visit.
    }
  };

  const openSection = useCallback((id: string) => {
    const target = document.getElementById(`sec-${id}`);
    if (!target || !root.current?.contains(target)) return;
    const group = target.closest('details');
    if (group) group.open = true;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'start' });
  }, []);

  useEffect(() => {
    if (!revealSectionId) return;
    const frame = requestAnimationFrame(() => openSection(revealSectionId));
    return () => cancelAnimationFrame(frame);
  }, [revealSectionId, openSection]);

  const renderEntry = (definition: T) => {
    const bookmarked = saved.includes(definition.id);
    return (
      <div
        key={definition.id}
        id={`sec-${definition.id}`}
        tabIndex={-1}
        className={styles.sectionTarget}
      >
        {renderSection(
          definition,
          <button
            type="button"
            className={`todo-focus ${styles.bookmark}`}
            aria-label={`Save ${definition.label} for revision`}
            aria-pressed={bookmarked}
            title={bookmarked ? 'Remove from revision' : 'Save for revision'}
            onClick={() => toggleBookmark(definition.id)}
          >
            <Icon name="BookmarkIcon" size={18} variant={bookmarked ? 'solid' : 'outline'} />
          </button>
        )}
      </div>
    );
  };

  if (activeSectionIds) {
    const active = activeSectionIds.flatMap((id) => {
      const definition = definitions.find((entry) => entry.id === id);
      return definition ? [definition] : [];
    });
    return <div className={styles.material}>{active.map(renderEntry)}</div>;
  }

  const savedSections = definitions.filter((definition) => saved.includes(definition.id));

  return (
    <section ref={root} aria-labelledby="study-material" className={styles.material}>
      <h2 id="study-material">Study material</h2>
      <details className={styles.group}>
        <summary className={`todo-focus ${styles.summary}`}>
          <span>
            <span className={styles.groupTitle}>Saved for revision</span>
            <span className={styles.groupDescription}>
              {savedSections.length
                ? `${savedSections.length} saved`
                : 'Bookmark sections you want to revisit'}
            </span>
          </span>
          <Icon name="ChevronDownIcon" size={18} className={styles.chevron} />
        </summary>
        <div className={styles.groupBody}>
          {savedSections.length ? (
            <ul className={styles.revisionList}>
              {savedSections.map(({ id, label }) => (
                <li key={id}>
                  <button
                    type="button"
                    className={styles.revisionLink}
                    onClick={() => openSection(id)}
                  >
                    <Icon name="BookmarkIcon" size={16} />
                    {label}
                    <Icon name="ArrowRightIcon" size={16} className="ml-auto shrink-0" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-2 pb-2 text-sm text-muted-foreground">
              Use the bookmark button beside a section title to save it here.
            </p>
          )}
        </div>
      </details>
      {GROUPS.map((group) => {
        const entries = definitions.filter((definition) => groupFor(definition.id) === group.id);
        const extra =
          group.id === 'practice' ? practice : group.id === 'resources' ? resources : null;
        if (!entries.length && !extra) return null;
        const ready = entries.filter(({ id }) => isReady(id)).length;
        return (
          <details className={styles.group} key={group.id}>
            <summary className={`todo-focus ${styles.summary}`}>
              <span>
                <span className={styles.groupTitle}>{group.title}</span>
                <span className={styles.groupDescription}>{group.description}</span>
              </span>
              <span className={styles.groupMeta}>
                {ready > 0 && (
                  <span>
                    {ready}/{entries.length} ready
                  </span>
                )}
                <Icon name="ChevronDownIcon" size={18} className={styles.chevron} />
              </span>
            </summary>
            <div className={styles.groupBody}>
              {extra}
              {entries.map(renderEntry)}
            </div>
          </details>
        );
      })}
    </section>
  );
}
