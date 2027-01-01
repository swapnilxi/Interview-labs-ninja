'use client';

import { useEffect, useRef, useState } from 'react';
import {
  fetchSavedQuiz,
  generateQuiz,
  type LabName,
  type LabPage,
  type QuizQuestion,
} from '@/lib/services/labSectionsService';
import { useLabSettings } from '@/modules/labs/common/useLabSettings';
import { resolveSelectedProject } from '@/modules/labs/common/project/projectStore';
import { useLabProjects } from '@/modules/labs/common/project/useLabProjects';

interface QuizState {
  key: string;
  questions: QuizQuestion[];
  generating: boolean;
  /** Set only when the first batch fails — a failed "generate more" is reported to the caller instead. */
  error: string | null;
}

const empty = (key: string): QuizState => ({ key, questions: [], generating: false, error: null });

/**
 * AI quiz for a lab topic page: questions about the topic and the concepts around it, saved
 * server-side, with `generate` appending another batch each time it is called. Saved questions are
 * loaded back whenever the topic/subtopic changes.
 *
 * The context fields (`category`, `prerequisites`, `relatedTopics`) are read when generating, so they
 * can be built inline on every render.
 */
export function useLabQuiz({
  lab,
  topic,
  subtopic,
  category,
  prerequisites,
  relatedTopics,
  defaultGuidance = '',
}: {
  lab: LabName;
  topic: LabPage | null;
  subtopic: LabPage | null;
  category: string;
  prerequisites: string[];
  relatedTopics: string[];
  /** The quiz section's built-in instructions, shown in the lab settings. They are only sent along once the learner has changed something. */
  defaultGuidance?: string;
}) {
  const settings = useLabSettings(lab);
  const { selected } = useLabProjects();
  const scope = selected?.id ?? null;
  const topicId = topic?.id ?? '';
  const subtopicId = subtopic?.id ?? '';
  const key = topicId ? JSON.stringify([topicId, subtopicId, scope]) : '';

  // State is stored with the page it belongs to so the first render after navigating can't show the
  // previous page's questions.
  const [store, setStore] = useState<QuizState>(() => empty(key));
  const view = store.key === key ? store : empty(key);
  const inFlightKeys = useRef(new Set<string>());
  const [loadedKey, setLoadedKey] = useState<string | null>(null);

  useEffect(() => {
    setStore(empty(key));
    setLoadedKey(null);
    if (!topicId) return;
    let cancelled = false;
    fetchSavedQuiz(lab, topicId, subtopicId, scope)
      .then((saved) => {
        if (cancelled) return;
        setLoadedKey(key);
        if (saved.length === 0) return;
        setStore((prev) =>
          prev.key !== key || prev.questions.length > 0 ? prev : { ...prev, questions: saved }
        );
      })
      // Saved questions are an extra: if they can't be loaded the Generate button still works.
      .catch((e) => { if (!cancelled) { setLoadedKey(key); console.error('lab quiz:', e); } });
    return () => {
      cancelled = true;
    };
  }, [lab, key, topicId, subtopicId, scope]);

  /** Appends a batch. Rejects with a readable message if generation fails. */
  const generate = async (count = 4) => {
    if (!topic || inFlightKeys.current.has(key)) return;
    const forKey = key;
    inFlightKeys.current.add(forKey);
    setStore((prev) => (prev.key !== forKey ? prev : { ...prev, generating: true, error: null }));
    try {
      // The quiz's built-in rules live in the backend prompt, so the learner's text is an extra block on
      // top of it, and nothing extra is sent until they have changed something for this section or the lab.
      const instructions = settings.effective('quiz', defaultGuidance, topicId);
      const touched = settings.isCustomised('quiz') || settings.usesAi('quiz', topicId);
      const project = await resolveSelectedProject();
      if ((project?.id ?? null) !== scope) throw new Error("Project changed. Please retry.");
      const added = await generateQuiz({
        lab,
        topic,
        subtopic,
        category,
        prerequisites,
        relatedTopics,
        count: Math.min(8, Math.max(1, Math.round(count))),
        guidance: touched ? instructions.guidance : '',
        standingContext: instructions.standingContext,
        projectId: project?.id ?? null,
      });
      setStore((prev) =>
        prev.key !== forKey
          ? prev
          : { ...prev, generating: false, questions: [...prev.questions, ...added] }
      );
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Quiz generation failed. Try again.';
      setStore((prev) =>
        prev.key !== forKey
          ? prev
          : { ...prev, generating: false, error: prev.questions.length === 0 ? message : null }
      );
      throw e;
    } finally {
      inFlightKeys.current.delete(forKey);
    }
  };

  /** For the section's Generate button, which has nowhere to surface a rejection (the error lands in state). */
  const generateFirst = () => {
    generate().catch(() => {});
  };

  return {
    scopeKey: key,
    questions: view.questions,
    generating: view.generating,
    error: view.error,
    generate,
    generateFirst,
    savedQuizReady: loadedKey === key && settings.loaded,
  };
}
