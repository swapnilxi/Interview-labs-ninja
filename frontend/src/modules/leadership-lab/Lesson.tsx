'use client';

import DictationField from './DictationField';

import { useMemo, useState } from 'react';
import OnDemandSection from '@/modules/labs/common/OnDemandSection';
import { useLabSections } from '@/modules/labs/common/useLabSections';
import { sectionSaveInfo } from '@/modules/labs/common/project/sectionProject';
import type { Catalogue } from './catalogue';
import type { LearnerRecord, SaveRecord } from './records';
import Scenario from './Scenario';

const LEADERSHIP_SECTIONS = [
  {
    id: 'playbook',
    label: 'Executive Playbook & Scripts',
    icon: 'ChatBubbleLeftRightIcon',
    subtitle: 'Word-for-word scripts for 1:1s, skip-levels, and difficult conversations.',
    aiGenerated: true,
    guidance:
      'Write a practical leadership playbook for this lesson: concrete conversation openers, exact scripts for 1:1s or stakeholder alignment, and questions to ask.',
  },
  {
    id: 'case-study',
    label: 'Real-World Case Study',
    icon: 'BriefcaseIcon',
    subtitle: 'How an engineering leader applies this in a real org or your selected project.',
    aiGenerated: true,
    guidance:
      'Walk through a realistic engineering leadership case study applying this lesson. If a project context is provided, tailor the scenario, team dynamics, and trade-offs directly to that project.',
  },
  {
    id: 'pitfalls',
    label: 'Anti-Patterns & Pitfalls',
    icon: 'ExclamationTriangleIcon',
    subtitle: 'Common traps new engineering managers hit and how to recover.',
    aiGenerated: true,
    guidance:
      'List the top 3-4 anti-patterns or mistakes new managers make on this topic, why each happens, and the concrete recovery step.',
  },
] as const;

export default function Lesson({
  lesson,
  scenario,
  record,
  attempt,
  save,
}: {
  lesson: Catalogue['lessons'][number];
  scenario?: Catalogue['scenarios'][number];
  record?: LearnerRecord;
  attempt?: LearnerRecord;
  save: SaveRecord;
}) {
  const steps = [
    { title: 'Understand the concept', text: lesson.concept, kind: 'concept' },
    lesson.framework && { title: 'Learn the framework', text: lesson.framework, kind: 'framework' },
    lesson.example && {
      title: 'Explore a workplace example',
      text: lesson.example,
      kind: 'example',
    },
    scenario && { title: 'Respond to a scenario', kind: 'scenario' },
    scenario && { title: 'Review coaching feedback', kind: 'coaching' },
    lesson.challenge && { title: 'Try it at work', text: lesson.challenge, kind: 'challenge' },
    { title: 'Reflect and assess', text: lesson.assessment, kind: 'reflect' },
  ].filter(Boolean);
  const savedStep = steps.findIndex((item) => item.kind === record?.data.stepId);
  const [step, setStep] = useState(
    savedStep >= 0 ? savedStep : Math.min(Math.max(record?.data.step ?? 0, 0), steps.length - 1)
  );
  const [notes, setNotes] = useState(record?.data.notes ?? '');
  const [reflection, setReflection] = useState(record?.data.reflection ?? '');
  const [challenge, setChallenge] = useState(record?.data.challenge ?? false);
  const [bookmark, setBookmark] = useState(record?.data.bookmark ?? false);
  const [saving, setSaving] = useState(false);
  const current = steps[step];
  const last = step === steps.length - 1;
  const complete = record?.data.complete ?? false;

  const topicPage = useMemo(
    () => ({
      id: lesson.id,
      name: `Day ${lesson.day}: ${lesson.title}`,
      brief: lesson.objective || lesson.concept,
    }),
    [lesson.id, lesson.day, lesson.title, lesson.objective, lesson.concept]
  );

  const { sections, generate, generateWithContext, canRegenerateWithoutContext } = useLabSections({
    lab: 'leadership',
    topic: topicPage,
    subtopic: null,
    sectionDefs: LEADERSHIP_SECTIONS,
    getDefaultContent: () => '',
  });

  async function persist(destination: number, done = complete, bookmarked = bookmark) {
    if (saving) return;
    setSaving(true);
    if (
      await save('lesson', lesson.id, {
        step: destination,
        stepId: steps[destination].kind,
        notes,
        reflection,
        challenge,
        bookmark: bookmarked,
        complete: done,
      })
    ) {
      setStep(destination);
      setBookmark(bookmarked);
    }
    setSaving(false);
  }

  return (
    <article className="ll-panel ll-lesson">
      <p className="ll-muted">
        Day {lesson.day} · {lesson.estimatedMinutes} min {complete && '· Completed'}
      </p>
      <h2>{lesson.title}</h2>
      {lesson.objective && <p>{lesson.objective}</p>}
      <label className="ll-progress">
        Step {step + 1} of {steps.length}
        <progress value={step + 1} max={steps.length} />
      </label>
      <h3>{current.title}</h3>
      {current.text && <p>{current.text}</p>}
      {current.kind === 'concept' &&
        lesson.sections?.map((section) => (
          <details key={section.title} className="ll-guide">
            <summary>{section.title}</summary>
            {section.paragraphs.map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
          </details>
        ))}
      {current.kind === 'scenario' && scenario && (
        <Scenario
          key={scenario.id}
          scenario={scenario}
          lessonId={lesson.id}
          attempt={attempt}
          save={save}
        />
      )}
      {current.kind === 'coaching' &&
        scenario &&
        (attempt ? (
          <Scenario
            key={scenario.id}
            scenario={scenario}
            lessonId={lesson.id}
            attempt={attempt}
            save={save}
          />
        ) : (
          <p>Return to the previous step and submit your response to unlock the coaching guide.</p>
        ))}
      {current.kind === 'challenge' && (
        <label className="ll-inline">
          <input
            type="checkbox"
            checked={challenge}
            onChange={(event) => setChallenge(event.target.checked)}
          />{' '}
          I completed the challenge
        </label>
      )}
      {current.kind === 'reflect' && (
        <>
          <ul>
            {lesson.reflection?.map((question) => (
              <li key={question}>{question}</li>
            ))}
          </ul>
          <DictationField
            label="Your reflection"
            rows={4}
            maxLength={6000}
            value={reflection}
            onValueChange={(value) => setReflection(value)}
          />
        </>
      )}
      <details className="ll-guide">
        <summary>Personal notes</summary>
        <DictationField
          label="Notes for this lesson"
          rows={3}
          maxLength={6000}
          value={notes}
          onValueChange={(value) => setNotes(value)}
        />
        <button className="ll-secondary" disabled={saving} onClick={() => void persist(step)}>
          Save notes
        </button>
      </details>
      <div className="ll-actions">
        <button
          className="ll-secondary"
          disabled={step === 0 || saving}
          onClick={() => void persist(step - 1)}
        >
          Previous
        </button>
        <button
          className="ll-secondary"
          aria-pressed={bookmark}
          disabled={saving}
          onClick={() => void persist(step, complete, !bookmark)}
        >
          {bookmark ? 'Bookmarked' : 'Bookmark concept'}
        </button>
        <button
          disabled={saving || (current.kind === 'scenario' && !attempt)}
          onClick={() => void persist(last ? step : step + 1, last || complete)}
        >
          {last ? (complete ? 'Save reflection' : 'Mark lesson complete') : 'Next'}
        </button>
      </div>

      <section className="mt-6 space-y-3 border-t border-border pt-5" aria-label="On-demand AI sections">
        <div>
          <h3 className="!mt-0 text-base font-semibold text-foreground">On-demand AI coaching</h3>
          <p className="text-xs text-muted-foreground">
            Generate tailored scripts, case studies, or pitfalls — uses your selected Project Context when active.
          </p>
        </div>
        {LEADERSHIP_SECTIONS.map((def) => {
          const state = sections[def.id];
          if (!state) return null;
          return (
            <OnDemandSection
              key={def.id}
              icon={def.icon}
              title={def.label}
              subtitle={def.subtitle}
              content={state.content || null}
              isGenerating={state.generating}
              isGenerated={state.generated}
              error={state.error}
              savedContext={state.context}
              allowEmptyRegenerate={canRegenerateWithoutContext(def.id)}
              onGenerate={() => void generate(def.id)}
              onGenerateWithContext={(ctx, mode) => generateWithContext(def.id, ctx, mode)}
              projectSave={sectionSaveInfo({
                lab: 'leadership',
                topic: topicPage,
                subtopic: null,
                sectionId: def.id,
                sectionLabel: def.label,
                state,
              })}
            />
          );
        })}
      </section>
    </article>
  );
}
