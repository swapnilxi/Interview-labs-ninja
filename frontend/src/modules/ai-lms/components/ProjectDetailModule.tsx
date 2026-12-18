'use client';

import ModuleVideos from './ModuleVideos';
import AgentTaskHandoff from './AgentTaskHandoff';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Icon from '@/components/ui/AppIcon';
import { useAuth } from '@/contexts/AuthContext';
import { useLmsViewMode } from '../context/LmsViewModeContext';
import { LmsRequestError, lmsService, type PlacementSuggestion } from '../services/lmsService';
import { useUrlState } from '@/lib/navigation/urlState';
import AddQuestionTopicPanel from './AddQuestionTopicPanel';
import { extractMultipleFiles, mergeSourceNames } from '../utils/contextFiles';
import type { LmsClass, LmsLesson, LmsProjectPlanItem, LmsSubject } from '../types';
import ConfirmDialog from './ConfirmDialog';
import ContextSummaryPanel from './ContextSummaryPanel';
import RagIndexPanel from './RagIndexPanel';
import MoreMenu, { type MoreMenuItem } from './MoreMenu';
import {
  flattenPlan,
  isLessonTarget,
  isQuestionsModule,
  roadmapCounts,
  type FlatItem,
} from '../utils/projectRoadmap';

interface ProjectDetailModuleProps {
  project: LmsSubject;
  lmsClass: LmsClass;
  onReload: () => void;
  /** 'modules' = outline + quick-add box; 'edit' = project details + README/context editor. */
  mode: 'modules' | 'edit';
  onDone: () => void;
}

type ItemStatus = 'idle' | 'generating' | 'done' | 'error';

/** Shown on a row only while it is being written or after it failed; a ready row shows "Open lesson" instead. */
function StatusBadge({ status }: { status: ItemStatus }) {
  if (status === 'generating') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-primary">
        <Icon name="ArrowPathIcon" size={14} className="animate-spin" />
        <span>Generating…</span>
      </span>
    );
  }
  if (status === 'error') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-destructive">
        <Icon name="ExclamationTriangleIcon" size={14} />
        <span>Failed</span>
      </span>
    );
  }
  return null;
}

interface InsertTarget {
  label: string;
  moduleIndex: number | null;
  position: number;
}

/** A hairline "+" between rows that expands into a small form for adding a step there. */
function InsertGap({
  targets,
  disabled,
  indent,
  onAdd,
  onSuggest,
  autoOpen,
  onClose,
}: {
  targets: InsertTarget[];
  disabled: boolean;
  indent: boolean;
  onAdd: (
    target: InsertTarget,
    title: string,
    focus: string,
    context: string,
    generate: boolean
  ) => Promise<boolean>;
  onSuggest: (context: string, title: string) => Promise<PlacementSuggestion>;
  /** Open the form immediately (used by the header "Add from context" button). */
  autoOpen?: InsertTarget;
  onClose?: () => void;
}) {
  const [active, setActive] = useState<InsertTarget | null>(autoOpen ?? null);
  const [recs, setRecs] = useState<PlacementSuggestion | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [suggestError, setSuggestError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [focus, setFocus] = useState('');
  const [context, setContext] = useState('');
  const [generate, setGenerate] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const close = () => {
    setActive(null);
    setTitle('');
    setFocus('');
    setContext('');
    setGenerate(false);
    setRecs(null);
    setSuggestError(null);
    onClose?.();
  };

  const handleSuggest = async () => {
    setSuggesting(true);
    setSuggestError(null);
    try {
      const r = await onSuggest(context.trim(), title.trim());
      setRecs(r);
      setTitle((t) => t.trim() || r.title);
      setFocus((f) => f.trim() || r.focus);
    } catch (err: unknown) {
      setSuggestError(err instanceof Error ? err.message : 'Could not get a recommendation.');
    } finally {
      setSuggesting(false);
    }
  };

  const addAtRecommendation = async (r: PlacementSuggestion['suggestions'][number]) => {
    if (!recs) return;
    setSaving(true);
    const ok = await onAdd(
      { label: r.label, moduleIndex: r.module_index, position: r.position },
      title.trim() || recs.title || 'New step',
      focus.trim() || recs.focus,
      context.trim(),
      true
    );
    setSaving(false);
    if (ok) close();
  };

  const handleFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setUploading(true);
    try {
      const { combinedText } = await extractMultipleFiles(files);
      if (combinedText)
        setContext((prev) => (prev.trim() ? `${prev.trim()}\n\n${combinedText}` : combinedText));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  if (active) {
    return (
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!title.trim()) return;
          setSaving(true);
          const ok = await onAdd(active, title.trim(), focus.trim(), context.trim(), generate);
          setSaving(false);
          if (ok) close();
        }}
        className={`rounded-xl border border-dashed mix-border-primary/40 mix-bg-primary/5 p-3 space-y-2 ${indent ? 'ml-[1.5rem] sm:ml-10' : ''}`}
      >
        <div className="text-[11px] font-semibold text-primary">{active.label}</div>
        <textarea
          rows={6}
          autoFocus
          value={context}
          onChange={(e) => setContext(e.target.value)}
          placeholder="Context -- paste notes, findings, errors or docs here, or upload files. The lesson is generated from this."
          className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs focus:outline-none focus:ring-2 focus:ring-primary/40 resize-y"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.txt,.md,.docx"
              multiple
              onChange={handleFiles}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border bg-card text-xs hover:bg-muted disabled:opacity-50"
            >
              <Icon name="ArrowUpTrayIcon" size={12} />
              <span>{uploading ? 'Reading...' : 'Upload documents'}</span>
            </button>
            <button
              type="button"
              role="switch"
              aria-checked={generate}
              onClick={() => setGenerate((g) => !g)}
              className="inline-flex items-center gap-2 text-xs text-foreground"
            >
              <span
                className="relative inline-block h-5 w-9 flex-shrink-0 rounded-full border transition-colors"
                style={{
                  backgroundColor: generate ? 'var(--color-primary)' : 'var(--color-muted)',
                  borderColor: generate ? 'var(--color-primary)' : 'var(--color-muted-foreground)',
                }}
              >
                <span
                  className="absolute top-0.5 left-0.5 h-3.5 w-3.5 rounded-full shadow transition-transform"
                  style={{
                    backgroundColor: generate ? '#fff' : 'var(--color-muted-foreground)',
                    transform: generate ? 'translateX(1rem)' : 'none',
                  }}
                />
              </span>
              <span>Generate lesson now</span>
            </button>
          </div>
        </div>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Step title (optional -- AI suggests one)"
          maxLength={200}
          className="w-full px-3 py-2 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
        />
        <input
          value={focus}
          onChange={(e) => setFocus(e.target.value)}
          placeholder="Focus / finding (optional) -- guides lesson generation"
          className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs focus:outline-none focus:ring-2 focus:ring-primary/40"
        />
        <div className="rounded-lg border border-primary/30 bg-background/60 p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-muted-foreground">
              Not sure where this belongs? The AI compares it with your module titles and focus.
            </span>
            <button
              type="button"
              disabled={!context.trim() || suggesting || saving}
              onClick={handleSuggest}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-primary/40 bg-primary/10 text-primary text-xs font-medium hover:bg-primary/20 disabled:opacity-50 flex-shrink-0"
            >
              <Icon name="SparklesIcon" size={12} />
              <span>{suggesting ? 'Thinking...' : 'Recommend placement'}</span>
            </button>
          </div>
          {suggestError && <div className="text-[11px] text-destructive">{suggestError}</div>}
          {recs && (
            <div className="space-y-1.5">
              <div className="text-[11px] text-muted-foreground">
                Click a position to add{' '}
                <span className="font-semibold text-foreground">
                  “{title.trim() || recs.title}”
                </span>{' '}
                there and generate it:
              </div>
              {recs.suggestions.map((r, i) => (
                <button
                  key={`${r.module_index}-${r.position}`}
                  type="button"
                  disabled={saving}
                  onClick={() => addAtRecommendation(r)}
                  className="w-full text-left flex items-start gap-2 px-2.5 py-1.5 rounded-lg border border-border bg-card hover:border-primary/60 hover:bg-primary/5 disabled:opacity-50 transition-colors"
                >
                  <span className="tabular-nums text-[11px] font-bold px-1.5 py-0.5 rounded bg-primary/10 text-primary flex-shrink-0">
                    {i === 0 ? 'Best · ' : ''}
                    {r.label}
                  </span>
                  <span className="text-[11px] text-muted-foreground">{r.reason}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={close}
            className="px-3 py-1.5 rounded-lg text-xs text-muted-foreground hover:bg-muted"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!title.trim() || saving}
            className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-medium disabled:opacity-50"
          >
            {saving
              ? generate
                ? 'Generating...'
                : 'Adding...'
              : generate
                ? 'Add & generate'
                : 'Add step'}
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className={`group flex items-center gap-2 h-5 [@media(pointer:coarse)]:h-auto [@media(pointer:coarse)]:min-h-[2.5rem] ${indent ? 'ml-[1.5rem] sm:ml-10' : ''}`}>
      <div className="flex-1 h-px bg-transparent group-hover:bg-border transition-colors" />
      <div className="flex items-center gap-1.5 opacity-40 group-hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-70 transition-opacity">
        {targets.map((t) => (
          <button
            key={t.label}
            type="button"
            disabled={disabled}
            onClick={() => setActive(t)}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-border bg-card text-[11px] text-muted-foreground hover:text-primary hover:border-primary/50 disabled:opacity-40"
          >
            <span>+</span>
            <span>{t.label}</span>
          </button>
        ))}
      </div>
      <div className="flex-1 h-px bg-transparent group-hover:bg-border transition-colors" />
    </div>
  );
}

export default function ProjectDetailModule({
  project,
  lmsClass,
  onReload,
  mode,
  onDone,
}: ProjectDetailModuleProps) {
  const { canEdit: canEditReal } = useAuth();
  const { isPreviewingAsStudent } = useLmsViewMode();
  const canEdit = canEditReal && !isPreviewingAsStudent;
  const [readme, setReadme] = useState(project.project_context || '');
  const [sourceName, setSourceName] = useState(project.context_source_name || '');
  const [readmeDirty, setReadmeDirty] = useState(false);
  const [name, setName] = useState(project.name || '');
  const [description, setDescription] = useState(project.description || '');
  const [isSavingDetails, setIsSavingDetails] = useState(false);
  // "Add to roadmap" composer: one composer at a time (it and "Add question or topic" close each other).
  const [addOpen, setAddOpen] = useState(false);
  const addTriggerRef = useRef<HTMLButtonElement>(null);
  const askTriggerRef = useRef<HTMLButtonElement>(null);
  const readmeRef = useRef<HTMLTextAreaElement>(null);
  const [readmeSaved, setReadmeSaved] = useState(false);
  const [isSavingReadme, setIsSavingReadme] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isPlanning, setIsPlanning] = useState(false);
  const [confirmReplan, setConfirmReplan] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [itemStatus, setItemStatus] = useState<Record<string, ItemStatus>>({});
  // Why a row's last generation failed, shown on that row next to "Retry lesson".
  const [itemError, setItemError] = useState<Record<string, string>>({});
  // The batch run: how many were attempted vs. how many are ready, and the lesson being written now.
  const [run, setRun] = useState<{
    total: number;
    attempted: number;
    ready: number;
    failed: number;
    current: string | null;
  } | null>(null);
  const [lastRun, setLastRun] = useState<{ ready: number; failed: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // "Add question or topic" panel: its own address (?ask=1), so Back closes it and a link opens it.
  const { get: getParam, update: updateParams } = useUrlState();
  const askOpen = getParam('ask') === '1';
  // "Add project context" on an empty roadmap opens the editor at the README field (?tab=edit&field=readme).
  const focusField = getParam('field');
  useEffect(() => {
    if (mode !== 'edit' || focusField !== 'readme') return;
    const el = readmeRef.current;
    if (!el) return;
    el.scrollIntoView({ block: 'center' });
    el.focus({ preventScroll: true });
  }, [mode, focusField]);
  const backToRoadmap = () => {
    setReadmeSaved(false);
    onDone();
  };
  const [topicEdit, setTopicEdit] = useState<{ id: string; title: string; sectionId: string } | null>(null);
  const [topicBusy, setTopicBusy] = useState<string | null>(null);
  const [topicToDelete, setTopicToDelete] = useState<LmsProjectPlanItem | null>(null);

  const plan = project.project_plan || [];
  const flatItems = useMemo(() => flattenPlan(plan), [plan]);
  const lessonsById = useMemo(() => {
    const map = new Map<string, LmsLesson>();
    (project.lessons || []).forEach((l) => map.set(l.id, l));
    return map;
  }, [project.lessons]);

  const counts = useMemo(() => roadmapCounts(flatItems), [flatItems]);
  // Lessons a "Replace outline" deletes: every outline lesson except question topics (which are kept), including
  // the overview lesson of a module that was later split into steps.
  const replaceableLessons = flatItems.filter(
    (f) => f.item.lesson_id && f.item.kind !== 'question' && !(f.depth === 0 && isQuestionsModule(f.item))
  ).length;
  const savedContext = (project.project_context || '').trim();
  const busy = isPlanning || Boolean(run);

  const lessonHref = (lessonId: string) => {
    const lesson = lessonsById.get(lessonId);
    if (!lesson) return null;
    return `/ai-lms/classes/${lmsClass.slug}/${project.slug}/${lesson.slug}`;
  };

  const statusFor = (flat: FlatItem): ItemStatus => {
    if (itemStatus[flat.key]) return itemStatus[flat.key];
    return flat.item.lesson_id ? 'done' : 'idle';
  };

  // ── Question topics (rename, move, regenerate, delete; no AI except regenerate) ──

  const saveTopicEdit = async (item: LmsProjectPlanItem, sectionNow: string) => {
    if (!topicEdit || !item.id) return;
    const title = topicEdit.title.trim();
    if (!title) return;
    setTopicBusy(item.id);
    setError(null);
    try {
      await lmsService.updateQuestionTopic(project.id, item.id, {
        ...(title !== item.title ? { title } : {}),
        ...(topicEdit.sectionId !== sectionNow ? { section_id: topicEdit.sectionId } : {}),
        base_version: item.version ?? 1,
      });
      setTopicEdit(null);
      setItemStatus({});
      onReload();
    } catch (err) {
      setError(
        err instanceof LmsRequestError && err.status === 409
          ? `${err.message} Your change was not saved.`
          : err instanceof Error
          ? err.message
          : 'Could not save the topic.'
      );
      if (err instanceof LmsRequestError && err.status === 409) onReload();
    } finally {
      setTopicBusy(null);
    }
  };

  const regenerateTopic = async (item: LmsProjectPlanItem, sectionId: string) => {
    if (!item.id) return;
    setTopicBusy(item.id);
    setError(null);
    try {
      await lmsService.generateQuestionTopic(project.id, {
        operation_id: `regen-${item.id}-${item.version ?? 1}`,
        input: item.original_input || item.title,
        input_type: item.input_type || 'question',
        title: item.title,
        section_id: sectionId,
        topic_id: item.id,
      });
      onReload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not regenerate the lesson.');
    } finally {
      setTopicBusy(null);
    }
  };

  const confirmDeleteTopic = async () => {
    const item = topicToDelete;
    setTopicToDelete(null);
    if (!item?.id) return;
    setTopicBusy(item.id);
    try {
      await lmsService.deleteQuestionTopic(project.id, item.id);
      setItemStatus({});
      onReload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete the topic.');
    } finally {
      setTopicBusy(null);
    }
  };

  // ── README / Context ────────────────────────────────────────────────────
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setIsUploading(true);
    setError(null);
    try {
      // Multiple documents can be attached one after another; each appends in turn.
      const { combinedText, fileNames, errors } = await extractMultipleFiles(files);
      if (combinedText) {
        setReadme((prev) => (prev.trim() ? `${prev.trim()}\n\n${combinedText}` : combinedText));
      }
      if (fileNames.length) {
        setSourceName((prev) => mergeSourceNames(prev, fileNames));
      }
      if (combinedText || fileNames.length) setReadmeDirty(true);
      const errorEntries = Object.entries(errors);
      if (errorEntries.length) {
        setError(errorEntries.map(([name, msg]) => `${name}: ${msg}`).join(' '));
      }
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSaveReadme = async () => {
    setIsSavingReadme(true);
    setError(null);
    try {
      await lmsService.updateSubject(project.id, {
        project_context: readme.trim(),
        context_source_name: sourceName,
      });
      setReadmeDirty(false);
      setReadmeSaved(true);
      onReload();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save README.');
    } finally {
      setIsSavingReadme(false);
    }
  };

  const detailsDirty =
    name.trim() !== (project.name || '') || description.trim() !== (project.description || '');

  const handleSaveDetails = async () => {
    if (!name.trim()) return;
    setIsSavingDetails(true);
    setError(null);
    try {
      await lmsService.updateSubject(project.id, {
        name: name.trim(),
        description: description.trim(),
      });
      onReload();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save project details.');
    } finally {
      setIsSavingDetails(false);
    }
  };

  // ── Module Planning ─────────────────────────────────────────────────────
  const runPlan = async () => {
    setIsPlanning(true);
    setError(null);
    setItemStatus({});
    setItemError({});
    setLastRun(null);
    try {
      await lmsService.planProjectModules(project.id);
      onReload();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to generate implementation modules.');
    } finally {
      setIsPlanning(false);
    }
  };

  const handleGenerateClick = () => {
    if (readmeDirty) {
      setError('Save your README changes before generating modules.');
      return;
    }
    if (plan.length > 0) {
      setConfirmReplan(true);
      return;
    }
    runPlan();
  };

  // ── Per-item generation ─────────────────────────────────────────────────
  const generateOne = async (flat: FlatItem): Promise<boolean> => {
    setItemStatus((prev) => ({ ...prev, [flat.key]: 'generating' }));
    setItemError((prev) => {
      const next = { ...prev };
      delete next[flat.key];
      return next;
    });
    try {
      if (flat.subIndex === null) {
        await lmsService.generateProjectModule(project.id, flat.moduleIndex);
      } else {
        await lmsService.generateProjectSublesson(project.id, flat.moduleIndex, flat.subIndex);
      }
      setItemStatus((prev) => ({ ...prev, [flat.key]: 'done' }));
      return true;
    } catch (err: unknown) {
      setItemStatus((prev) => ({ ...prev, [flat.key]: 'error' }));
      setItemError((prev) => ({
        ...prev,
        [flat.key]: err instanceof Error ? err.message : `Could not generate "${flat.item.title}".`,
      }));
      return false;
    }
  };

  const handleGenerateOne = async (flat: FlatItem) => {
    setError(null);
    setLastRun(null);
    const ok = await generateOne(flat);
    if (ok) onReload();
  };

  // Generate every remaining roadmap lesson in outline order (dependencies flow module-to-module, so this runs
  // sequentially). Each lesson is saved as soon as it is written; a failure is marked on its row and the run goes on,
  // so the author can retry just that row afterwards. The targets are exactly the ones counted as "remaining".
  const handleGenerateAll = async () => {
    const targets = counts.remaining;
    if (targets.length === 0 || busy) return;

    setError(null);
    setLastRun(null);
    let ready = 0;
    let failed = 0;
    setRun({ total: targets.length, attempted: 0, ready, failed, current: targets[0].item.title });
    for (let i = 0; i < targets.length; i++) {
      const flat = targets[i];
      setRun({ total: targets.length, attempted: i, ready, failed, current: flat.item.title });
      if (await generateOne(flat)) ready += 1;
      else failed += 1;
    }
    setRun(null);
    setLastRun({ ready, failed });
    onReload();
  };

  // ── Break Down ───────────────────────────────────────────────────────────
  const handleBreakDown = async (moduleIndex: number) => {
    setError(null);
    setItemStatus((prev) => ({ ...prev, [`m${moduleIndex}`]: 'generating' }));
    try {
      await lmsService.breakDownProjectModule(project.id, moduleIndex);
      onReload();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to break down this module.');
    } finally {
      setItemStatus((prev) => ({
        ...prev,
        [`m${moduleIndex}`]: plan[moduleIndex]?.lesson_id ? 'done' : 'idle',
      }));
    }
  };

  // ── Add step ─────────────────────────────────────────────────────────────
  const handleAddStep = async (
    target: InsertTarget,
    title: string,
    focus: string,
    context: string,
    generate: boolean
  ): Promise<boolean> => {
    setError(null);
    try {
      await lmsService.addProjectStep(project.id, {
        title,
        focus,
        context,
        module_index: target.moduleIndex,
        position: target.position,
      });
      setItemStatus({}); // indices shift on insert; drop index-keyed transient state
      if (generate) {
        // Positions are clamped server-side the same way, so this is the new step's index.
        const len =
          target.moduleIndex === null
            ? plan.length
            : (plan[target.moduleIndex]?.sublessons || []).length;
        const pos = Math.max(0, Math.min(target.position, len));
        try {
          if (target.moduleIndex === null) await lmsService.generateProjectModule(project.id, pos);
          else await lmsService.generateProjectSublesson(project.id, target.moduleIndex, pos);
        } catch (err: unknown) {
          setError(
            `Step added, but generation failed: ${err instanceof Error ? err.message : 'unknown error'}`
          );
        }
      }
      onReload();
      return true;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to add step.');
      return false;
    }
  };

  const handleSuggest = (context: string, title: string) =>
    lmsService.suggestProjectPlacement(project.id, { context, title });

  // Where a "+" after this row can insert: modules go between modules, steps go between
  // the sublessons of the module they belong to.
  const gapTargetsAfter = (flat: FlatItem): InsertTarget[] => {
    const mod = plan[flat.moduleIndex];
    const subCount = (mod?.sublessons || []).length;
    const moduleAfter: InsertTarget = {
      label: 'Add module',
      moduleIndex: null,
      position: flat.moduleIndex + 1,
    };
    if (flat.depth === 0) {
      return subCount > 0
        ? [{ label: 'Add step', moduleIndex: flat.moduleIndex, position: 0 }]
        : [{ label: 'Add step', moduleIndex: flat.moduleIndex, position: 0 }, moduleAfter];
    }
    const j = flat.subIndex ?? 0;
    const targets: InsertTarget[] = [
      { label: 'Add step', moduleIndex: flat.moduleIndex, position: j + 1 },
    ];
    if (j === subCount - 1) targets.push(moduleAfter);
    return targets;
  };

  // ── Drag & drop reorder (modules among modules, sublessons within their module) ──
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [overKey, setOverKey] = useState<string | null>(null);

  const canDropOn = (from: FlatItem | undefined, to: FlatItem) =>
    Boolean(from) &&
    from!.key !== to.key &&
    from!.depth === to.depth &&
    (from!.depth === 0 || from!.moduleIndex === to.moduleIndex);

  const handleDrop = async (to: FlatItem) => {
    const from = flatItems.find((f) => f.key === dragKey);
    setDragKey(null);
    setOverKey(null);
    if (!from || !canDropOn(from, to)) return;
    setError(null);
    try {
      await lmsService.reorderProjectPlan(project.id, {
        module_index: from.depth === 0 ? null : from.moduleIndex,
        from_index: from.depth === 0 ? from.moduleIndex : (from.subIndex ?? 0),
        to_index: to.depth === 0 ? to.moduleIndex : (to.subIndex ?? 0),
      });
      setItemStatus({});
      onReload();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to reorder.');
    }
  };

  const renderQuestionRow = (flat: FlatItem) => {
    const item = flat.item;
    const href = item.lesson_id ? lessonHref(item.lesson_id) : null;
    const section = plan[flat.moduleIndex];
    const editing = topicEdit?.id === item.id;
    const busy = topicBusy === item.id;
    return (
      <div
        key={flat.key}
        className={`ml-[1.5rem] sm:ml-10 rounded-xl border border-border bg-card p-4 space-y-3 ${busy ? 'opacity-60' : ''}`}
      >
        <div className="flex flex-col sm:flex-row sm:items-start gap-3">
          <div className="flex items-start gap-3 flex-1 min-w-0">
            <span className="tabular-nums text-xs font-medium px-2 py-1 rounded-md bg-muted text-muted-foreground flex-shrink-0">
              {flat.moduleIndex + 1}.{(flat.subIndex ?? 0) + 1}
            </span>
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-semibold text-foreground break-words">{item.title}</span>
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full border border-border text-muted-foreground">
                  {item.input_type === 'topic' ? 'Topic' : 'Question'}
                </span>
              </div>
              {item.original_input && (
                <p className="text-xs text-muted-foreground line-clamp-2 break-words">{item.original_input}</p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0 flex-wrap">
            {href ? (
              <Link
                href={href}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-medium hover:opacity-90 transition-[opacity]"
              >
                <span>Open</span>
                <Icon name="ArrowRightIcon" size={12} />
              </Link>
            ) : (
              <span className="text-[11px] text-muted-foreground">Lesson missing</span>
            )}
            {href && !editing && <Link href={href+'?tab=update'} className={ROW_BTN}>Customize</Link>}
            {canEdit && !editing && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setTopicEdit({ id: item.id as string, title: item.title, sectionId: section.id as string })}
                  className="px-3 py-1.5 rounded-lg border border-border bg-card text-foreground text-xs font-medium hover:bg-muted disabled:opacity-50 transition-colors"
                >
                  Rename or move
                </button>
                {!item.lesson_id && <button
                  type="button"
                  disabled={busy}
                  onClick={() => regenerateTopic(item, section.id as string)}
                  title={item.lesson_id ? 'Write the lesson again (uses the AI)' : 'Write the missing lesson (uses the AI)'}
                  className="px-3 py-1.5 rounded-lg text-muted-foreground text-xs font-medium hover:text-foreground hover:bg-muted disabled:opacity-50 transition-colors"
                >
                  {busy ? 'Working…' : 'Generate'}
                </button>}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setTopicToDelete(item)}
                  aria-label={`Delete ${item.title}`}
                  className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-muted disabled:opacity-50 transition-colors"
                >
                  <Icon name="TrashIcon" size={14} />
                </button>
              </>
            )}
          </div>
        </div>
        <AgentTaskHandoff lmsClass={lmsClass} subject={project} item={item} />
        {editing && topicEdit && (
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              value={topicEdit.title}
              maxLength={120}
              aria-label="Topic title"
              onChange={(e) => setTopicEdit({ ...topicEdit, title: e.target.value })}
              className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-border bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            />
            <select
              value={topicEdit.sectionId}
              aria-label="Section"
              onChange={(e) => setTopicEdit({ ...topicEdit, sectionId: e.target.value })}
              className="sm:w-56 px-3 py-2 rounded-lg border border-border bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            >
              {plan.filter((m) => m.id).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy || !topicEdit.title.trim()}
                onClick={() => saveTopicEdit(item, section.id as string)}
                className="px-3 py-2 rounded-lg border border-border bg-card text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50 transition-colors"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => setTopicEdit(null)}
                className="px-3 py-2 rounded-lg text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  const ROW_BTN =
    'inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-border bg-card text-foreground text-xs font-medium hover:bg-muted disabled:opacity-50 transition-colors';

  const renderItemRow = (flat: FlatItem) => {
    if (flat.item.kind === 'question') return renderQuestionRow(flat);
    const isQuestionsHeader = flat.depth === 0 && isQuestionsModule(flat.item);
    const target = isLessonTarget(flat);
    const status = statusFor(flat);
    const rowError = itemError[flat.key];
    const href = flat.item.lesson_id ? lessonHref(flat.item.lesson_id) : null;
    const isBusy = status === 'generating' || busy;
    const canBreakDown =
      flat.depth === 0 && Boolean(flat.item.lesson_id) && (flat.item.sublessons || []).length === 0;
    const draggable = canEdit && !isBusy;

    // Less common actions sit behind "More": rewriting a ready lesson, breaking a module into steps, and the
    // overview lesson of a module that is already split into steps (not a roadmap target itself).
    const more: MoreMenuItem[] = [];
    if (canEdit && !isQuestionsHeader) {
      if (flat.item.lesson_id) {
        more.push({
          label: 'Regenerate lesson',
          icon: 'ArrowPathIcon',
          disabled: isBusy,
          onSelect: () => handleGenerateOne(flat),
        });
      } else if (!target) {
        more.push({
          label: 'Generate overview lesson',
          icon: 'SparklesIcon',
          disabled: isBusy,
          onSelect: () => handleGenerateOne(flat),
        });
      }
      if (canBreakDown) {
        more.push({
          label: 'Break down into steps',
          icon: 'Squares2X2Icon',
          disabled: isBusy,
          onSelect: () => handleBreakDown(flat.moduleIndex),
        });
      }
    }

    return (
      <div
        key={flat.key}
        draggable={draggable}
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = 'move';
          setDragKey(flat.key);
        }}
        onDragEnd={() => {
          setDragKey(null);
          setOverKey(null);
        }}
        onDragOver={(e) => {
          if (
            canDropOn(
              flatItems.find((f) => f.key === dragKey),
              flat
            )
          ) {
            e.preventDefault();
            setOverKey(flat.key);
          }
        }}
        onDrop={(e) => {
          e.preventDefault();
          handleDrop(flat);
        }}
        className={`flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl border p-4 transition-colors ${
          flat.depth === 1 ? 'ml-[1.5rem] sm:ml-10 border-border mix-bg-muted/20' : 'border-border bg-card'
        } ${rowError ? 'mix-border-destructive/40' : ''} ${dragKey === flat.key ? 'opacity-40' : ''} ${
          overKey === flat.key ? 'ring-2 mix-ring-primary/50' : ''
        }`}
      >
        <div className="flex items-start gap-3 flex-1 min-w-0">
          {canEdit && (
            <span
              className="mt-1 cursor-grab active:cursor-grabbing text-muted-foreground hover:text-foreground flex-shrink-0"
              title="Drag to reorder"
            >
              <Icon name="Bars3Icon" size={16} />
            </span>
          )}
          <span className="tabular-nums text-xs font-semibold px-2 py-1 rounded-md bg-muted text-muted-foreground flex-shrink-0">
            {flat.depth === 0
              ? String(flat.moduleIndex + 1).padStart(2, '0')
              : `${flat.moduleIndex + 1}.${(flat.subIndex ?? 0) + 1}`}
          </span>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-foreground break-words">{flat.item.title}</div>
            {flat.item.focus && (
              <div className="text-xs text-muted-foreground line-clamp-1">{flat.item.focus}</div>
            )}
            {rowError && (
              <p className="mt-1 text-xs text-destructive break-words" role="alert">
                {rowError}
              </p>
            )}
            <ModuleVideos
              projectId={project.id}
              moduleIndex={flat.moduleIndex}
              subIndex={flat.subIndex ?? undefined}
              videos={flat.item.videos ?? []}
              canEdit={canEdit}
              onChanged={() => onReload()}
            />
          </div>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0 flex-wrap">
          {!isQuestionsHeader && <StatusBadge status={status} />}

          {href && status !== 'generating' && (
            <Link href={href} className={ROW_BTN}>
              <span>Open lesson</span>
              <Icon name="ArrowRightIcon" size={12} />
            </Link>
          )}

          {canEdit && target && !flat.item.lesson_id && status !== 'generating' && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => handleGenerateOne(flat)}
              className={ROW_BTN}
            >
              <Icon name={rowError ? 'ArrowPathIcon' : 'SparklesIcon'} size={12} />
              <span>{rowError ? 'Retry lesson' : 'Generate lesson'}</span>
            </button>
          )}

          {!isQuestionsHeader && <AgentTaskHandoff lmsClass={lmsClass} subject={project} item={flat.item} />}
          <MoreMenu items={more} label={`More actions for ${flat.item.title}`} />
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-8">
      {error && (
        <div
          role="alert"
          className="rounded-xl border mix-border-destructive/20 mix-bg-destructive/10 p-3.5 text-xs text-destructive flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2">
            <Icon name="ExclamationTriangleIcon" size={14} />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Dismiss"
            className="mix-text-destructive/70 hover:text-destructive font-bold px-1"
          >
            ×
          </button>
        </div>
      )}

      {mode === 'edit' && canEdit && (
        <>
          <section className="rounded-2xl border border-border bg-card p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-2">
                <Icon name="PencilSquareIcon" size={14} />
                <span>Project Details</span>
              </h3>
              <button
                type="button"
                onClick={backToRoadmap}
                className="text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                Back to roadmap
              </button>
            </div>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={120}
              placeholder="Project name"
              className="w-full px-3.5 py-2.5 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={1000}
              placeholder="Short description"
              className="w-full px-3.5 py-2.5 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 resize-y"
            />
            <div className="flex justify-end">
              <button
                type="button"
                disabled={!detailsDirty || !name.trim() || isSavingDetails}
                onClick={handleSaveDetails}
                className="px-4 py-2 rounded-lg bg-foreground text-background text-xs font-semibold disabled:opacity-40 disabled:cursor-not-allowed hover:opacity-90"
              >
                {isSavingDetails ? 'Saving...' : 'Save details'}
              </button>
            </div>
          </section>

          {/* README / Context editor */}
          <section className="rounded-2xl border border-indigo-500/25 bg-indigo-500/5 p-5 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-500 flex items-center gap-2">
                <Icon name="DocumentTextIcon" size={14} />
                <span>README / Project Context</span>
              </h3>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-muted-foreground">
                  {readme.length.toLocaleString()} chars
                </span>
                {readmeDirty && (
                  <span className="text-[11px] font-medium text-amber-500 bg-amber-500/10 px-2 py-0.5 rounded-full">
                    Unsaved changes
                  </span>
                )}
              </div>
            </div>

            {
              <>
                <label htmlFor="project-readme" className="sr-only">
                  README or project context
                </label>
                <textarea
                  id="project-readme"
                  ref={readmeRef}
                  rows={8}
                  value={readme}
                  onChange={(e) => {
                    setReadme(e.target.value);
                    setReadmeDirty(true);
                    setReadmeSaved(false);
                  }}
                  placeholder="Describe the project: goals, tech stack, scope, constraints..."
                  className="w-full px-3.5 py-2.5 rounded-lg border border-indigo-500/30 bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/40 resize-y placeholder:text-muted-foreground/60"
                />

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,.txt,.md,.docx"
                      multiple
                      onChange={handleFileUpload}
                      className="hidden"
                      id="project-readme-file-input"
                    />
                    <button
                      type="button"
                      disabled={isUploading}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-card text-foreground font-medium text-xs hover:bg-muted disabled:opacity-50 transition-colors shadow-sm"
                    >
                      {isUploading ? (
                        <>
                          <div className="h-3 w-3 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                          <span>Reading Files...</span>
                        </>
                      ) : (
                        <>
                          <Icon name="ArrowUpTrayIcon" size={13} className="text-indigo-500" />
                          <span>Upload Documents</span>
                        </>
                      )}
                    </button>
                    {sourceName && (
                      <span className="text-[11px] text-muted-foreground">
                        From <span className="font-semibold text-foreground">{sourceName}</span>
                      </span>
                    )}
                  </div>

                  {readmeSaved && !readmeDirty && (
                    <p className="text-xs text-muted-foreground" role="status">
                      Saved.{' '}
                      <button
                        type="button"
                        onClick={backToRoadmap}
                        className="font-medium text-primary hover:underline"
                      >
                        Back to roadmap
                      </button>
                    </p>
                  )}
                  <button
                    type="button"
                    disabled={!readmeDirty || isSavingReadme}
                    onClick={handleSaveReadme}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-foreground text-background text-xs font-semibold disabled:opacity-40 disabled:cursor-not-allowed hover:opacity-90 transition-opacity"
                  >
                    {isSavingReadme ? 'Saving...' : 'Save README'}
                  </button>
                </div>
              </>
            }

            {!readmeDirty && (
              <>
                <ContextSummaryPanel
                  subjectId={project.id}
                  rawTextLength={readme.length}
                  contextSummary={project.context_summary}
                  fieldLabel="README / project context"
                  onUpdated={() => onReload()}
                />
                <RagIndexPanel subjectId={project.id} fieldLabel="README / project context" />
              </>
            )}
          </section>
        </>
      )}

      {mode === 'modules' && (
        <section aria-labelledby="roadmap-title" className="space-y-4">
          {/* Header: progress on the left, the one thing to do next on the right. */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 space-y-1.5">
              <h2 id="roadmap-title" className="font-heading text-lg font-semibold text-foreground">
                Implementation roadmap
              </h2>
              {plan.length > 0 && counts.total > 0 && (
                <>
                  <p className="text-xs text-muted-foreground">
                    {counts.ready === counts.total
                      ? `All ${counts.total} ${counts.total === 1 ? 'lesson' : 'lessons'} ready`
                      : `${counts.ready} of ${counts.total} lessons ready`}
                  </p>
                  <div
                    className="h-1 w-[12rem] max-w-full overflow-hidden rounded-full bg-muted"
                    role="progressbar"
                    aria-label="Lessons ready"
                    aria-valuemin={0}
                    aria-valuemax={counts.total}
                    aria-valuenow={counts.ready}
                  >
                    <div
                      className={`h-full rounded-full transition-[width] duration-500 ${
                        counts.ready === counts.total ? 'bg-success' : 'bg-primary'
                      }`}
                      style={{ width: `${(counts.ready / counts.total) * 100}%` }}
                    />
                  </div>
                </>
              )}
            </div>

            {canEdit && plan.length > 0 && (
              <div className="flex flex-col gap-2 sm:items-end">
                {counts.remaining.length > 0 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleGenerateAll}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-medium shadow-sm hover:mix-bg-primary/90 disabled:opacity-50 transition-colors"
                  >
                    <Icon name="SparklesIcon" size={15} />
                    <span>
                      Generate {counts.remaining.length} remaining{' '}
                      {counts.remaining.length === 1 ? 'lesson' : 'lessons'}
                    </span>
                  </button>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    ref={addTriggerRef}
                    type="button"
                    aria-expanded={addOpen}
                    disabled={busy}
                    onClick={() => {
                      if (askOpen) updateParams({ ask: null });
                      setAddOpen((v) => !v);
                    }}
                    className={ROW_BTN}
                  >
                    <Icon name="PlusIcon" size={12} />
                    <span>Add to roadmap</span>
                  </button>
                  <button
                    ref={askTriggerRef}
                    type="button"
                    aria-expanded={askOpen}
                    onClick={() => {
                      setAddOpen(false);
                      updateParams({ ask: askOpen ? null : '1' });
                    }}
                    className={ROW_BTN}
                  >
                    <Icon name="QuestionMarkCircleIcon" size={12} />
                    <span>Add question or topic</span>
                  </button>
                  <MoreMenu
                    size="md"
                    label="More roadmap actions"
                    items={[
                      {
                        label: 'Replace outline…',
                        icon: 'ArrowPathIcon',
                        destructive: true,
                        disabled: busy || !savedContext,
                        onSelect: handleGenerateClick,
                      },
                    ]}
                  />
                </div>
              </div>
            )}
          </div>

          {/* What is happening now, or how the last run went. */}
          <div aria-live="polite" className="empty:hidden">
            {isPlanning && (
              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className="h-3 w-3 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                Planning module outline…
              </p>
            )}
            {run && (
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                <span className="h-3 w-3 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                <span>
                  Writing lesson {run.attempted + 1} of {run.total}:{' '}
                  <span className="font-medium text-foreground">{run.current}</span>
                </span>
                <span>
                  · {run.ready} ready{run.failed > 0 ? `, ${run.failed} failed` : ''}
                </span>
              </p>
            )}
            {!run && lastRun && (
              <p className={`text-xs ${lastRun.failed ? 'text-destructive' : 'text-muted-foreground'}`}>
                {lastRun.ready} {lastRun.ready === 1 ? 'lesson' : 'lessons'} written
                {lastRun.failed > 0
                  ? `, ${lastRun.failed} failed. Use Retry lesson on the marked ${lastRun.failed === 1 ? 'row' : 'rows'}.`
                  : '.'}
              </p>
            )}
          </div>

          {/* One composer at a time, directly under the toolbar. */}
          {!canEdit && !isPreviewingAsStudent && !askOpen && <button type="button" className={ROW_BTN} onClick={()=>updateParams({ask:'1'})}>Add question or topic</button>}
          {!isPreviewingAsStudent && askOpen && (
            <AddQuestionTopicPanel
              key={project.id}
              project={project}
              onClose={() => {
                updateParams({ ask: null });
                requestAnimationFrame(() => askTriggerRef.current?.focus());
              }}
              onSaved={() => {
                setItemStatus({});
                onReload();
              }}
            />
          )}
          {canEdit && addOpen && !askOpen && (
            <InsertGap
              targets={[]}
              autoOpen={{ label: 'Add to roadmap', moduleIndex: null, position: plan.length }}
              onClose={() => {
                setAddOpen(false);
                requestAnimationFrame(() => addTriggerRef.current?.focus());
              }}
              disabled={busy}
              indent={false}
              onAdd={handleAddStep}
              onSuggest={handleSuggest}
            />
          )}

          {plan.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-8 text-center space-y-3">
              {!canEdit ? (
                <p className="text-sm text-muted-foreground">This roadmap is being prepared.</p>
              ) : savedContext ? (
                <>
                  <p className="text-sm text-muted-foreground max-w-md mx-auto">
                    The AI reads your project context and plans the list of modules. You review it
                    here, then generate the lessons.
                  </p>
                  <button
                    type="button"
                    disabled={isPlanning}
                    onClick={handleGenerateClick}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-medium shadow-sm hover:mix-bg-primary/90 disabled:opacity-50 transition-colors"
                  >
                    <Icon name="SparklesIcon" size={15} />
                    <span>{isPlanning ? 'Planning…' : 'Generate module outline'}</span>
                  </button>
                  {!askOpen && (
                    <button
                      ref={askTriggerRef}
                      type="button"
                      onClick={() => updateParams({ ask: '1' })}
                      className={`${ROW_BTN} ml-2`}
                    >
                      <Icon name="QuestionMarkCircleIcon" size={15} />
                      <span>Add question or topic</span>
                    </button>
                  )}
                </>
              ) : (
                <>
                  <p className="text-sm text-muted-foreground max-w-md mx-auto">
                    The outline is planned from the project&rsquo;s README or context. Add it first.
                  </p>
                  <button
                    type="button"
                    onClick={() => updateParams({ tab: 'edit', field: 'readme' })}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-medium shadow-sm hover:mix-bg-primary/90 transition-colors"
                  >
                    <Icon name="DocumentTextIcon" size={15} />
                    <span>Add project context</span>
                  </button>
                </>
              )}
            </div>
          ) : (
            <div className="space-y-1">
              {canEdit && (
                <InsertGap
                  targets={[{ label: 'Add module', moduleIndex: null, position: 0 }]}
                  disabled={busy}
                  indent={false}
                  onAdd={handleAddStep}
                  onSuggest={handleSuggest}
                />
              )}
              {flatItems.map((flat) => (
                <React.Fragment key={flat.key}>
                  {renderItemRow(flat)}
                  {canEdit ? (
                    <InsertGap
                      targets={gapTargetsAfter(flat)}
                      disabled={busy}
                      indent={flat.depth === 1}
                      onAdd={handleAddStep}
                      onSuggest={handleSuggest}
                    />
                  ) : (
                    <div className="h-2" />
                  )}
                </React.Fragment>
              ))}
            </div>
          )}
        </section>
      )}

      <ConfirmDialog
        isOpen={Boolean(topicToDelete)}
        title="Delete topic"
        message={`Delete "${topicToDelete?.title ?? ''}" and its lesson? This can't be undone.`}
        confirmLabel="Delete"
        isDestructive
        onConfirm={confirmDeleteTopic}
        onCancel={() => setTopicToDelete(null)}
      />

      <ConfirmDialog
        isOpen={confirmReplan}
        title="Replace module outline"
        message={`This plans a new outline from the project context and deletes the current one with its ${replaceableLessons} generated ${replaceableLessons === 1 ? 'lesson' : 'lessons'} (modules and steps). Question topics and their lessons are kept in User Questions Topics. This can't be undone.`}
        confirmLabel="Replace outline"
        isDestructive
        onConfirm={() => {
          setConfirmReplan(false);
          runPlan();
        }}
        onCancel={() => setConfirmReplan(false)}
      />
    </div>
  );
}
