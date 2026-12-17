'use client';

import DictationField from './DictationField';

import { useState } from 'react';
import type { Catalogue } from './catalogue';
import { localDate, type LearnerRecord, type RecordData, type SaveRecord } from './records';

const journalCategories = [
  'Reflection',
  'Decision',
  'Work experience',
  'Feedback',
  'Lesson learned',
  'Commitment',
  'Evidence',
];

export function Journal({
  records,
  data,
  save,
}: {
  records: LearnerRecord[];
  data: Catalogue;
  save: SaveRecord;
}) {
  const [filters, setFilters] = useState({ date: '', competency: '', phase: '', lessonId: '' });
  const [evidence, setEvidence] = useState(false);
  const [id, setId] = useState('');
  const [entry, setEntry] = useState<RecordData>({ date: localDate(), category: 'Reflection' });
  const set = (field: keyof RecordData, value: string) =>
    setEntry((previous) => ({ ...previous, [field]: value }));
  const visible = records.filter(
    ({ data: item }) =>
      (!evidence || item.evidence?.trim()) &&
      Object.entries(filters).every(([key, value]) => !value || item[key] === value)
  );

  return (
    <>
      <form
        className="ll-panel"
        onSubmit={async (event) => {
          event.preventDefault();
          if (await save('journal', id || crypto.randomUUID(), entry)) {
            setId('');
            setEntry({ date: localDate(), category: 'Reflection' });
          }
        }}
      >
        <div className="ll-panel-head">
          <h2 id="ll-journal-edit" tabIndex={-1} className="ll-panel-title">
            {id ? 'Edit journal entry' : 'New journal entry'}
          </h2>
          {id && (
            <button
              type="button"
              className="ll-btn ll-btn-secondary ll-btn-sm"
              onClick={() => {
                setId('');
                setEntry({ date: localDate(), category: 'Reflection' });
              }}
            >
              Cancel edit
            </button>
          )}
        </div>
        <DictationField
          label="Title"
          required
          maxLength={160}
          value={entry.title ?? ''}
          onValueChange={(value) => set('title', value)}
        />
        <div className="ll-grid">
          <label className="ll-field">
            Date
            <input
              className="ll-input"
              type="date"
              required
              value={entry.date ?? ''}
              onChange={(event) => set('date', event.target.value)}
            />
          </label>
          <label className="ll-field">
            Entry type
            <select
              className="ll-input"
              value={entry.category}
              onChange={(event) => set('category', event.target.value)}
            >
              {journalCategories.map((category) => (
                <option key={category}>{category}</option>
              ))}
            </select>
          </label>
          <label className="ll-field">
            Competency
            <select
              className="ll-input"
              value={entry.competency ?? ''}
              onChange={(event) => set('competency', event.target.value)}
            >
              <option value="">Any competency</option>
              {data.competencies.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                </option>
              ))}
            </select>
          </label>
          <label className="ll-field">
            Phase
            <select
              className="ll-input"
              value={entry.phase ?? ''}
              onChange={(event) =>
                setEntry((previous) => ({ ...previous, phase: event.target.value, lessonId: '' }))
              }
            >
              <option value="">No phase</option>
              {data.phases.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                </option>
              ))}
            </select>
          </label>
          <label className="ll-field">
            Lesson
            <select
              className="ll-input"
              value={entry.lessonId ?? ''}
              onChange={(event) => {
                const lesson = data.lessons.find((item) => item.id === event.target.value);
                setEntry((previous) => ({
                  ...previous,
                  lessonId: event.target.value,
                  phase: lesson?.phaseId ?? previous.phase,
                }));
              }}
            >
              <option value="">No lesson</option>
              {data.lessons
                .filter((item) => !entry.phase || item.phaseId === entry.phase)
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))}
            </select>
          </label>
        </div>
        <DictationField
          label="What happened and what did you learn?"
          required
          maxLength={8000}
          rows={4}
          value={entry.notes ?? ''}
          onValueChange={(value) => set('notes', value)}
        />
        <DictationField
          label="Evidence of the outcome"
          maxLength={5000}
          rows={3}
          value={entry.evidence ?? ''}
          onValueChange={(value) => set('evidence', value)}
          placeholder="Record what you observed or measured."
        />
        <DictationField
          label="What will you change?"
          maxLength={4000}
          rows={2}
          value={entry.commitment ?? ''}
          onValueChange={(value) => set('commitment', value)}
        />
        <button className="ll-btn mt-2">{id ? 'Save changes' : 'Save journal entry'}</button>
      </form>
      <section className="ll-panel">
        <div className="ll-panel-head">
          <div>
            <h2 className="ll-panel-title">Journal and evidence bank</h2>
            <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
              Showing {visible.length} of {records.length} entries
            </p>
          </div>
          <label className="ll-inline cursor-pointer text-sm">
            <input
              type="checkbox"
              className="h-4 w-4 accent-[var(--lab-accent,var(--color-primary))]"
              checked={evidence}
              onChange={(event) => setEvidence(event.target.checked)}
            />
            <span>Evidence entries only</span>
          </label>
        </div>
        <div className="ll-grid">
          <label className="ll-field">
            Filter by date
            <input
              className="ll-input"
              type="date"
              value={filters.date}
              onChange={(event) => setFilters({ ...filters, date: event.target.value })}
            />
          </label>
          {(
            [
              ['competency', 'Competency', data.competencies],
              ['phase', 'Phase', data.phases],
              ['lessonId', 'Lesson', data.lessons],
            ] as const
          ).map(([key, label, items]) => (
            <label key={key} className="ll-field">
              {label}
              <select
                className="ll-input"
                value={filters[key]}
                onChange={(event) => setFilters({ ...filters, [key]: event.target.value })}
              >
                <option value="">All</option>
                {items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        {visible.length === 0 && (
          <p className="mt-2 text-sm text-muted-foreground">No matching entries.</p>
        )}
        <ul className="ll-list">
          {visible.map((item) => (
            <li key={item.id} className="items-start">
              <div className="flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="text-sm font-semibold text-foreground">
                    {item.data.title}
                  </strong>
                  <span className="ll-badge">{item.data.category}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {item.data.date}
                  </span>
                </div>
                <p className="text-sm text-foreground">{item.data.notes}</p>
                {item.data.evidence && (
                  <p className="text-xs text-muted-foreground">
                    <strong className="text-foreground">Evidence:</strong> {item.data.evidence}
                  </p>
                )}
              </div>
              <button
                type="button"
                className="ll-btn ll-btn-secondary ll-btn-sm"
                onClick={() => {
                  setId(item.id);
                  setEntry(item.data);
                  document.getElementById('ll-journal-edit')?.focus();
                }}
              >
                Edit
              </button>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function ReadingEntry({
  book,
  record,
  save,
}: {
  book: Catalogue['books'][number];
  record?: LearnerRecord;
  save: SaveRecord;
}) {
  const [progress, setProgress] = useState(record?.data ?? {});
  const pct = Math.min(Math.max(progress.percent ?? 0, 0), 100);
  return (
    <details className="ll-panel ll-guide">
      <summary className="flex flex-wrap items-center justify-between gap-2">
        <span>
          <strong>{book.title}</strong>{' '}
          <span className="font-normal text-muted-foreground">· {book.author}</span>
        </span>
        <span className={`ll-badge tabular-nums ${pct === 100 ? 'll-badge-success' : ''}`}>
          {pct}% read
        </span>
      </summary>
      <form
        className="mt-3"
        onSubmit={(event) => {
          event.preventDefault();
          void save('reading', book.id, progress);
        }}
      >
        <label className="ll-field">
          Reading progress (%)
          <input
            className="ll-input"
            type="number"
            min={0}
            max={100}
            value={progress.percent ?? 0}
            onChange={(event) => setProgress({ ...progress, percent: Number(event.target.value) })}
          />
        </label>
        <DictationField
          label="Notes"
          rows={3}
          maxLength={8000}
          value={progress.notes ?? ''}
          onValueChange={(value) => setProgress({ ...progress, notes: value })}
        />
        <DictationField
          label="Key takeaway"
          rows={2}
          maxLength={4000}
          value={progress.takeaway ?? ''}
          onValueChange={(value) => setProgress({ ...progress, takeaway: value })}
        />
        {book.exercise && (
          <DictationField
            label={book.exercise}
            rows={2}
            maxLength={4000}
            value={progress.exercise ?? ''}
            onValueChange={(value) => setProgress({ ...progress, exercise: value })}
          />
        )}
        <button className="ll-btn mt-2">Save reading progress</button>
      </form>
    </details>
  );
}

export function Reading({
  data,
  records,
  save,
}: {
  data: Catalogue;
  records: LearnerRecord[];
  save: SaveRecord;
}) {
  return (
    <section className="ll-stack">
      <div className="ll-panel">
        <div className="ll-panel-head mb-0">
          <div>
            <h2 className="ll-panel-title">Reading room</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {data.books.length} curated books with exercises and personal notes
            </p>
          </div>
        </div>
      </div>
      {data.books.map((book) => (
        <ReadingEntry
          key={book.id}
          book={book}
          record={records.find((entry) => entry.id === book.id)}
          save={save}
        />
      ))}
    </section>
  );
}

export function Assessments({
  data,
  records,
  save,
}: {
  data: Catalogue;
  records: LearnerRecord[];
  save: SaveRecord;
}) {
  const history = records.filter((item) => item.kind === 'assessment');
  const latest = history[0];
  const completed = data.lessons.filter((lesson) =>
    records.some((item) => item.kind === 'lesson' && item.id === lesson.id && item.data.complete)
  );
  const [template, setTemplate] = useState(
    (history.length > 0 ? data.assessments.find((item) => item.id === 'weekly')?.id : undefined) ??
      data.assessments[0]?.id ??
      ''
  );
  const [ratings, setRatings] = useState<Record<string, number>>({});
  const [ratingError, setRatingError] = useState('');
  const [evidence, setEvidence] = useState('');
  const [commitment, setCommitment] = useState('');
  const lessonRecords = records.filter((item) => item.kind === 'lesson');
  const scenarios = records.filter((item) => item.kind === 'scenario');
  const studyDays = new Set(
    records
      .filter((item) => item.kind === 'lesson' || item.kind === 'scenario')
      .flatMap(
        (item) => item.data.studyDates ?? [new Date(item.updatedAt).toLocaleDateString('sv-SE')]
      )
  ).size;

  return (
    <>
      <section className="ll-panel space-y-5">
        <div>
          <h2 className="ll-panel-title">Progress and assessments</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Track your 90-day curriculum milestones and competency self-ratings
          </p>
        </div>

        <div className="ll-grid">
          <div className="ll-card-sub">
            <span className="text-xs font-medium text-muted-foreground">Days complete</span>
            <strong className="text-2xl font-semibold text-foreground tabular-nums">
              {completed.length}/90
            </strong>
          </div>
          <div className="ll-card-sub">
            <span className="text-xs font-medium text-muted-foreground">Scenarios attempted</span>
            <strong className="text-2xl font-semibold text-foreground tabular-nums">
              {new Set(scenarios.map((item) => item.data.scenarioId)).size}
            </strong>
          </div>
          <div className="ll-card-sub">
            <span className="text-xs font-medium text-muted-foreground">Days practised</span>
            <strong className="text-2xl font-semibold text-foreground tabular-nums">
              {studyDays}
            </strong>
          </div>
          <div className="ll-card-sub">
            <span className="text-xs font-medium text-muted-foreground">Challenges completed</span>
            <strong className="text-2xl font-semibold text-foreground tabular-nums">
              {lessonRecords.filter((item) => item.data.challenge).length}
            </strong>
          </div>
        </div>

        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-foreground">Phase breakdown</h3>
          {data.phases.map((phase) => {
            const count = completed.filter((lesson) => lesson.phaseId === phase.id).length;
            const total = phase.end - phase.start + 1;
            const pct = total ? Math.round((count / total) * 100) : 0;
            return (
              <div key={phase.id} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-foreground">{phase.title}</span>
                  <span className="text-muted-foreground tabular-nums">
                    {count}/{total} complete
                  </span>
                </div>
                <div
                  className="ll-bar-track"
                  role="progressbar"
                  aria-valuenow={count}
                  aria-valuemin={0}
                  aria-valuemax={total}
                  aria-label={`${phase.title} completion`}
                >
                  <div className="ll-bar-fill" style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>

        <div className="space-y-3 border-t border-border pt-4">
          <div>
            <h3 className="text-sm font-semibold text-foreground">
              Latest competency self-assessment
            </h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              These are your ratings. Lesson completion and AI coaching track practice separately.
            </p>
          </div>
          {latest ? (
            <div className="ll-grid">
              {data.competencies.map((item) => {
                const score = latest.data.rating?.[item.id] ?? 0;
                return (
                  <div key={item.id} className="ll-card-sub">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-foreground">{item.title}</span>
                      <span className="font-semibold text-foreground tabular-nums">
                        {score ? `${score}/5` : 'Unrated'}
                      </span>
                    </div>
                    <div
                      className="ll-bar-track"
                      role="progressbar"
                      aria-valuenow={score}
                      aria-valuemin={0}
                      aria-valuemax={5}
                      aria-label={item.title}
                    >
                      <div className="ll-bar-fill" style={{ width: `${(score / 5) * 100}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Complete a baseline assessment below to see your ratings.
            </p>
          )}
          {latest?.data.commitment && (
            <div className="ll-callout">
              <p className="text-xs font-semibold text-muted-foreground">
                Current improvement commitment
              </p>
              <p className="mt-1 text-sm text-foreground">{latest.data.commitment}</p>
            </div>
          )}
        </div>
      </section>

      {data.assessments.length > 0 && (
        <form
          className="ll-panel space-y-4"
          onSubmit={async (event) => {
            event.preventDefault();
            const missing = data.competencies.some((item) => !ratings[item.id]);
            if (missing) {
              setRatingError('Rate all six competencies before saving.');
              return;
            }
            setRatingError('');
            if (
              await save('assessment', crypto.randomUUID(), {
                assessmentId: template,
                rating: ratings,
                date: localDate(),
                evidence,
                commitment,
              })
            ) {
              setRatings({});
              setEvidence('');
              setCommitment('');
            }
          }}
        >
          <div>
            <h2 className="ll-panel-title">Review your progress</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {data.assessments.find((item) => item.id === template)?.prompt}
            </p>
          </div>
          <label className="ll-field">
            Assessment
            <select
              className="ll-input"
              value={template}
              onChange={(event) => setTemplate(event.target.value)}
            >
              {data.assessments.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                </option>
              ))}
            </select>
          </label>
          <div className="ll-grid">
            {data.competencies.map((item) => (
              <div key={item.id} className="ll-card-sub">
                <span className="text-sm font-medium text-foreground">{item.title}</span>
                <div className="ll-rating-group" role="group" aria-label={item.title}>
                  {['Rarely', 'Occasionally', 'Sometimes', 'Usually', 'Consistently'].map(
                    (label, index) => {
                      const score = index + 1;
                      return (
                        <button
                          key={label}
                          type="button"
                          className="ll-rating-btn"
                          title={label}
                          aria-pressed={ratings[item.id] === score}
                          onClick={() => {
                            setRatingError('');
                            setRatings({ ...ratings, [item.id]: score });
                          }}
                        >
                          <span className="tabular-nums">{score}</span>
                        </button>
                      );
                    }
                  )}
                </div>
                <span className="text-[11px] text-muted-foreground">
                  {ratings[item.id]
                    ? ['Rarely', 'Occasionally', 'Sometimes', 'Usually', 'Consistently'][
                        ratings[item.id] - 1
                      ]
                    : '1 Rarely · 5 Consistently'}
                </span>
              </div>
            ))}
          </div>
          {ratingError && (
            <p className="text-sm font-medium text-red-500" role="alert">
              {ratingError}
            </p>
          )}
          <DictationField
            label="Evidence from this period"
            rows={3}
            maxLength={5000}
            value={evidence}
            onValueChange={(value) => setEvidence(value)}
          />
          <DictationField
            label="One behavior to improve"
            rows={2}
            maxLength={4000}
            value={commitment}
            onValueChange={(value) => setCommitment(value)}
          />
          <button className="ll-btn">Save self-assessment</button>
        </form>
      )}
      <section className="ll-panel">
        <div className="ll-panel-head">
          <h2 className="ll-panel-title">Assessment history</h2>
        </div>
        {history.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Your baseline and weekly reviews will appear here.
          </p>
        )}
        {history.map((item) => (
          <details key={item.id} className="ll-guide">
            <summary>
              {item.data.date} ·{' '}
              {data.assessments.find((assessment) => assessment.id === item.data.assessmentId)
                ?.title ?? 'Self-assessment'}
            </summary>
            <ul className="ll-prose-list text-sm text-foreground">
              {data.competencies.map((competency) => (
                <li key={competency.id}>
                  {competency.title} · {item.data.rating?.[competency.id] ?? 'Unrated'}/5
                </li>
              ))}
            </ul>
            {item.data.evidence && (
              <p className="mt-2 text-sm text-muted-foreground">{item.data.evidence}</p>
            )}
            {item.data.commitment && (
              <p className="mt-1 text-sm text-foreground">{item.data.commitment}</p>
            )}
          </details>
        ))}
      </section>
    </>
  );
}
