'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchSavedSectionsWithShared,
  generateSectionWithContext,
  type ContextMode,
  type LabName,
  type LabPage,
} from '@/lib/services/labSectionsService';
import { useLabSettings } from '@/modules/labs/common/useLabSettings';
import { resolveSelectedProject } from '@/modules/labs/common/project/projectStore';
import { useLabProjects } from '@/modules/labs/common/project/useLabProjects';

export interface SectionState {
  generated: boolean;
  generating: boolean;
  content: string;
  /** The learner context this content was generated from (only set for context-driven content). */
  context: string;
  /** Why the last Generate failed (AI-written sections only); cleared on the next attempt. */
  error: string | null;
  /** The Labs Project this body was written for (null = none, or the lab's built-in template). */
  projectId?: number | null;
  /** When the server saved this body (null for the built-in template): part of its "source generation" id. */
  updatedAt?: string | null;
  offlinePreview?: string;
}

interface SectionDef {
  id: string;
  label: string;
  subtitle?: string;
  /** Standing instructions for the AI when it writes this section (structure, depth). */
  guidance?: string;
  /** The plain Generate button asks the AI instead of filling in the lab's template. */
  aiGenerated?: boolean;
}

/**
 * On-demand section state shared by the DSA, CV and System Design labs.
 *
 * - `generate` is the plain Generate button: the lab's built-in template, or an AI-written section
 *   (saved server-side like the context flow) for sections marked `aiGenerated` and for any section
 *   the learner customised in the lab settings (see useLabSettings).
 * - `generateWithContext` is the pen flow: AI output from the learner's context, saved server-side.
 * - With a Labs Project selected, both go through the AI (even template sections) and write for that
 *   project: its context and the relevant saved project sections are added server-side.
 * - On every topic/subtopic change the sections reset, then anything previously saved for that page
 *   is loaded back in as already generated.
 */
export function useLabSections({
  lab,
  topic,
  subtopic,
  sectionDefs,
  getDefaultContent,
  defaultGuidance,
}: {
  lab: LabName;
  topic: LabPage | null;
  subtopic: LabPage | null;
  sectionDefs: readonly SectionDef[];
  getDefaultContent: (sectionId: string) => string;
  /** Built-in instructions per section id, for sections whose def carries none of its own. */
  defaultGuidance?: Record<string, string>;
}) {
  const settings = useLabSettings(lab);
  const { selected: selectedProject } = useLabProjects();
  /** The instructions and standing context a section's generation is given (built-in or the learner's own). */
  const topicId = topic?.id ?? '';
  const subtopicId = subtopic?.id ?? '';
  const instructionsFor = (def: SectionDef) =>
    settings.effective(def.id, def.guidance ?? defaultGuidance?.[def.id] ?? '', topicId);
  const scope = selectedProject?.id ?? null;
  const key = topicId ? JSON.stringify([topicId, subtopicId, scope]) : '';

  const initSections = useCallback(
    (): Record<string, SectionState> =>
      Object.fromEntries(
        sectionDefs.map((d) => [
          d.id,
          {
            generated: false,
            generating: false,
            content: '',
            context: '',
            error: null,
            projectId: null,
            updatedAt: null,
          },
        ])
      ),
    [sectionDefs]
  );

  // Sections are stored with the page they belong to, so the first render after navigating can't
  // briefly show the previous page's content.
  const [store, setStore] = useState(() => ({ key, sections: initSections() }));
  const [sharedIds, setSharedIds] = useState<Set<string>>(() => new Set());
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const inFlight = useRef(new Set<string>());
  const retrySavedSections = useCallback(() => setRevision((n) => n + 1), []);
  const sections = store.key === key ? store.sections : initSections();

  const patch = useCallback((forKey: string, sectionId: string, change: Partial<SectionState>) => {
    setStore((prev) =>
      prev.key !== forKey
        ? prev
        : {
            ...prev,
            sections: { ...prev.sections, [sectionId]: { ...prev.sections[sectionId], ...change } },
          }
    );
  }, []);

  useEffect(() => {
    setLoadedKey(null);
    setFailedKey(null);
    setSharedIds(new Set());
    setStore((previous) => (previous.key === key ? previous : { key, sections: initSections() }));
    if (!topicId) return;
    let cancelled = false;
    fetchSavedSectionsWithShared(lab, topicId, subtopicId, scope)
      .then(({ sections: saved, sharedSectionIds }) => {
        if (cancelled) return;
        setSharedIds(new Set(sharedSectionIds));
        setLoadedKey(key);
        setStore((prev) => {
          if (prev.key !== key) return prev;
          const next = { ...prev.sections };
          for (const [id, s] of Object.entries(saved)) {
            if (next[id] && !next[id].generating) {
              next[id] = {
                generated: true,
                generating: false,
                content: s.content,
                context: s.context,
                error: null,
                projectId: s.projectId ?? null,
                updatedAt: s.updatedAt ?? null,
              };
            }
          }
          return { ...prev, sections: next };
        });
      })
      // Saved content is an extra: if it can't be loaded, the default Generate flow still works.
      .catch((e) => {
        if (!cancelled) setFailedKey(key);
        console.error('lab sections:', e);
      });
    return () => {
      cancelled = true;
    };
  }, [lab, key, topicId, subtopicId, scope, initSections, revision]);

  const generate = (sectionId: string, forceAi = false) => {
    const def = sectionDefs.find((d) => d.id === sectionId);
    if (!topic || !def) return;
    const forKey = key;
    const requestKey = JSON.stringify([lab, key, sectionId]);
    if (inFlight.current.has(requestKey)) return;
    inFlight.current.add(requestKey);
    patch(forKey, sectionId, { generating: true, error: null, offlinePreview: undefined });
    void (async () => {
      try {
        const project = await resolveSelectedProject();
        if ((project?.id ?? null) !== scope) { patch(forKey, sectionId, { generating: false }); return; }
        const usesCustom = settings.usesAi(sectionId, topicId);
        const hasShared = sharedIds.has(sectionId);
        if (forceAi || def.aiGenerated || usesCustom || project || hasShared) {
          const instructions = instructionsFor(def);
          const saved = await generateSectionWithContext({
            lab,
            topic,
            subtopic,
            section: { ...def, guidance: instructions.guidance },
            standingContext: instructions.standingContext,
            mode: 'generate',
            context: '',
            existingContent: '',
            projectId: project?.id ?? null,
            preferShared: !forceAi && !usesCustom && !project,
          });
          patch(forKey, sectionId, {
            generated: true,
            generating: false,
            content: saved.content,
            context: saved.context,
            projectId: saved.projectId ?? null,
            updatedAt: saved.updatedAt ?? null,
          });
        } else {
          patch(forKey, sectionId, {
            generated: true,
            generating: false,
            content: getDefaultContent(sectionId),
            projectId: null,
            updatedAt: null,
          });
        }
      } catch (e) {
        patch(forKey, sectionId, {
          generating: false,
          error: e instanceof Error ? e.message : 'Generation failed. Try again.',
        });
      } finally {
        inFlight.current.delete(requestKey);
      }
    })();
  };

  /** Rejects with a readable message on failure; the section keeps its previous content. */
  const generateWithContext = async (sectionId: string, context: string, mode: ContextMode) => {
    const def = sectionDefs.find((d) => d.id === sectionId);
    if (!topic || !def) return;
    const forKey = key;
    const requestKey = JSON.stringify([lab, key, sectionId]);
    if (inFlight.current.has(requestKey)) throw new Error('This section is already generating.');
    inFlight.current.add(requestKey);
    const instructions = instructionsFor(def);
    patch(forKey, sectionId, { generating: true, error: null });
    try {
      const project = await resolveSelectedProject();
      if ((project?.id ?? null) !== scope) throw new Error("Project changed. Please retry.");
      const saved = await generateSectionWithContext({
        lab,
        topic,
        subtopic,
        section: { ...def, guidance: instructions.guidance },
        standingContext: instructions.standingContext,
        mode,
        context,
        existingContent: sections[sectionId]?.content ?? '',
        projectId: project?.id ?? null,
      });
      patch(forKey, sectionId, {
        generated: true,
        generating: false,
        content: saved.content,
        context: saved.context,
        projectId: saved.projectId ?? null,
        updatedAt: saved.updatedAt ?? null,
      });
    } catch (e) {
      patch(forKey, sectionId, { generating: false });
      throw e;
    } finally {
      inFlight.current.delete(requestKey);
    }
  };

  /** A regenerate needs no new context when the section has instructions or standing context to write from. */
  const canRegenerateWithoutContext = (sectionId: string) => {
    const def = sectionDefs.find((d) => d.id === sectionId);
    if (!def) return false;
    const i = instructionsFor(def);
    // A selected project is something to write from too (the server accepts it, see lab_sections/router.py).
    return !!(i.guidance || i.standingContext || selectedProject);
  };

  return {
    sections,
    generate,
    generateWithContext,
    canRegenerateWithoutContext,
    savedSectionsReady: loadedKey === key && settings.loaded,
    savedSectionsFailed: failedKey === key,
    retrySavedSections,
    showOfflinePreview: (sectionId: string) => {
      if (!topic) return;
      const page = subtopic ?? topic;
      const preview = `**Offline study starter: ${page.name}**\n\n${page.brief || topic.brief}\n\n**Practice:** Explain the concept in your own words; identify the inputs, outputs, assumptions and one failure case. Sketch a tiny example, then compare it with a real CV task.\n\nThis preview is not AI-generated, is not personalised to a project, and does not mark the section complete. Configure a provider to generate the full section.`;
      patch(key, sectionId, { offlinePreview: preview });
    },
  };
}
