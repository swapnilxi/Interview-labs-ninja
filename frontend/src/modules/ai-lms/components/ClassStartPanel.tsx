'use client';

import Link from 'next/link';
import Icon from '@/components/ui/AppIcon';
import { LMS_TOOLBAR_BTN, LMS_TOOLBAR_BTN_PRIMARY } from './toolbarStyles';

interface ClassStartPanelProps {
  classSlug: string;
  onAddSubject: () => void;
}

/**
 * First steps for a class that has no subjects or lessons yet (a class just created lands here). Shown only to
 * someone who can add to the class. One accent action: a first lesson needs nothing else first.
 */
export default function ClassStartPanel({ classSlug, onAddSubject }: ClassStartPanelProps) {
  const steps = [
    {
      icon: 'SparklesIcon',
      title: 'Generate a lesson',
      text: 'From a topic, your notes or a document. It sits directly in the class.',
      action: (
        <Link href={`/ai-lms/generate?class=${classSlug}`} className={LMS_TOOLBAR_BTN_PRIMARY}>
          <span>Generate lesson</span>
        </Link>
      ),
    },
    {
      icon: 'FolderIcon',
      title: 'Add a subject',
      text: 'Group lessons by topic, each with its own AI guidance.',
      action: (
        <button type="button" onClick={onAddSubject} className={LMS_TOOLBAR_BTN}>
          <span>Add subject</span>
        </button>
      ),
    },
    {
      icon: 'BookOpenIcon',
      title: 'Create a workbook',
      text: 'Turn a book or notes into chapters of exercises.',
      action: (
        <Link href={`/ai-lms/classes/${classSlug}/workbooks/new`} className={LMS_TOOLBAR_BTN}>
          <span>Create workbook</span>
        </Link>
      ),
    },
  ];

  return (
    <section
      aria-labelledby="class-start-title"
      className="rounded-xl border border-border bg-card p-[1.25rem]"
    >
      <h2 id="class-start-title" className="font-heading text-base font-semibold text-foreground">
        Start this class
      </h2>
      <p className="mt-0.5 text-sm text-muted-foreground">
        It has no content yet. Pick one way to begin; you can do the others later.
      </p>
      <ol className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
        {steps.map((step) => (
          <li key={step.title} className="flex flex-col gap-3 rounded-lg border border-border p-4">
            <div className="flex items-start gap-3">
              <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                <Icon name={step.icon} size={16} />
              </span>
              <div className="min-w-0">
                <h3 className="text-sm font-medium text-foreground">{step.title}</h3>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{step.text}</p>
              </div>
            </div>
            <div className="mt-auto">{step.action}</div>
          </li>
        ))}
      </ol>
    </section>
  );
}
