'use client';

import { useId, useState } from 'react';
import study from '../common/TopicStudy.module.css';
import styles from './CourseSchedulePreview.module.css';

export default function CourseSchedulePreview() {
  const [hasCycle, setHasCycle] = useState(false);
  const arrowId = useId();
  const cycleArrowId = useId();

  return (
    <figure className={styles.graph}>
      <div className={styles.graphTop}>
        <span>Prerequisite graph</span>
        <button
          type="button"
          className={study.quietButton}
          aria-pressed={hasCycle}
          onClick={() => setHasCycle((value) => !value)}
        >
          Cycle
        </button>
      </div>
      <svg viewBox="0 0 244 92" aria-hidden="true" className={styles.graphDiagram}>
        <defs>
          <marker
            id={arrowId}
            viewBox="0 0 8 8"
            markerWidth="6"
            markerHeight="6"
            refX="7"
            refY="4"
            orient="auto"
          >
            <path d="M1 1l5 3-5 3" fill="none" stroke="var(--study-accent)" strokeWidth="1.5" />
          </marker>
          <marker
            id={cycleArrowId}
            viewBox="0 0 8 8"
            markerWidth="6"
            markerHeight="6"
            refX="7"
            refY="4"
            orient="auto"
          >
            <path d="M1 1l5 3-5 3" fill="none" stroke="var(--study-cycle)" strokeWidth="1.5" />
          </marker>
        </defs>
        <path
          d="M142 30h44"
          stroke="var(--study-accent)"
          strokeWidth="1.5"
          markerEnd={`url(#${arrowId})`}
        />
        <path
          d="M58 30h44"
          stroke="var(--study-accent)"
          strokeWidth="1.5"
          markerEnd={`url(#${arrowId})`}
        />
        {hasCycle && (
          <path
            d="M206 51v12q0 13-13 13H51q-13 0-13-13V52"
            fill="none"
            stroke="var(--study-cycle)"
            strokeWidth="1.5"
            markerEnd={`url(#${cycleArrowId})`}
          />
        )}
        {[38, 122, 206].map((x, course) => (
          <g key={course}>
            <rect x={x - 17} y="16" width="34" height="34" rx="10" className={styles.nodeDepth} />
            <rect x={x - 17} y="12" width="34" height="34" rx="10" className={styles.node} />
            <text x={x} y="34" textAnchor="middle" className={styles.nodeLabel}>
              {course}
            </text>
          </g>
        ))}
      </svg>
      <figcaption className={styles.graphCaption} aria-live="polite" data-cycle={hasCycle}>
        {hasCycle
          ? 'Adding 2 → 0 creates a cycle. No order works.'
          : 'Take course 0, then 1, then 2.'}
      </figcaption>
    </figure>
  );
}
