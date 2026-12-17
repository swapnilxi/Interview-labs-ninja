'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import { askLabCopilot } from '@/lib/services/labSectionsService';
import type { DSATopic } from '../labs/dsa-lab/types';
import CodeEditor from '../labs/guided/CodeEditor';
import { parseLesson } from '../labs/guided/parse';
import { reportOf, runTests, verifyExercise, type RunResult } from '../labs/guided/runner';
import { aiLesson } from '../labs/guided/service';
import type { Exercise } from '../labs/guided/types';
import { containerTrace, parseValues } from './visualizers';
import { recordIndependentRun, type JourneyData } from './model';
import styles from './journey.module.css';

type Mode = 'guided' | 'independent' | 'interview';

const CONTAINER: Exercise = {
  prompt:
    'Given an array of nonnegative heights, return the maximum area held between two lines. The area is the distance between their indices times the shorter height.',
  functionName: 'max_area',
  starterCode: 'def max_area(height):\n    pass\n',
  tests: [
    { args: [[1, 8, 6, 2, 5, 4, 8, 3, 7]], expected: 49, label: 'Mixed heights' },
    { args: [[1, 1]], expected: 1, label: 'Two equal lines' },
    { args: [[0, 0, 0]], expected: 0, label: 'All zero' },
    { args: [[4, 3, 2, 1, 4]], expected: 16, label: 'Endpoints are optimal' },
  ],
  compare: 'exact',
  solution: '',
  verified: true,
  gradable: true,
  droppedTests: 0,
};

const COURSES: Exercise = {
  prompt:
    'Return whether all numbered courses can be completed. Each pair [course, prerequisite] means the prerequisite must be taken first. Course numbers range from 0 to num_courses - 1.',
  functionName: 'can_finish',
  starterCode: 'def can_finish(num_courses, prerequisites):\n    pass\n',
  tests: [
    {
      args: [
        3,
        [
          [1, 0],
          [2, 1],
        ],
      ],
      expected: true,
      label: 'Dependency chain',
    },
    {
      args: [
        2,
        [
          [1, 0],
          [0, 1],
        ],
      ],
      expected: false,
      label: 'Circular dependency',
    },
    { args: [4, []], expected: true, label: 'No prerequisites' },
    { args: [4, [[3, 3]]], expected: false, label: 'Disconnected self-dependency' },
  ],
  compare: 'exact',
  solution: '',
  verified: true,
  gradable: true,
  droppedTests: 0,
};

function builtIn(topicId: string): Exercise | null {
  if (topicId === 'tp-container-most-water') return CONTAINER;
  if (topicId === 'gr-course-schedule') return COURSES;
  return null;
}

interface PracticeDraft {
  code: string;
  reasoning: string;
  exercise: Exercise | null;
  deadline: number | null;
  minutes: number;
  usedHint?: boolean;
}

export default function ProblemPractice({
  topic,
  mode,
  assessment = false,
  update,
  onEvidence,
}: {
  topic: DSATopic;
  mode: Mode;
  assessment?: boolean;
  update: (transform: (data: JourneyData) => JourneyData) => void;
  onEvidence?: (evidence: string) => void;
}) {
  const { user } = useAuth();
  const initial = builtIn(topic.id);
  const key = user
    ? `labninja.practice.v1:${JSON.stringify([user.id, topic.id, assessment ? 'assessment' : mode])}`
    : null;
  const [draft, setDraft] = useState<PracticeDraft>(() => ({
    code: initial?.starterCode ?? '',
    reasoning: '',
    exercise: initial,
    deadline: null,
    minutes: 30,
  }));
  const [loadedKey, setLoadedKey] = useState<string | null | undefined>();
  const hydrated = loadedKey === key;
  const [custom, setCustom] = useState('');
  const [busy, setBusy] = useState<'run' | 'generate' | 'feedback' | 'hint' | null>(null);
  const [failure, setFailure] = useState('');
  const [result, setResult] = useState<RunResult | null>(null);
  const [feedback, setFeedback] = useState('');
  const [hints, setHints] = useState<string[]>([]);
  const [patternRevealed, setPatternRevealed] = useState(false);
  const [now, setNow] = useState(Date.now);
  const active = useRef(false);
  const inFlight = useRef(false);
  const interview = mode === 'interview';
  const started = draft.deadline !== null;
  const remaining =
    draft.deadline === null ? 0 : Math.max(0, Math.ceil((draft.deadline - now) / 1000));
  const ended = interview && started && remaining === 0;
  const locked = interview && (!started || ended);

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  useEffect(() => {
    if (key) {
      try {
        const stored: PracticeDraft | null = JSON.parse(localStorage.getItem(key) ?? 'null');
        if (stored && typeof stored.code === 'string') setDraft(stored);
      } catch {
        /* Keep the initial draft. */
      }
    }
    setLoadedKey(key);
  }, [key]);

  useEffect(() => {
    if (!key || !hydrated) return;
    try {
      localStorage.setItem(key, JSON.stringify(draft));
    } catch {
      /* Keep the current draft. */
    }
  }, [key, draft, hydrated]);

  useEffect(() => {
    if (!interview || !started || ended) return;
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [interview, started, ended]);

  const generate = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy('generate');
    setFailure('');
    try {
      const response = await aiLesson({
        lab: 'dsa',
        topic_id: topic.id,
        topic_name: topic.name.slice(0, 300),
        topic_brief: topic.brief.slice(0, 2000),
        category: topic.category.slice(0, 200),
        difficulty: topic.difficulty.slice(0, 40),
        question: {
          title: topic.name.slice(0, 400),
          kind: 'coding',
          wants_exercise: true,
          objective:
            'Implement the named problem. Write a self-contained exercise prompt with the task and examples. Keep the algorithm, solution, and complexity out of the learner-facing prompt and starter code.',
        },
      });
      const exercise = parseLesson(response.text).exercise;
      if (!exercise) throw new Error('The AI did not return a coding exercise. Try again.');
      const verified = await verifyExercise(exercise);
      if (!verified.gradable)
        throw new Error('The generated exercise did not have enough valid tests. Try again.');
      if (active.current)
        setDraft((previous) => ({
          ...previous,
          exercise: { ...verified, solution: '' },
          code: verified.starterCode,
        }));
    } catch (error) {
      if (active.current)
        setFailure(error instanceof Error ? error.message : 'Could not prepare practice.');
    } finally {
      inFlight.current = false;
      if (active.current) setBusy(null);
    }
  };

  const run = async () => {
    if (inFlight.current || locked || !draft.exercise) return;
    const exercise = draft.exercise;
    const values =
      exercise.functionName === 'max_area' && initial === CONTAINER && custom.trim()
        ? parseValues(custom, true)
        : null;
    if (initial === CONTAINER && custom.trim() && !values) {
      setFailure('Enter 2 to 24 nonnegative heights for the custom case.');
      return;
    }
    inFlight.current = true;
    setBusy('run');
    setFailure('');
    try {
      const tests = values
        ? [
            ...exercise.tests,
            {
              args: [values],
              expected: Number(containerTrace(values).at(-1)?.values['Best area']),
              label: 'Custom case',
            },
          ]
        : exercise.tests;
      const report = await runTests(draft.code, { ...exercise, tests });
      if (!active.current) return;
      setResult(report);
      onEvidence?.(`Submitted Python:\n${draft.code.slice(0, 2500)}\n${reportOf(report)}`);
      const passed = !report.error && report.total > 0 && report.passed === report.total;
      const graded = !report.crashed && !report.timedOut;
      if (graded && mode !== 'guided' && !draft.usedHint) {
        const at = Date.now();
        update((data) => recordIndependentRun(data, topic.id, passed, at));
      }
      if (!passed && graded) {
        update((data) => {
          const id = `coding:${topic.id}:${mode}`;
          const previous = data.notes.find((note) => note.id === id);
          const note = {
            id,
            topicId: topic.id,
            text: reportOf(report),
            at: Date.now(),
            count: (previous?.count ?? 0) + 1,
            resolved: false,
            kind: 'code' as const,
          };
          return { ...data, notes: [note, ...data.notes.filter((entry) => entry.id !== id)] };
        });
      }
    } catch (error) {
      if (active.current)
        setFailure(
          error instanceof Error ? error.message : 'The runner could not finish this attempt.'
        );
    } finally {
      inFlight.current = false;
      if (active.current) setBusy(null);
    }
  };

  const requestHint = async () => {
    if (inFlight.current || !draft.exercise || hints.length >= 3) return;
    inFlight.current = true;
    setBusy('hint');
    setFailure('');
    try {
      const hint = await askLabCopilot({
        lab: 'dsa',
        context: topic.name,
        mode: 'hint',
        hintLevel: hints.length + 1,
        history: hints.map((content) => ({ role: 'ai' as const, content })),
        mentorContext: `Independent practice. Give one hint without the full solution.\nCode so far:\n${draft.code.slice(0, 1800)}`,
      });
      if (active.current) {
        setHints((previous) => [...previous, hint]);
        setDraft((previous) => ({ ...previous, usedHint: true }));
      }
    } catch (error) {
      if (active.current)
        setFailure(error instanceof Error ? error.message : 'The hint could not load.');
    } finally {
      inFlight.current = false;
      if (active.current) setBusy(null);
    }
  };

  const requestFeedback = async () => {
    if (inFlight.current || (!draft.reasoning.trim() && !draft.code.trim())) return;
    inFlight.current = true;
    setBusy('feedback');
    setFailure('');
    try {
      const reply = await askLabCopilot({
        lab: 'dsa',
        context: topic.name,
        mode: 'chat',
        question:
          'Review this finished mock interview. Evaluate clarification, approach, implementation, and complexity with evidence. Give one follow-up question and one improvement. Do not supply the full solution.',
        mentorContext: `Reasoning: ${draft.reasoning.slice(0, 1000)}\nCode: ${draft.code.slice(0, 1800)}\n${result ? reportOf(result).slice(0, 500) : 'No test result.'}`,
      });
      if (active.current) setFeedback(reply);
    } catch (error) {
      if (active.current)
        setFailure(error instanceof Error ? error.message : 'Feedback could not load.');
    } finally {
      inFlight.current = false;
      if (active.current) setBusy(null);
    }
  };

  return (
    <section
      className={styles.visualizer}
      aria-label={
        assessment ? 'Pattern assessment' : interview ? 'Mock interview' : 'Python practice'
      }
    >
      <div className={styles.sectionHead}>
        <h3>
          {assessment
            ? 'Pattern assessment'
            : interview
              ? 'Mock interview'
              : mode === 'independent'
                ? 'Independent practice'
                : 'Python workspace'}
        </h3>
        {interview &&
          (started ? (
            <strong>
              {ended
                ? 'Interview ended'
                : `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')} remaining`}
            </strong>
          ) : (
            <select
              value={draft.minutes}
              aria-label="Interview duration"
              onChange={(event) =>
                setDraft((previous) => ({ ...previous, minutes: Number(event.target.value) }))
              }
            >
              {[15, 30, 45, 60].map((minutes) => (
                <option value={minutes} key={minutes}>
                  {minutes} min
                </option>
              ))}
            </select>
          ))}
      </div>
      {draft.exercise ? (
        <p>{draft.exercise.prompt}</p>
      ) : (
        <p>
          Prepare a Python exercise for this problem. The grader checks the generated tests before
          you start coding.
        </p>
      )}
      {interview && !started && draft.exercise && (
        <button
          type="button"
          className={styles.primary}
          onClick={() => {
            const at = Date.now();
            setNow(at);
            setDraft((previous) => ({ ...previous, deadline: at + previous.minutes * 60000 }));
          }}
        >
          Start timer
        </button>
      )}
      {!draft.exercise ? (
        <button
          type="button"
          className={styles.button}
          disabled={!!busy || !hydrated}
          onClick={generate}
        >
          {busy === 'generate' ? 'Preparing exercise…' : 'Prepare exercise'}
        </button>
      ) : (
        <>
          {assessment && (
            <label className={styles.interviewNotes}>
              Which pattern fits this problem, and why?
              <textarea
                value={draft.reasoning}
                onChange={(event) =>
                  setDraft((previous) => ({ ...previous, reasoning: event.target.value }))
                }
                rows={3}
              />
            </label>
          )}
          {interview && started && (
            <label className={styles.interviewNotes}>
              Clarification, approach, and complexity
              <textarea
                value={draft.reasoning}
                readOnly={ended}
                onChange={(event) =>
                  setDraft((previous) => ({ ...previous, reasoning: event.target.value }))
                }
                rows={3}
                maxLength={2000}
              />
            </label>
          )}
          <div className={styles.codeWorkspace}>
            <CodeEditor
              label="Python solution"
              value={draft.code}
              readOnly={!hydrated || locked || busy === 'run'}
              onChange={(code) => setDraft((previous) => ({ ...previous, code }))}
              onRun={run}
            />
          </div>
          {initial === CONTAINER && (
            <label>
              Custom case (optional){' '}
              <input
                value={custom}
                onChange={(event) => setCustom(event.target.value)}
                placeholder="1, 8, 6, 2"
                disabled={locked}
              />
            </label>
          )}
          <div className={styles.patternActions}>
            <button
              type="button"
              className={styles.primary}
              disabled={locked || !!busy || !hydrated || !draft.code.trim()}
              onClick={run}
            >
              {busy === 'run' ? 'Running tests…' : 'Run tests'}
            </button>
            {mode === 'independent' && !assessment && hints.length < 3 && (
              <button
                type="button"
                className={styles.button}
                disabled={!!busy || !hydrated}
                onClick={requestHint}
              >
                {busy === 'hint'
                  ? 'Preparing hint…'
                  : hints.length
                    ? 'Next hint'
                    : 'Request a hint'}
              </button>
            )}
            {interview && started && !ended && (
              <button
                type="button"
                className={styles.button}
                onClick={() => {
                  const at = Date.now();
                  setNow(at);
                  setDraft((previous) => ({ ...previous, deadline: at }));
                }}
              >
                Finish interview
              </button>
            )}
            {interview && ended && (
              <>
                <button
                  type="button"
                  className={styles.button}
                  disabled={!!busy}
                  onClick={requestFeedback}
                >
                  {busy === 'feedback' ? 'Reviewing…' : 'Get interview feedback'}
                </button>
                <button
                  type="button"
                  className={styles.button}
                  onClick={() => setDraft((previous) => ({ ...previous, deadline: null }))}
                >
                  Reset timer
                </button>
              </>
            )}
          </div>
        </>
      )}
      {hints.length > 0 && (
        <ol className={styles.practiceResult} aria-label="Requested hints">
          {hints.map((hint, index) => (
            <li key={index}>{hint}</li>
          ))}
        </ol>
      )}
      {draft.usedHint && mode === 'independent' && (
        <p className={styles.meta}>This practice draft includes a hint.</p>
      )}
      {assessment &&
        result &&
        !result.error &&
        result.total > 0 &&
        result.passed === result.total &&
        draft.reasoning.trim() &&
        (patternRevealed ? (
          <p className={styles.practiceResult}>
            Catalogue pattern: {topic.category}. Check whether your explanation connects the problem
            constraints to that technique.
          </p>
        ) : (
          <button className={styles.button} type="button" onClick={() => setPatternRevealed(true)}>
            Compare pattern reasoning
          </button>
        ))}
      {failure && <p role="alert">{failure}</p>}
      {result && (
        <pre className={styles.practiceResult} role="status">
          {reportOf(result)}
          {result.stdout ? `\n\nOutput\n${result.stdout}` : ''}
        </pre>
      )}
      {feedback && (
        <p className={styles.practiceResult} role="status">
          {feedback}
        </p>
      )}
      <Link href="/journey?tab=practice" className={styles.textLink}>
        Practice Arena
      </Link>
    </section>
  );
}
