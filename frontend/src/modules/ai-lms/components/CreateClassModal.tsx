'use client';

import React, { useRef, useState } from 'react';
import Icon from '@/components/ui/AppIcon';
import ColorPickerInput from './ColorPickerInput';
import { AbModal } from '../ui/Modal';
import { ClassFieldError, lmsService } from '../services/lmsService';
import type { LmsClass } from '../types';

interface CreateClassModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (createdClass: LmsClass) => void;
}

const AVAILABLE_ICONS: [icon: string, label: string][] = [
  ['BookmarkIcon', 'Bookmark'],
  ['SparklesIcon', 'Sparkles'],
  ['ServerStackIcon', 'Servers'],
  ['CpuChipIcon', 'Chip'],
  ['EyeIcon', 'Eye'],
  ['CloudIcon', 'Cloud'],
  ['AcademicCapIcon', 'Graduation cap'],
  ['UserGroupIcon', 'People'],
  ['CommandLineIcon', 'Terminal'],
  ['LightBulbIcon', 'Light bulb'],
  ['CodeBracketIcon', 'Code'],
  ['FolderIcon', 'Folder'],
];

// Same limits as the servers (backend/modules/ai_lms/class_fields.py <-> fe-apis/lms/classFields.ts), counted the
// same way (characters, after trimming), so the form never sends something the server will refuse for length.
const LIMITS = { name: 120, description: 1000, ai_context: 3000 } as const;
type Field = keyof typeof LIMITS;

const chars = (text: string) => Array.from(text.trim()).length;

function newRequestId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function localErrors(values: Record<Field, string>): Partial<Record<Field, string>> {
  const errors: Partial<Record<Field, string>> = {};
  if (!values.name.trim()) errors.name = 'Enter a class name.';
  else if (chars(values.name) > LIMITS.name)
    errors.name = 'Keep the class name to 120 characters or fewer.';
  if (chars(values.description) > LIMITS.description)
    errors.description = 'Keep the description to 1,000 characters or fewer.';
  if (chars(values.ai_context) > LIMITS.ai_context)
    errors.ai_context = 'Keep the AI guidance to 3,000 characters or fewer.';
  return errors;
}

const INPUT =
  'w-full px-3.5 py-2.5 rounded-lg border bg-input text-foreground text-sm focus:outline-none focus:ring-2 focus:mix-ring-primary/40';

function Counter({ value, limit, id }: { value: string; limit: number; id: string }) {
  const used = chars(value);
  // Only worth showing once the limit is in sight.
  if (used < limit * 0.8) return null;
  return (
    <span
      id={id}
      className={`text-[11px] ${used > limit ? 'text-rose-500' : 'text-muted-foreground'}`}
    >
      {used.toLocaleString()} / {limit.toLocaleString()}
    </span>
  );
}

export default function CreateClassModal({ isOpen, onClose, onCreated }: CreateClassModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [aiContext, setAiContext] = useState('');
  const [icon, setIcon] = useState('BookmarkIcon');
  const [accentColor, setAccentColor] = useState('#6366f1');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<Field, string>>>({});
  // One id per class being created: a retry after a lost response sends the same id, and the server returns the
  // class it already made instead of a duplicate. A fresh id only after a create succeeds.
  const requestId = useRef<string>(newRequestId());
  // A double click or Enter held down must not send two requests before React re-renders.
  const inFlight = useRef(false);

  const values = { name, description, ai_context: aiContext };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlight.current) return;
    const local = localErrors(values);
    setFieldErrors(local);
    if (Object.keys(local).length) {
      setError(null);
      return;
    }

    inFlight.current = true;
    setLoading(true);
    setError(null);
    try {
      const created = await lmsService.createClass({
        name: name.trim(),
        description: description.trim(),
        ai_context: aiContext.trim(),
        icon,
        accent_color: accentColor,
        request_id: requestId.current,
      });
      requestId.current = newRequestId();
      setName('');
      setDescription('');
      setAiContext('');
      setIcon('BookmarkIcon');
      setAccentColor('#6366f1');
      setFieldErrors({});
      onCreated(created);
      onClose();
    } catch (err: unknown) {
      if (err instanceof ClassFieldError) {
        const known: Partial<Record<Field, string>> = {};
        for (const key of Object.keys(LIMITS) as Field[]) {
          if (err.fieldErrors[key]) known[key] = err.fieldErrors[key];
        }
        setFieldErrors(known);
        // A field the form does not show (icon, colour, request id) still needs a visible message.
        setError(Object.keys(known).length ? null : err.message);
      } else {
        setError(
          err instanceof Error
            ? `${err.message} Your details are kept; try again.`
            : 'Could not create the class. Your details are kept; try again.'
        );
      }
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  };

  const describedBy = (field: Field, ...extra: string[]) =>
    [fieldErrors[field] ? `create-class-${field}-error` : '', ...extra].filter(Boolean).join(' ') ||
    undefined;

  const fieldError = (field: Field) =>
    fieldErrors[field] ? (
      <p id={`create-class-${field}-error`} className="mt-1 text-[11px] text-rose-500">
        {fieldErrors[field]}
      </p>
    ) : null;

  return (
    <AbModal
      isOpen={isOpen}
      onClose={loading ? () => {} : onClose}
      labelledBy="create-class-title"
      closeOnBackdrop={!loading}
      className="w-full max-w-lg"
    >
      <div className="max-h-[90dvh] overflow-y-auto overscroll-contain bg-card border border-border rounded-xl shadow-2xl p-[24px]">
        <div className="flex items-start justify-between gap-3 pb-4 border-b border-border">
          <div>
            <h2
              id="create-class-title"
              className="font-heading text-lg font-semibold text-foreground"
            >
              New class
            </h2>
            <p className="text-xs text-muted-foreground">
              A class holds subjects, projects, lessons and workbooks.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            aria-label="Close"
            className="p-1.5 text-muted-foreground hover:text-foreground rounded-lg hover:bg-muted disabled:opacity-50"
          >
            <Icon name="XMarkIcon" size={20} />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-500 text-xs"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-4">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="create-class-name" className="text-sm font-medium text-foreground">
                Name
              </label>
              <Counter value={name} limit={LIMITS.name} id="create-class-name-count" />
            </div>
            <input
              id="create-class-name"
              type="text"
              required
              aria-invalid={Boolean(fieldErrors.name)}
              aria-describedby={describedBy('name')}
              placeholder="e.g. Distributed systems"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={`${INPUT} ${fieldErrors.name ? 'border-rose-500' : 'border-border'}`}
              data-autofocus
            />
            {fieldError('name')}
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="create-class-description"
                className="text-sm font-medium text-foreground"
              >
                Description <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <Counter
                value={description}
                limit={LIMITS.description}
                id="create-class-description-count"
              />
            </div>
            <textarea
              id="create-class-description"
              rows={2}
              aria-invalid={Boolean(fieldErrors.description)}
              aria-describedby={describedBy('description', 'create-class-description-hint')}
              placeholder="What this class covers"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className={`${INPUT} resize-none ${fieldErrors.description ? 'border-rose-500' : 'border-border'}`}
            />
            {fieldError('description') ?? (
              <p
                id="create-class-description-hint"
                className="text-[11px] text-muted-foreground mt-1"
              >
                Shown on the class card and page.
              </p>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="create-class-ai-context"
                className="text-sm font-medium text-foreground"
              >
                AI guidance <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <Counter
                value={aiContext}
                limit={LIMITS.ai_context}
                id="create-class-ai-context-count"
              />
            </div>
            <textarea
              id="create-class-ai-context"
              rows={3}
              aria-invalid={Boolean(fieldErrors.ai_context)}
              aria-describedby={describedBy('ai_context', 'create-class-ai-context-hint')}
              placeholder="e.g. Staff-level depth, real trade-offs, an architecture diagram in every lesson"
              value={aiContext}
              onChange={(e) => setAiContext(e.target.value)}
              className={`${INPUT} resize-none ${fieldErrors.ai_context ? 'border-rose-500' : 'border-border'}`}
            />
            {fieldError('ai_context') ?? (
              <p
                id="create-class-ai-context-hint"
                className="text-[11px] text-muted-foreground mt-1"
              >
                Added to the prompt for every lesson generated in this class.
              </p>
            )}
          </div>

          <fieldset>
            <legend className="text-sm font-medium text-foreground mb-2">Icon</legend>
            <div className="flex flex-wrap gap-2">
              {AVAILABLE_ICONS.map(([ic, label]) => (
                <button
                  key={ic}
                  type="button"
                  onClick={() => setIcon(ic)}
                  aria-label={label}
                  aria-pressed={icon === ic}
                  title={label}
                  className={`p-2 rounded-lg border transition-colors ${
                    icon === ic
                      ? 'border-primary mix-bg-primary/10 text-primary'
                      : 'border-border mix-bg-muted/30 text-muted-foreground hover:bg-muted hover:text-foreground'
                  }`}
                >
                  <Icon name={ic} size={18} />
                </button>
              ))}
            </div>
          </fieldset>

          <ColorPickerInput
            value={accentColor}
            onChange={setAccentColor}
            label="Accent colour"
            description="Tints the class card, icon and badges"
          />

          <div className="sticky bottom-0 z-10 -mx-[24px] -mb-[24px] flex items-center justify-end gap-3 border-t border-border bg-card px-[24px] pb-[24px] pt-4 mt-[1.5rem]">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-4 py-2 text-sm font-medium text-foreground hover:bg-muted rounded-lg transition-colors disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || !name.trim()}
              className="px-5 py-2 text-sm font-medium rounded-lg text-primary-foreground bg-primary hover:mix-bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm"
            >
              {loading ? 'Creating…' : 'Create class'}
            </button>
          </div>
        </form>
      </div>
    </AbModal>
  );
}
