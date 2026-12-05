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
        <h2 id="ll-journal-edit" tabIndex={-1}>
          {id ? 'Edit journal entry' : 'New journal entry'}
        </h2>
        <DictationField
          label="Title"
          required
          maxLength={160}
          value={entry.title ?? ''}
          onValueChange={(value) => set('title', value)}
        />
        <div className="ll-grid">
          <label>
            Date
            <input
              type="date"
              required
              value={entry.date ?? ''}
              onChange={(event) => set('date', event.target.value)}
            />
          </label>
          <label>
            Entry type
            <select
              value={entry.category}
              onChange={(event) => set('category', event.target.value)}
            >
              {journalCategories.map((category) => (
                <option key={category}>{category}</option>
              ))}
            </select>
          </label>
          <label>
            Competency
            <select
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
          <label>
            Phase
            <select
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
          <label>
            Lesson
            <select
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
        <button>{id ? 'Save changes' : 'Save journal entry'}</button>
      </form>
      <section className="ll-panel">
        <h2>Journal and evidence bank</h2>
        <label className="ll-inline">
          <input
            type="checkbox"
            checked={evidence}
            onChange={(event) => setEvidence(event.target.checked)}
          />{' '}
          Evidence entries only
        </label>
        <div className="ll-grid">
          <label>
            Filter by date
            <input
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
            <label key={key}>
              {label}
              <select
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
        {visible.length === 0 && <p className="ll-muted">No matching entries.</p>}
        <ul className="ll-list">
          {visible.map((item) => (
            <li key={item.id}>
              <div>
                <strong>{item.data.title}</strong>
                <p className="ll-muted">
                  {item.data.date} · {item.data.category}
                </p>
                <p>{item.data.notes}</p>
                {item.data.evidence && (
                  <p>
                    <strong>Evidence</strong> {item.data.evidence}
                  </p>
                )}
              </div>
              <button
                className="ll-secondary"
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
  return (
    <details className="ll-panel ll-guide">
      <summary>
        <strong>{book.title}</strong> · {book.author} · {record?.data.percent ?? 0}% read
      </summary>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void save('reading', book.id, progress);
        }}
      >
        <label>
          Reading progress (%)
          <input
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
        <button>Save reading progress</button>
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
      <h2>Reading room</h2>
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
      <section className="ll-panel">
        <h2>Progress and assessments</h2>
        <div className="ll-grid">
          <p>
            <strong>{completed.length}/90</strong> days complete
          </p>
          <p>
            <strong>{new Set(scenarios.map((item) => item.data.scenarioId)).size}</strong> scenarios
            attempted
          </p>
          <p>
            <strong>{studyDays}</strong> days practised
          </p>
          <p>
            <strong>{lessonRecords.filter((item) => item.data.challenge).length}</strong> challenges
            completed
          </p>
        </div>
        <progress aria-label="Overall curriculum completion" max={90} value={completed.length} />
        {data.phases.map((phase) => {
          const count = completed.filter((lesson) => lesson.phaseId === phase.id).length;
          return (
            <label className="ll-progress" key={phase.id}>
              {phase.title} · {count}/{phase.end - phase.start + 1} complete
              <progress max={phase.end - phase.start + 1} value={count} />
            </label>
          );
        })}
        <h3>Latest competency self-assessment</h3>
        <p className="ll-muted">
          These are your ratings. Lesson completion and AI coaching track practice separately.
        </p>
        {latest ? (
          data.competencies.map((item) => (
            <label className="ll-progress" key={item.id}>
              {item.title} · {latest.data.rating?.[item.id] ?? 'Unrated'}/5
              <progress max={5} value={latest.data.rating?.[item.id] ?? 0} />
            </label>
          ))
        ) : (
          <p>Complete a baseline assessment to see your ratings.</p>
        )}
        {latest?.data.commitment && (
          <p>
            <strong>Current improvement commitment</strong> {latest.data.commitment}
          </p>
        )}
      </section>
      {data.assessments.length > 0 && (
        <form
          className="ll-panel"
          onSubmit={async (event) => {
            event.preventDefault();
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
          <h2>Review your progress</h2>
          <label>
            Assessment
            <select value={template} onChange={(event) => setTemplate(event.target.value)}>
              {data.assessments.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                </option>
              ))}
            </select>
          </label>
          <p>{data.assessments.find((item) => item.id === template)?.prompt}</p>
          <div className="ll-grid">
            {data.competencies.map((item) => (
              <label key={item.id}>
                {item.title}
                <select
                  required
                  value={ratings[item.id] ?? ''}
                  onChange={(event) =>
                    setRatings({ ...ratings, [item.id]: Number(event.target.value) })
                  }
                >
                  <option value="">Choose a rating</option>
                  {['Rarely', 'Occasionally', 'Sometimes', 'Usually', 'Consistently'].map(
                    (label, index) => (
                      <option key={label} value={index + 1}>
                        {index + 1} · {label}
                      </option>
                    )
                  )}
                </select>
              </label>
            ))}
          </div>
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
          <button>Save self-assessment</button>
        </form>
      )}
      <section className="ll-panel">
        <h2>Assessment history</h2>
        {history.length === 0 && (
          <p className="ll-muted">Your baseline and weekly reviews will appear here.</p>
        )}
        {history.map((item) => (
          <details key={item.id} className="ll-guide">
            <summary>
              {item.data.date} ·{' '}
              {data.assessments.find((assessment) => assessment.id === item.data.assessmentId)
                ?.title ?? 'Self-assessment'}
            </summary>
            <ul>
              {data.competencies.map((competency) => (
                <li key={competency.id}>
                  {competency.title} · {item.data.rating?.[competency.id] ?? 'Unrated'}/5
                </li>
              ))}
            </ul>
            {item.data.evidence && <p>{item.data.evidence}</p>}
            {item.data.commitment && <p>{item.data.commitment}</p>}
          </details>
        ))}
      </section>
    </>
  );
}
