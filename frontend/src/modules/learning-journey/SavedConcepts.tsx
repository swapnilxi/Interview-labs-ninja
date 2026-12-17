'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Icon from '@/components/ui/AppIcon';
import { useAuth } from '@/contexts/AuthContext';
import type { DSATopic } from '../labs/dsa-lab/types';
import { SECTION_DEFS } from '../labs/dsa-lab/sectionContent';
import { topicHref } from './model';
import styles from './journey.module.css';

interface SectionBookmark {
  topicId: string;
  subtopicId: string;
  sectionId: string;
}

export default function SavedConcepts({
  topics,
  savedTopics,
}: {
  topics: DSATopic[];
  savedTopics: string[];
}) {
  const { user } = useAuth();
  const [sections, setSections] = useState<SectionBookmark[]>([]);

  useEffect(() => {
    const read = () => {
      const bookmarks: SectionBookmark[] = [];
      try {
        for (const topic of topics) {
          for (const subtopicId of ['', ...topic.subtopics.map(({ id }) => id)]) {
            const key = `lab-topic-revision:${JSON.stringify([user?.id, 'dsa', topic.id, subtopicId])}`;
            const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
            if (Array.isArray(saved)) {
              for (const sectionId of new Set(saved)) {
                if (typeof sectionId === 'string')
                  bookmarks.push({ topicId: topic.id, subtopicId, sectionId });
              }
            }
          }
        }
      } catch {
        // A disabled or damaged storage entry leaves the available bookmarks visible.
      }
      setSections(bookmarks);
    };
    read();
    window.addEventListener('storage', read);
    return () => window.removeEventListener('storage', read);
  }, [topics, user?.id]);

  const problems = topics.filter(({ id }) => savedTopics.includes(id));
  return (
    <section className={styles.surface}>
      <h2>Saved concepts</h2>
      {!problems.length && !sections.length && (
        <p className={styles.empty}>Bookmark a problem or a lesson section to add it here.</p>
      )}
      <ul className={styles.plainList}>
        {problems.map((topic) => (
          <li key={topic.id}>
            <Link className={styles.textLink} href={topicHref(topic.id)}>
              <Icon name="BookmarkIcon" size={16} />
              {topic.name}
            </Link>
            <p className={styles.meta}>{topic.category}</p>
          </li>
        ))}
        {sections.map(({ topicId, subtopicId, sectionId }) => {
          const topic = topics.find(({ id }) => id === topicId);
          const definition = SECTION_DEFS.find(({ id }) => id === sectionId);
          if (!topic || !definition) return null;
          const params = new URLSearchParams({
            topic: topicId,
            stage: 'overview',
            section: sectionId,
            from: 'journey',
          });
          if (subtopicId) params.set('sub', subtopicId);
          const page = topic.subtopics.find(({ id }) => id === subtopicId);
          return (
            <li key={params.toString()}>
              <Link className={styles.textLink} href={`/dsa-lab?${params}`}>
                <Icon name="BookmarkIcon" size={16} />
                {definition.label}
              </Link>
              <p className={styles.meta}>{page ? `${topic.name} · ${page.name}` : topic.name}</p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
