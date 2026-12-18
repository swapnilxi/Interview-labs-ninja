'use client';

import { useEffect, useRef, useState } from 'react';
import { lmsService } from '../services/lmsService';
import type { LmsLesson } from '../types';

type Revision = Awaited<ReturnType<typeof lmsService.getLessonRevision>>;
type RevisionSummary = Awaited<ReturnType<typeof lmsService.listLessonRevisions>>[number];
type Action = 'update' | 'regenerate' | 'open';

const actionClass = 'inline-flex min-h-11 items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50';
const busyCopy = {
  regenerate: 'Generating a private version…',
  update: 'Updating a private version…',
  open: 'Opening your selected version…',
} as const;

export default function UpdateLessonPanel({ lesson }: { lesson: LmsLesson }) {
  const [versions, setVersions] = useState<RevisionSummary[]>([]);
  const [selected, setSelected] = useState<Revision | null>(null);
  const [instruction, setInstruction] = useState('');
  const [busy, setBusy] = useState<Action | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [listFailed, setListFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const lessonIdRef = useRef(lesson.id);
  lessonIdRef.current = lesson.id;

  useEffect(() => {
    let active = true;
    setVersions([]);
    setSelected(null);
    setInstruction('');
    setBusy(null);
    setError('');
    setNotice('');
    setListFailed(false);
    setLoading(true);
    lmsService.listLessonRevisions(lesson.id)
      .then((rows) => { if (active) setVersions(rows); })
      .catch(() => { if (active) setListFailed(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [lesson.id, retry]);

  const disabled = busy !== null || loading;
  const version = selected?.version ?? 1;

  async function generate(mode: 'update' | 'regenerate') {
    if (disabled) return;
    const targetLessonId = lesson.id;
    setBusy(mode);
    setError('');
    setNotice('');
    try {
      const row = await lmsService.reviseLesson(
        targetLessonId, instruction.trim(), mode, mode === 'update' ? version : 1
      );
      if (lessonIdRef.current !== targetLessonId) return;
      setSelected(row);
      setVersions((old) => [row, ...old.filter((item) => item.version !== row.version)]
        .sort((a, b) => b.version - a.version));
      setInstruction('');
      setNotice(`Version ${row.version} saved privately. The shared original is unchanged.`);
    } catch (err) {
      if (lessonIdRef.current !== targetLessonId) return;
      setError(err instanceof Error ? err.message : 'Could not save the private version.');
    } finally {
      if (lessonIdRef.current === targetLessonId) setBusy(null);
    }
  }

  async function select(nextVersion: number) {
    if (disabled || nextVersion === version) return;
    const targetLessonId = lesson.id;
    setError('');
    setNotice('');
    if (nextVersion === 1) {
      setSelected(null);
      return;
    }
    setBusy('open');
    try {
      const row = await lmsService.getLessonRevision(targetLessonId, nextVersion);
      if (lessonIdRef.current !== targetLessonId) return;
      setSelected(row);
    } catch (err) {
      if (lessonIdRef.current !== targetLessonId) return;
      setError(err instanceof Error ? err.message : 'Could not open that version.');
    } finally {
      if (lessonIdRef.current === targetLessonId) setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      <section aria-labelledby="lms-customize-heading" className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="space-y-2 border-b border-border p-4 sm:p-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">Personal study</p>
          <h2 id="lms-customize-heading" className="text-lg font-semibold text-foreground">Customize lesson</h2>
          <p className="max-w-xl text-sm text-muted-foreground">
            Version 1 is the shared original. New versions are saved to your account only.
          </p>
        </div>
        <div className="grid gap-5 p-4 sm:p-6 lg:grid-cols-[minmax(220px,1fr)_minmax(0,2fr)]">
          <div className="space-y-2">
            <label htmlFor="lms-revision-version" className="block text-sm font-semibold">Open a version</label>
            <select
              id="lms-revision-version"
              disabled={disabled}
              value={version}
              onChange={(e) => void select(Number(e.target.value))}
              className="min-h-11 w-full rounded-xl border border-border bg-background p-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value={1}>Version 1 · Shared original</option>
              {versions.map((item) => (
                <option key={item.version} value={item.version}>
                  Version {item.version} · Private
                </option>
              ))}
            </select>
            {selected && (
              <p className="break-words text-xs text-muted-foreground">
                Only visible to you{selected.model ? ` · Requested model: ${selected.model}` : ''}
              </p>
            )}
            {listFailed && (
              <div className="space-y-2">
                <p role="alert" className="text-sm text-destructive">Could not load your private versions. The shared lesson is still available.</p>
                <button
                  type="button"
                  disabled={disabled}
                  className={`${actionClass} border border-border`}
                  onClick={() => { setLoading(true); setListFailed(false); setRetry((n) => n + 1); }}
                >Retry versions</button>
              </div>
            )}
          </div>
          <div className="space-y-3">
            <label htmlFor="lms-revision-instructions" className="block text-sm font-semibold">What would you like to change?</label>
            <textarea
              id="lms-revision-instructions"
              value={instruction}
              disabled={disabled}
              onChange={(e) => setInstruction(e.target.value)}
              rows={3}
              maxLength={4000}
              placeholder="For example, add a failing pytest case before the solution."
              className="w-full rounded-xl border border-border bg-background p-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
            />
            <p className="text-xs text-muted-foreground">
              Update uses the version you opened. Regenerate starts from the original. Both use your model in Config.
            </p>
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              <button type="button" disabled={disabled || instruction.trim().length < 3} onClick={() => void generate('update')} className={`${actionClass} bg-primary text-primary-foreground`}>
                {busy === 'update' ? 'Updating…' : 'Save a private update'}
              </button>
              <button type="button" disabled={disabled} onClick={() => void generate('regenerate')} className={`${actionClass} border border-border`}>
                {busy === 'regenerate' ? 'Regenerating…' : 'Regenerate from original'}
              </button>
            </div>
            <p role="status" className="min-h-5 text-sm text-muted-foreground">
              {busy ? busyCopy[busy] : loading ? 'Loading private versions…' : notice}
            </p>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          </div>
        </div>
      </section>
      <iframe
        title={selected ? `Private lesson version ${selected.version}` : 'Shared lesson version 1'}
        srcDoc={selected?.generated_html ?? lesson.generated_html}
        sandbox="allow-scripts"
        className="min-h-[75vh] w-full rounded-2xl border border-border bg-card"
      />
    </div>
  );
}
