'use client';

import { useEffect, useState } from 'react';
import Icon from '@/components/ui/AppIcon';
import { parseValues, VISUALIZERS, type VisualizerId } from './visualizers';
import styles from './journey.module.css';
import StructureDiagram from './StructureDiagram';

const CONTAINER_LINES = [
  'left, right = 0, len(height) - 1',
  'best = 0',
  'while left < right:',
  '    best = max(best, (right-left) * min(height[left], height[right]))',
  '    if height[left] <= height[right]:',
  '        left += 1',
  '    else:',
  '        right -= 1',
  'return best',
];

export default function AlgorithmVisualizer({
  initial,
  fixed = false,
}: {
  initial: VisualizerId;
  fixed?: boolean;
}) {
  const [id, setId] = useState(initial);
  const [values, setValues] = useState<number[]>(() => [...VISUALIZERS[initial].example]);
  const [draft, setDraft] = useState(values.join(', '));
  const [error, setError] = useState('');
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(800);
  const trace = VISUALIZERS[id].trace(values);
  const frame = trace[step] ?? trace[0];
  const max = Math.max(...values.map(Math.abs), 1);
  const water =
    id === 'container' && frame.active.length === 2 ? Number(frame.values['Limiting height']) : 0;
  const left = frame.active[0];
  const right = frame.active[1];

  useEffect(() => {
    if (!playing) return;
    if (step >= trace.length - 1) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => setStep((current) => current + 1), speed);
    return () => window.clearTimeout(timer);
  }, [playing, speed, step, trace.length]);

  const reset = () => {
    setStep(0);
    setPlaying(false);
  };

  return (
    <section className={styles.visualizer} aria-label="Interactive algorithm trace">
      <div className={styles.sectionHead}>
        <h3>{VISUALIZERS[id].title}</h3>
        {!fixed && (
          <select
            aria-label="Visualization example"
            value={id}
            onChange={(event) => {
              const next = event.target.value as VisualizerId;
              setId(next);
              setValues([...VISUALIZERS[next].example]);
              setDraft(VISUALIZERS[next].example.join(', '));
              setError('');
              reset();
            }}
          >
            {Object.entries(VISUALIZERS).map(([key, item]) => (
              <option key={key} value={key}>
                {item.title}
              </option>
            ))}
          </select>
        )}
      </div>
      {id === 'tree' || id === 'queue' ? (
        <StructureDiagram type={id} values={values} active={frame.active} />
      ) : id === 'dp' || id === 'list' ? (
        <ol
          className={styles.traceCells}
          aria-label={id === 'dp' ? 'Input values for the DP table' : 'Linked list nodes'}
        >
          {values.map((value, index) => (
            <li key={index} data-active={frame.active.includes(index)}>
              <span>{value}</span>
              {id === 'list' && index < values.length - 1 && (
                <Icon name="ArrowRightIcon" size={14} />
              )}
            </li>
          ))}
        </ol>
      ) : (
        <div className={styles.barChart} aria-hidden="true">
          {water > 0 && (
            <div
              className={styles.water}
              style={{
                left: `${((left + 0.5) / values.length) * 100}%`,
                width: `${((right - left) / values.length) * 100}%`,
                height: `${(water / max) * 100}%`,
              }}
            />
          )}
          {values.map((value, index) => (
            <div className={styles.barSlot} key={index}>
              <div
                className={styles.bar}
                data-active={frame.active.includes(index)}
                style={{ height: `${Math.max((Math.abs(value) / max) * 100, 5)}%` }}
              >
                {values.length <= 12 && <span>{value}</span>}
              </div>
              {id === 'container' && frame.active.length === 2 && frame.active.includes(index) && (
                <small>{index === left ? 'L' : 'R'}</small>
              )}
            </div>
          ))}
        </div>
      )}
      <dl className={styles.variables}>
        {Object.entries(frame.values).map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {id === 'dp' && typeof frame.values.Table === 'string' && (
        <ol className={styles.traceCells} aria-label="Computed DP table">
          {frame.values.Table.split(', ').map((value, index) => (
            <li key={index} data-active={index === Number(frame.values.Index) + 1}>
              <span>{value}</span>
            </li>
          ))}
        </ol>
      )}
      <p className={styles.traceExplanation} aria-live={playing ? 'off' : 'polite'}>
        {frame.explanation}
      </p>
      <div className={styles.patternActions}>
        <button
          type="button"
          className={styles.button}
          disabled={!step}
          onClick={() => {
            setPlaying(false);
            setStep(step - 1);
          }}
          aria-label="Previous step"
        >
          <Icon name="ChevronLeftIcon" size={16} />
        </button>
        <button
          type="button"
          className={styles.button}
          onClick={() => {
            if (!playing && step === trace.length - 1) setStep(0);
            setPlaying(!playing);
          }}
        >
          {playing ? 'Pause' : 'Play'}
        </button>
        <button
          type="button"
          className={styles.button}
          disabled={step === trace.length - 1}
          onClick={() => {
            setPlaying(false);
            setStep(step + 1);
          }}
          aria-label="Next step"
        >
          <Icon name="ChevronRightIcon" size={16} />
        </button>
        <button type="button" className={styles.button} onClick={reset}>
          Reset
        </button>
        <select
          value={speed}
          aria-label="Playback speed"
          onChange={(event) => setSpeed(Number(event.target.value))}
        >
          <option value={1400}>Slow</option>
          <option value={800}>Normal</option>
          <option value={400}>Fast</option>
        </select>
        <span className={styles.meta}>
          Step {step + 1} of {trace.length}
        </span>
      </div>
      <form
        className={styles.patternActions}
        onSubmit={(event) => {
          event.preventDefault();
          const input = parseValues(draft, id === 'container');
          if (!input) {
            setError(
              `Enter 2 to 24 ${id === 'container' ? 'nonnegative ' : ''}integers with magnitude at most 1,000.`
            );
            return;
          }
          setValues(input);
          setError('');
          reset();
        }}
      >
        <label>
          Custom input{' '}
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={160}
            aria-describedby={error ? 'trace-input-error' : undefined}
          />
        </label>
        <button className={styles.button}>Apply</button>
      </form>
      {error && (
        <p role="alert" id="trace-input-error">
          {error}
        </p>
      )}
      {id === 'container' && (
        <details>
          <summary>Code for this trace</summary>
          <pre className={styles.traceCode}>
            {CONTAINER_LINES.map((line, index) => (
              <code key={line} data-current={frame.line === index + 1}>
                {line}
              </code>
            ))}
          </pre>
        </details>
      )}
    </section>
  );
}
