'use client';

import { useState } from 'react';
import type { DSATopic } from '../labs/dsa-lab/types';
import type { RecallGrade } from './model';
import styles from './journey.module.css';

export default function RevisionExercise({
  topic,
  onGrade,
}: {
  topic: DSATopic;
  onGrade: (grade: RecallGrade) => void;
}) {
  const [answer, setAnswer] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [prompt, setPrompt] = useState('approach');
  const activities = [
    {
      id: 'approach',
      title: 'Recall the approach',
      text: 'Explain the key invariant and the first step you would take.',
    },
    {
      id: 'pattern',
      title: 'Recognize the pattern',
      text: 'Name the pattern and describe the clues in the problem statement.',
    },
    {
      id: 'edge',
      title: 'Find an edge case',
      text: 'Give a small tricky input and predict its output before running any code.',
    },
    {
      id: 'complexity',
      title: 'Explain complexity',
      text: 'Derive the time and auxiliary space cost. Name the operation that dominates the runtime.',
    },
  ];
  const activity = activities.find(({ id }) => id === prompt)!;
  const reference =
    topic.subtopics.find((sub) => /^(?:remember|edge)$/i.test(sub.name))?.brief ?? topic.brief;
  return (
    <div className={styles.exercise}>
      <label>
        Review activity
        <select
          value={prompt}
          onChange={(event) => {
            setPrompt(event.target.value);
            setAnswer('');
            setRevealed(false);
          }}
        >
          {activities.map(({ id, title }) => (
            <option key={id} value={id}>
              {title}
            </option>
          ))}
        </select>
      </label>
      <label>
        <strong>{activity.title}</strong>
        <span>{activity.text}</span>
        <textarea value={answer} onChange={(event) => setAnswer(event.target.value)} rows={4} />
      </label>
      {revealed ? (
        <>
          <p>
            <strong>Compare with the catalogue note</strong>
            <br />
            {reference}
          </p>
          <div className={styles.patternActions}>
            <button type="button" className={styles.button} onClick={() => onGrade('again')}>
              Review again tomorrow
            </button>
            <button type="button" className={styles.primary} onClick={() => onGrade('recalled')}>
              I recalled it
            </button>
          </div>
        </>
      ) : (
        <button
          type="button"
          className={styles.button}
          disabled={!answer.trim()}
          onClick={() => setRevealed(true)}
        >
          Check my recall
        </button>
      )}
    </div>
  );
}
