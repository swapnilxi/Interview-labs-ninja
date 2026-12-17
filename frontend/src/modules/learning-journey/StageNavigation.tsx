'use client';

import Icon from '@/components/ui/AppIcon';
import { useEffect, useRef, type ReactNode } from 'react';
import { STAGES, type StageId } from './model';
import styles from './journey.module.css';

export function StageNavigation({
  stage,
  overview,
  scrollOnResume = false,
  onStage,
  onOverview,
  focus,
  onFocus,
  children,
  controls,
}: {
  stage: StageId;
  overview: boolean;
  scrollOnResume?: boolean;
  onStage: (id: StageId) => void;
  onOverview: () => void;
  focus: boolean;
  onFocus: () => void;
  children: ReactNode;
  controls?: ReactNode;
}) {
  const index = STAGES.findIndex(({ id }) => id === stage);
  const next = STAGES[index + 1];
  const previous = STAGES[index - 1];
  const heading = useRef<HTMLHeadingElement>(null);
  const lesson = useRef<HTMLElement>(null);
  const moveFocus = useRef(scrollOnResume);

  useEffect(() => {
    if (!moveFocus.current) return;
    const frame = requestAnimationFrame(() => {
      moveFocus.current = false;
      heading.current?.focus({ preventScroll: true });
      lesson.current?.scrollIntoView({ block: 'start' });
    });
    return () => cancelAnimationFrame(frame);
  }, [stage, overview]);

  const go = (id: StageId) => {
    moveFocus.current = stage !== id || overview;
    onStage(id);
  };

  return (
    <section ref={lesson} className={styles.lesson} aria-labelledby="stage-heading">
      <div className={styles.lessonNav}>
        <div className={styles.sectionHead}>
          <h2>Learning stages</h2>
          <div className={styles.patternActions}>
            <button
              type="button"
              aria-pressed={overview}
              className={styles.button}
              onClick={onOverview}
            >
              Overview
            </button>
            <button type="button" aria-pressed={focus} className={styles.button} onClick={onFocus}>
              <Icon name="ViewfinderCircleIcon" size={16} /> Focus
            </button>
          </div>
        </div>
        <ol className={styles.stepper} aria-label="Lesson stages">
          {STAGES.map(({ id, title }, n) => (
            <li key={id}>
              <button
                type="button"
                aria-current={!overview && stage === id ? 'step' : undefined}
                onClick={() => go(id)}
              >
                <span>{n + 1}</span>
                {title}
              </button>
            </li>
          ))}
        </ol>
      </div>
      <h2 ref={heading} id="stage-heading" tabIndex={-1} className={styles.stageTitle}>
        {overview ? 'Problem overview' : STAGES[index].title}
      </h2>
      <div className={styles.stageContent}>{children}</div>
      {!overview && (
        <div className={styles.stageFooter}>
          {previous && (
            <button type="button" className={styles.button} onClick={() => go(previous.id)}>
              <Icon name="ArrowLeftIcon" size={16} /> Previous stage
            </button>
          )}
          {controls}
          {next ? (
            <button type="button" className={styles.primary} onClick={() => go(next.id)}>
              Continue <Icon name="ArrowRightIcon" size={16} />
            </button>
          ) : (
            <button type="button" className={styles.button} onClick={onOverview}>
              Review all sections
            </button>
          )}
        </div>
      )}
    </section>
  );
}
