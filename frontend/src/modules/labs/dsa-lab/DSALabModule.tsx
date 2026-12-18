'use client';

import Link from 'next/link';
import dynamic from 'next/dynamic';
import LabPageVideos from '@/modules/labs/common/LabPageVideos';
import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import Icon from '@/components/ui/AppIcon';
import ConfirmHost from '@/components/ui/ConfirmHost';
import LabCopilot, { LabCopilotRail } from '@/modules/labs/common/LabCopilot';
import { LabMobileBar, LabSheetBackdrop, useLabPanes, useLabSheets } from '@/modules/labs/common/LabMobile';
import { LAB_REVEAL, LabInlineAdd, LabRecentList, LabSidebarHeader } from '@/modules/labs/common/LabSidebarParts';
import OnDemandSection from '@/modules/labs/common/OnDemandSection';
import QuizCarousel from '@/modules/labs/common/QuizCarousel';
import GenerateQuestionsPanel, { GeneratedSubtopic } from '@/modules/labs/common/GenerateQuestionsPanel';
import MarkdownLite from '@/modules/labs/common/MarkdownLite';
import { useLabSections, type SectionState } from '@/modules/labs/common/useLabSections';
import { useLabQuiz } from '@/modules/labs/common/useLabQuiz';
import { useWeekPlan } from './useWeekPlan';
import { type OrganizeTrigger } from './WeekPlanView';
import WeekPill from './WeekPill';
import WeekOrganizer from './organizer/WeekOrganizer';
import { clearOrganizerUi } from './organizer/uiState';
import { DifficultyTag, LcTag, Tag } from './ui';
import { CompleteButton, DoneMark } from '@/modules/labs/common/LabProgressUi';
import LabGuideModal from '@/modules/labs/common/LabGuideModal';
import ProjectSelector from '@/modules/labs/common/project/ProjectSelector';
import { sectionSaveInfo } from '@/modules/labs/common/project/sectionProject';
import SectionPromptModal from '@/modules/labs/common/SectionPromptModal';
import { useLabSettings } from '@/modules/labs/common/useLabSettings';
import { DSA_DEFAULT_GUIDANCE } from './sectionGuidance';
import ApproachTabs from './ApproachTabs';
import SnippetPanel from './SnippetPanel';
import ResourceCards from '@/modules/labs/common/ResourceCards';
import { useSnippets } from './useSnippets';
import GuidedPracticeCard from '@/modules/labs/guided/GuidedPracticeCard';
import { isMyPlanView, MY_PLAN_VIEW, myPlanUrlCorrection } from '@/lib/navigation/dsaMyPlan';
import { buildUrl, useUrlState } from '@/lib/navigation/urlState';
import { LabBackBar, LabScreenLoading, jumpToAnchor, useLabNav, useScrollToTopOnChange } from '@/modules/labs/common/labNavigation';
import type { ContextMode } from '@/lib/services/labSectionsService';
import { apiFetch } from '@/lib/http/apiClient';
import { addGroup, saveTopic } from '@/modules/labs/common/management/labCatalogApi';
import { manageHref } from '@/modules/labs/common/management/types';
import LabSidebarSearch from '@/modules/labs/common/LabSidebarSearch';
import { labManagementConfig } from '@/modules/labs/common/management/labManagement';

import { parseBrief, SECTION_DEFS, getContent } from './sectionContent';
import type { DSATopic } from './types';
import DSAWikiIndex from './DSAWikiIndex';
import { STATIC_DSA_TOPICS } from './fallbackTopics';
import study from '../common/TopicStudy.module.css';
import { TopicStudyHeader, TopicStudyMaterial, useTopicNightReading } from '../common/TopicStudy';
import { EMPTY_EVIDENCE, isStage, mastery, recordQuizAnswer, scheduleReview, STAGES, type StageId } from '@/modules/learning-journey/model';
import { useJourney } from '@/modules/learning-journey/useJourney';
import { StageNavigation } from '@/modules/learning-journey/StageNavigation';
import journeyStyles from '@/modules/learning-journey/journey.module.css';

const AlgorithmVisualizer = dynamic(() => import('@/modules/learning-journey/AlgorithmVisualizer'), {
  loading: () => <p role="status">Loading visualization…</p>,
});
const ProblemPractice = dynamic(() => import('@/modules/learning-journey/ProblemPractice'), {
  loading: () => <p role="status">Loading Python workspace…</p>,
});

export type { DSATopic };

/* ══════════════════════════════════════════════════════════════════════════
   MAIN COMPONENT
══════════════════════════════════════════════════════════════════════════ */
/**
 * Where the week plan was when the organizer opened: the content pane's scroll position and which Organize button was
 * pressed. The organizer replaces the plan page (it unmounts), so Back puts both back instead of landing on <body>.
 */
interface OrganizerReturn {
  scrollTop: number;
  trigger: OrganizeTrigger;
}

/**
 * Focus the Organize button the learner pressed. Right after Back it may not take focus yet: the page behind the organizer is
 * still inert for a moment, and the sticky toolbar stays inert (and fades in, hidden for its first frame) until the restored
 * scroll position has shown it. So keep trying for about half a second, and stop as soon as it worked or focus went elsewhere.
 */
function focusOrganizeTrigger(trigger: OrganizeTrigger) {
  const find = (t: OrganizeTrigger) =>
    document.querySelector<HTMLElement>(`[data-organize-trigger="${t}"]`);
  let tries = 0;
  const attempt = () => {
    const active = document.activeElement;
    if (active && active !== document.body && !active.closest('[data-organize-trigger]')) return; // the learner moved on
    const el = find(trigger);
    if (el && !el.closest('[inert]')) {
      el.focus({ preventScroll: true });
      if (document.activeElement === el) return;
    }
    if (++tries < 30) requestAnimationFrame(attempt);
    else find('header')?.focus({ preventScroll: true });
  };
  requestAnimationFrame(attempt);
}

const DSA_MANAGEMENT = labManagementConfig('dsa');

export default function DSALabInteractive() {
  const [topics, setTopics] = useState<DSATopic[]>([]);
  const [topicsReady, setTopicsReady] = useState(false);
  const [sectionsData, setSectionsData] = useState<
    { id: number; labName: string; name: string; isCustom: boolean }[]
  >([]);
  // The open screen lives in the URL (?topic=&sub=), see labNavigation.tsx.
  const nav = useLabNav(topics, topicsReady);
  const selectedTopicId = nav.topicId;
  const selectedSubId = nav.subId;
  const { pathname, searchParams, get: getParam, update: updateUrl } = useUrlState();
  const stageParam = getParam('stage');
  const stage = isStage(stageParam) ? stageParam : 'understand';
  const overview = stageParam === 'overview';
  const requestedMode = getParam('mode');
  const mode = requestedMode === 'independent' || requestedMode === 'interview' ? requestedMode : 'guided';
  const [focus, setFocus] = useState(false);
  const [coachCode, setCoachCode] = useState<{ topicId: string; text: string } | null>(null);
  const [expandedSecs, setExpandedSecs] = useState<Set<string>>(new Set());
  const [expandedTopics, setExpandedTopics] = useState<Set<string>>(
    () => new Set(nav.topicParam ? [nav.topicParam] : [])
  );

  // add-section
  // add-topic
  const [addingTopicTo, setAddingTopicTo] = useState<string | null>(null);
  const [newTopicInput, setNewTopicInput] = useState('');
  const [addingTopic, setAddingTopic] = useState(false);
  // rename-topic
  const [renamingTopicId, setRenamingTopicId] = useState<string | null>(null);
  const [renameTopicInput, setRenameTopicInput] = useState('');
  const [renamingTopic, setRenamingTopic] = useState(false);
  // add-subtopic
  const [addingSubTo, setAddingSubTo] = useState<string | null>(null);
  const [newSubInput, setNewSubInput] = useState('');
  const lab = useLabSheets(`${selectedTopicId}|${selectedSubId}`);
  const { leftExpanded, rightExpanded, setLeftOpen, setRightOpen, collapseLeft, collapseRight } =
    useLabPanes(lab);
  const [recentTopics, setRecentTopics] = useState<
    { id: string; name: string; subId?: string; subName?: string }[]
  >([]);

  const mainRef = useRef<HTMLElement>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const night = useTopicNightReading();
  const { data: mentorHistory } = useJourney();

  /* ── fetch ── */
  useEffect(() => {
    apiFetch('/dsa/sections')
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((data: { id: number; labName: string; name: string; isCustom: boolean }[]) => {
        setSectionsData(data);

      })
      .catch((e) => console.error('sections:', e));

    apiFetch('/dsa/topics')
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((data: DSATopic[]) => {
        if (data?.length) {
          setTopics(data);
        } else {
          setTopics(STATIC_DSA_TOPICS);
        }
        setTopicsReady(true);
      })
      .catch((e) => {
        console.error('topics:', e);
        setTopics(STATIC_DSA_TOPICS);
        setTopicsReady(true);
      });
  }, []);

  // Restore the "Recent" chips on mount. Which screen is open is not stored here any more: it lives in the URL.
  useEffect(() => {
    const savedRecent = localStorage.getItem('dsa-lab-recent-topics');
    if (savedRecent)
      try {
        setRecentTopics(JSON.parse(savedRecent));
      } catch {
        /* a corrupt list just starts empty */
      }
  }, []);

  // A different screen opened (also via Back/Forward): the content pane starts at its top.
  useScrollToTopOnChange(mainRef, `${selectedTopicId}|${selectedSubId ?? ''}`);

  // The organizer is valid only in My Plan. The old week view is read immediately, then
  // replaced in the address bar without adding a Back step or dropping other query params.
  const viewParam = getParam('view');
  const organizeParam = getParam('organize');
  const weekView = isMyPlanView(viewParam);
  const organizing =
    organizeParam === '1' && weekView && selectedTopicId === 'wiki' && !nav.pending;
  useEffect(() => {
    const correction = myPlanUrlCorrection(viewParam, organizeParam);
    if (correction) updateUrl(correction, 'replace');
  }, [viewParam, organizeParam, updateUrl]);
  const organizerBackHref = buildUrl(pathname, searchParams.toString(), {
    view: MY_PLAN_VIEW,
    organize: null,
  });
  // Back from the organizer to the week plan: the plan page is mounted fresh, so put the pane back where it was and focus
  // the button that opened the organizer (a keyboard or screen-reader user would otherwise start again from the document top).
  const organizerReturn = useRef<OrganizerReturn | null>(null);
  const wasOrganizing = useRef(false);
  // The organizer is "in use" while it is the screen and while a question opened from it is (that question's Back returns to it).
  const organizerRoute = organizeParam === '1' && weekView;
  useLayoutEffect(() => {
    if (nav.pending) return;
    const was = wasOrganizing.current;
    wasOrganizing.current = organizing;
    if (organizing) return;
    if (was && selectedTopicId === 'wiki' && weekView) {
      const place = organizerReturn.current;
      if (place && mainRef.current) mainRef.current.scrollTop = place.scrollTop;
      focusOrganizeTrigger(place?.trigger ?? 'header');
    }
    // Left the organizer for good (Back, the Wiki Index, another view): the remembered place is stale from here on, and so is the
    // board's own state (filters, sort, scroll), which only has to survive opening a question and coming back.
    if (!organizerRoute) {
      organizerReturn.current = null;
      clearOrganizerUi();
    }
  }, [organizing, organizerRoute, nav.pending, selectedTopicId, weekView]);
  const rememberOrganizerPlace = (trigger: OrganizeTrigger) => {
    organizerReturn.current = { scrollTop: mainRef.current?.scrollTop ?? 0, trigger };
  };
  // What a topic's Back returns to: the board, the week plan, or the pattern-wise Wiki.
  const wikiParentName =
    organizeParam === '1' && weekView ? 'Week organizer' : weekView ? 'My Plan' : 'Wiki Index';

  /* ── derived ── */
  const allSecNames = Array.from(
    new Set([...sectionsData.map((s) => s.name), ...topics.map((t) => t.category)])
  );
  const grouped = allSecNames.map((name) => ({
    name,
    topics: topics.filter((t) => t.category === name),
  }));

  const currentTopic = topics.find((t) => t.id === selectedTopicId) ?? null;
  const currentSub = currentTopic?.subtopics.find((s) => s.id === selectedSubId) ?? null;
  const currentCategory = currentTopic?.category;
  useEffect(() => {
    if (currentCategory) setExpandedSecs((previous) => new Set([...previous, currentCategory]));
  }, [currentCategory]);
  useEffect(() => {
    if (selectedTopicId !== 'wiki') collapseRight();
  }, [selectedTopicId, collapseRight]);
  const {
    sections,
    generate: generateSection,
    generateWithContext,
    savedSectionsReady,
    savedSectionsFailed,
    retrySavedSections,
  } = useLabSections({
    lab: 'dsa',
    topic: currentTopic,
    subtopic: currentSub,
    sectionDefs: SECTION_DEFS,
    getDefaultContent: (id) => (currentTopic ? getContent(id, currentTopic) : ''),
    defaultGuidance: DSA_DEFAULT_GUIDANCE,
  });
  const quiz = useLabQuiz({
    lab: 'dsa',
    topic: currentTopic,
    subtopic: currentSub,
    category: currentTopic?.category ?? '',
    defaultGuidance: DSA_DEFAULT_GUIDANCE.quiz,
    prerequisites: currentTopic?.prerequisites ?? [],
    // the other problems in the same pattern family: what the quiz can compare this one against
    relatedTopics: currentTopic
      ? topics
          .filter((t) => t.category === currentTopic.category && t.id !== currentTopic.id)
          .map((t) => t.name)
          .slice(0, 8)
      : [],
  });
  const priorMistakes = mentorHistory.notes
    .filter((entry) => entry.topicId === currentTopic?.id && !entry.resolved)
    .slice(0, 2)
    .map((entry) => entry.text.slice(0, 250))
    .join('\n');
  const weekPlan = useWeekPlan(topics, (question) => {
    setTopics((previous) => previous.some((topic) => topic.id === question.id) ? previous : [...previous, question]);
  });
  const contextLabel =
    selectedTopicId === 'wiki'
      ? 'Wiki Index'
      : (currentSub?.name ?? currentTopic?.name ?? 'DSA Lab');

  const flatItems = [
    { id: 'wiki', type: 'topic' as const, topicId: 'wiki', label: 'Wiki Index' },
    ...topics.flatMap((t) => [
      { id: t.id, type: 'topic' as const, topicId: t.id, label: t.name },
      ...t.subtopics.map((s) => ({
        id: s.id,
        type: 'subtopic' as const,
        topicId: t.id,
        label: s.name,
      })),
    ]),
  ];
  const activeId = selectedSubId ?? selectedTopicId;
  const curIdx = flatItems.findIndex((x) => x.id === activeId);
  const prevItem = curIdx > 0 ? flatItems[curIdx - 1] : null;
  const nextItem = curIdx >= 0 && curIdx < flatItems.length - 1 ? flatItems[curIdx + 1] : null;

  /* ── actions ── */
  // Scrolling the content pane back to the top is done by useScrollToTopOnChange when the screen changes
  // (a smooth scroll started here would still be running when the new screen appears).

  const addToRecent = (topicId: string, topicName: string, subId?: string, subName?: string) => {
    const key = subId ?? topicId;
    setRecentTopics((prev) => {
      const filtered = prev.filter((r) => (r.subId ?? r.id) !== key);
      const next = [{ id: topicId, name: topicName, subId, subName }, ...filtered].slice(0, 10);
      localStorage.setItem('dsa-lab-recent-topics', JSON.stringify(next));
      return next;
    });
  };

  const removeRecentTopic = (key: string) => {
    setRecentTopics((prev) => {
      const next = prev.filter((r) => (r.subId ?? r.id) !== key);
      localStorage.setItem('dsa-lab-recent-topics', JSON.stringify(next));
      return next;
    });
  };

  const selectTopic = (id: string) => {
    updateUrl({ topic: id === 'wiki' ? null : id, sub: null, stage: null, mode: null, assessment: null });
    if (id !== 'wiki') {
      setExpandedTopics((prev) => {
        const n = new Set(prev);
        if (n.has(id)) n.delete(id);
        else n.add(id);
        return n;
      });
      const t = topics.find((tt) => tt.id === id);
      if (t) addToRecent(id, t.name);
    }
  };

  // The sidebar's Wiki Index entry: the Wiki itself (in its current view), never the organizer board.
  const openWiki = () => updateUrl({ topic: null, sub: null, organize: null, stage: null, mode: null, assessment: null, from: null });

  const selectSub = (topicId: string, subId: string) => {
    updateUrl({ topic: topicId, sub: subId, stage: null, mode: null, assessment: null });
    setExpandedTopics((prev) => new Set([...prev, topicId]));
    const t = topics.find((tt) => tt.id === topicId);
    const s = t?.subtopics.find((ss) => ss.id === subId);
    if (t && s) addToRecent(topicId, t.name, subId, s.name);
  };

  const navigateTo = (item: (typeof flatItems)[0]) => {
    updateUrl({ topic: item.topicId === 'wiki' ? null : item.topicId, sub: item.type === 'subtopic' ? item.id : null, stage: null, mode: null, assessment: null });
    setExpandedTopics((prev) => new Set([...prev, item.topicId]));
  };

  const [topicError, setTopicError] = useState<string | null>(null);
  const sidebarSettings = useLabSettings('dsa');

  /** Adds a pattern. Shown once it is saved; true when it was. */
  const handleAddSection = async (nameArg: string): Promise<boolean> => {
    const name = (nameArg ?? '').trim();
    if (!name) return false;
    setTopicError(null);
    try {
      await addGroup(DSA_MANAGEMENT.apiBase, name);
    } catch (e) {
      setTopicError(e instanceof Error ? e.message : 'Could not add the pattern.');
      return false;
    }
    setSectionsData((prev) => [...prev, { id: Date.now(), labName: 'dsa', name, isCustom: true }]);
    setExpandedSecs((prev) => new Set([...prev, name]));
    return true;
  };

  /** Adds a topic to a pattern. Shown once it is saved: one that failed to save would vanish on the next load. */
  const handleAddTopic = async (sectionName: string, nameArg?: string): Promise<boolean> => {
    const typed = (nameArg ?? newTopicInput).trim();
    if (!typed) return false;
    setAddingTopic(true);
    const newTopic: DSATopic = {
      id: `custom-${Date.now()}`,
      name: typed,
      brief: 'Custom topic.',
      category: sectionName,
      difficulty: 'Medium',
      prerequisites: [],
      subtopics: [],
      isCustom: true,
    };
    setTopicError(null);
    try {
      await saveTopic(DSA_MANAGEMENT.apiBase, newTopic);
    } catch (e) {
      setTopicError(e instanceof Error ? e.message : 'Could not save the topic.');
      return false;
    } finally {
      setAddingTopic(false);
    }
    setTopics((prev) => [...prev, { ...newTopic, isShared: false }]);
    setExpandedSecs((prev) => new Set([...prev, sectionName]));
    setNewTopicInput('');
    setAddingTopicTo(null);
    return true;
  };

  const handleRenameTopic = async (topic: DSATopic) => {
    const trimmed = renameTopicInput.trim();
    if (!trimmed || renamingTopic) return;
    if (trimmed === topic.name) {
      setRenamingTopicId(null);
      return;
    }
    setRenamingTopic(true);
    setTopicError(null);
    const updated: DSATopic = {
      ...topic,
      name: trimmed,
      isModified: topic.isShared ? true : topic.isModified,
    };
    try {
      await saveTopic(DSA_MANAGEMENT.apiBase, updated);
    } catch (e) {
      setTopicError(e instanceof Error ? e.message : 'Could not rename the topic.');
      return;
    } finally {
      setRenamingTopic(false);
    }
    setTopics((prev) => prev.map((t) => (t.id === topic.id ? updated : t)));
    setRenamingTopicId(null);
  };

  const handleAddSub = (topicId: string) => {
    if (!newSubInput.trim()) return;
    const parent = topics.find((t) => t.id === topicId);
    if (!parent) return;
    const newSub = { id: `sub-${Date.now()}`, name: newSubInput.trim(), brief: 'Custom subtopic.' };
    const updated = { ...parent, subtopics: [...parent.subtopics, newSub] };
    setTopicError(null);
    // shown once it is saved: a subtopic that failed to save would vanish on the next load
    saveTopic(DSA_MANAGEMENT.apiBase, updated)
      .then(() => {
        setTopics((prev) => prev.map((t) => (t.id === topicId ? updated : t)));
        setNewSubInput('');
        setAddingSubTo(null);
        setExpandedTopics((prev) => new Set([...prev, topicId]));
      })
      .catch((e) => setTopicError(e instanceof Error ? e.message : 'Could not save the subtopic.'));
  };

  const handleAddGeneratedSubtopic = (topicId: string, generated: GeneratedSubtopic) => {
    const parent = topics.find((t) => t.id === topicId);
    if (!parent) return;
    const updated = { ...parent, subtopics: [...parent.subtopics, generated] };
    setTopicError(null);
    saveTopic(DSA_MANAGEMENT.apiBase, updated)
      .then(() => {
        setTopics((prev) => prev.map((t) => (t.id === topicId ? updated : t)));
        setExpandedTopics((prev) => new Set([...prev, topicId]));
      })
      .catch((e) => setTopicError(e instanceof Error ? e.message : 'Could not save the subtopic.'));
  };

  /* ── render ── */
  return (
    <div
      className={`lab-shell dsa-type flex flex-col ${currentTopic ? study.frame : ''}`}
      data-journey-focus={Boolean(currentTopic && focus)}
      data-journey-practice={Boolean(currentTopic && mode !== 'guided')}
    >
      <div className="lab-workspace flex">
        {lab.isMobile && lab.sheet && <LabSheetBackdrop onClose={lab.close} />}

        {/* ═══════════════════════ LEFT SIDEBAR ═══════════════════════════ */}
        <aside
          aria-label="DSA topics"
          data-sheet={lab.sheet === 'left' ? 'open' : 'closed'}
          inert={lab.isMobile && lab.sheet !== 'left' ? true : undefined}
          className="lab-sidebar border-r flex flex-col overflow-hidden"
          style={{
            width: leftExpanded ? 264 : 48,
            minWidth: leftExpanded ? 264 : 48,
            flexShrink: 0,
            transition: 'width 220ms cubic-bezier(0.4,0,0.2,1)',
          }}
        >
          {/* Header: identity, settings and the collapse control (the 48px rail shows the tile and an expand button) */}
          <div className="flex-shrink-0">
            <LabSidebarHeader
              icon="CodeBracketIcon"
              title="DSA Lab"
              subtitle={`${topics.length} topics · ${allSecNames.length} patterns`}
              expanded={leftExpanded}
              onCollapse={collapseLeft}
              onExpand={() => setLeftOpen(true)}
              collapseLabel={lab.isMobile ? 'Close sidebar' : undefined}
              onOpenGuide={() => setGuideOpen(true)}
              settings={
                <Link
                  href={manageHref(DSA_MANAGEMENT, { topic: selectedTopicId && selectedTopicId !== 'wiki' ? selectedTopicId : null })}
                  title="Lab management"
                  aria-label="Lab management"
                  className="todo-focus relative flex-shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:mix-bg-foreground/[0.06] hover:text-foreground"
                >
                  <Icon name="Cog6ToothIcon" size={14} />
                  {sidebarSettings.hasAny && (
                    <span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-primary" />
                  )}
                </Link>
              }
            />
            {leftExpanded && (
              <div className="px-3 pb-3">
                <LabSidebarSearch
                  groupNoun={DSA_MANAGEMENT.groupNoun.one}
                  groups={allSecNames}
                  topics={topics}
                  currentGroup={currentTopic?.category}
                  error={topicError}
                  onOpenGroup={(name) => setExpandedSecs((prev) => new Set([...prev, name]))}
                  onOpenTopic={(id) => navigateTo({ id, type: 'topic', topicId: id, label: '' })}
                  onOpenSubtopic={(topicId, subId) => navigateTo({ id: subId, type: 'subtopic', topicId, label: '' })}
                  onAddTopic={handleAddTopic}
                  onAddGroup={handleAddSection}
                />
              </div>
            )}
          </div>

          {leftExpanded && (
            <nav aria-label="Topics" className="flex-1 overflow-y-auto pb-2 pt-1 scrollbar-clean">
              {/* Wiki Index */}
              <div className="px-1.5">
                <button
                  type="button"
                  onClick={openWiki}
                  aria-current={selectedTopicId === 'wiki' ? 'page' : undefined}
                  className="lab-row lab-row-tall"
                >
                  {selectedTopicId === 'wiki' && <span aria-hidden="true" className="todo-rail" />}
                  <Icon
                    name="BookOpenIcon"
                    size={16}
                    className={selectedTopicId === 'wiki' ? '' : 'text-muted-foreground'}
                  />
                  <span className="flex-1">Wiki Index</span>
                </button>
              </div>

              <div className="px-1.5">
                <Link href="/dsa-lab/study-groups" className="lab-row lab-row-tall">
                  <Icon name="UserGroupIcon" size={16} className="text-muted-foreground"/>
                  <span className="flex-1">Study groups</span>
                </Link>
              </div>
              {/* Recently opened: a collapsible list (the stored ten, the newest four shown) */}
              {recentTopics.length > 0 && (
                <div className="mt-2">
                  <LabRecentList
                    items={recentTopics.map((r) => ({
                      key: r.subId ?? r.id,
                      label: r.subName ?? r.name,
                      onOpen: () => (r.subId ? selectSub(r.id, r.subId) : selectTopic(r.id)),
                    }))}
                    onRemove={removeRecentTopic}
                    storageKey="dsa-lab-recent-open"
                  />
                </div>
              )}

              {/* Sections */}
              <div className="mt-3">
                {grouped.map((section) => {
                  const isExp = expandedSecs.has(section.name);
                  const adding = addingTopicTo === section.name;
                  return (
                    <div key={section.name} className="mb-1">
                      {/* Section row: the name toggles the list; "+" adds a topic */}
                      <div className="group mx-1.5 flex items-center rounded-md transition-smooth hover:mix-bg-foreground/[0.05]">
                        <button
                          type="button"
                          aria-expanded={isExp}
                          onClick={() =>
                            setExpandedSecs((prev) => {
                              const n = new Set(prev);
                              if (n.has(section.name)) n.delete(section.name);
                              else n.add(section.name);
                              return n;
                            })
                          }
                          className="todo-focus flex min-w-0 flex-1 items-center gap-1.5 rounded-md py-2 pl-2 pr-1 text-left"
                        >
                          <Icon
                            name={isExp ? 'ChevronDownIcon' : 'ChevronRightIcon'}
                            size={12}
                            className="flex-shrink-0 text-muted-foreground"
                          />
                          <span className="dsa-caption min-w-0 flex-1 break-words text-muted-foreground">
                            {section.name}
                          </span>
                          <span className="flex-shrink-0 text-xs font-medium tabular-nums text-muted-foreground">
                            {section.topics.length}
                          </span>
                        </button>
                        <button
                          type="button"
                          aria-expanded={adding}
                          aria-label={`Add a topic to ${section.name}`}
                          title="Add topic to this pattern"
                          onClick={() => {
                            setAddingTopicTo(adding ? null : section.name);
                            setNewTopicInput('');
                          }}
                          className={`todo-focus mr-1 flex-shrink-0 rounded-md p-1.5 text-muted-foreground hover:lab-tint hover:lab-ink ${LAB_REVEAL}`}
                        >
                          <Icon name="PlusIcon" size={14} />
                        </button>
                      </div>

                      {/* Add topic inline */}
                      {adding && (
                        <div className="mx-3 mb-1.5 mt-1 flex gap-1.5">
                          <input
                            autoFocus
                            value={newTopicInput}
                            onChange={(e) => setNewTopicInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleAddTopic(section.name);
                              if (e.key === 'Escape') setAddingTopicTo(null);
                            }}
                            placeholder="Topic name"
                            aria-label={`New topic in ${section.name}`}
                            className="todo-input todo-input-quiet min-w-0 flex-1 px-2.5 py-1.5 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => handleAddTopic(section.name)}
                            disabled={addingTopic || !newTopicInput.trim()}
                            className="todo-btn todo-btn-quiet w-8 px-0"
                            aria-label="Add topic"
                            title="Add topic"
                          >
                            <Icon name="CheckIcon" size={14} />
                          </button>
                        </div>
                      )}

                      {/* Topics */}
                      {isExp && (
                        <ul className="space-y-0.5 pb-1">
                          {section.topics.map((topic, ti) => {
                            const isActive = selectedTopicId === topic.id && !selectedSubId;
                            const isTopExp = expandedTopics.has(topic.id);

                            return (
                              <li key={topic.id}>
                                {/* Topic row */}
                                {renamingTopicId === topic.id ? (
                                  <LabInlineAdd
                                    className="mx-3 my-1"
                                    iconOnly
                                    value={renameTopicInput}
                                    onChange={setRenameTopicInput}
                                    onSubmit={() => void handleRenameTopic(topic)}
                                    onCancel={() => setRenamingTopicId(null)}
                                    placeholder="Topic name"
                                    ariaLabel={`Rename ${topic.name}`}
                                    busy={renamingTopic || !renameTopicInput.trim()}
                                    submitLabel="Save"
                                  />
                                ) : (
                                  <div className="group mx-1.5 flex items-start gap-0.5">
                                    <button
                                      type="button"
                                      onClick={() => selectTopic(topic.id)}
                                      aria-current={isActive ? 'page' : undefined}
                                      className="lab-row flex-1 items-start py-2 pr-2"
                                    >
                                      {isActive && <span aria-hidden="true" className="todo-rail" />}
                                      <span
                                        aria-hidden="true"
                                        className="w-4 flex-shrink-0 pt-px text-right text-xs font-medium tabular-nums text-muted-foreground"
                                      >
                                        {ti + 1}
                                      </span>
                                      <span className="min-w-0 flex-1">
                                        {/* The title takes its colour from the row: foreground, or the accent ink when it is the open page. */}
                                        <span className="dsa-heading block break-words text-[13px] leading-snug">
                                          {topic.name}
                                        </span>
                                        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                                          <LcTag brief={topic.brief} />
                                          <DifficultyTag difficulty={topic.difficulty} />
                                          <DoneMark lab="dsa" topicId={topic.id} />
                                          {topic.isCustom && (
                                            <span className="text-xs font-medium text-muted-foreground">
                                              Custom
                                            </span>
                                          )}
                                        </span>
                                      </span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRenamingTopicId(topic.id);
                                        setRenameTopicInput(topic.name);
                                      }}
                                      aria-label={`Rename ${topic.name}`}
                                      title="Rename"
                                      className={`todo-focus mt-1 flex-shrink-0 rounded-md p-1.5 text-muted-foreground transition-smooth hover:text-foreground hover:mix-bg-foreground/[0.05] ${LAB_REVEAL}`}
                                    >
                                      <Icon name="PencilIcon" size={13} />
                                    </button>
                                    <button
                                      type="button"
                                      aria-expanded={isTopExp}
                                      aria-label={`${isTopExp ? 'Hide' : 'Show'} subtopics of ${topic.name}`}
                                      onClick={() =>
                                        setExpandedTopics((prev) => {
                                          const n = new Set(prev);
                                          if (n.has(topic.id)) n.delete(topic.id);
                                          else n.add(topic.id);
                                          return n;
                                        })
                                      }
                                      className="todo-focus mt-1 flex-shrink-0 rounded-md p-1.5 text-muted-foreground transition-smooth hover:text-foreground hover:mix-bg-foreground/[0.05]"
                                    >
                                      <Icon
                                        name={isTopExp ? 'ChevronDownIcon' : 'ChevronRightIcon'}
                                        size={14}
                                      />
                                    </button>
                                  </div>
                                )}

                                {/* Subtopics */}
                                {isTopExp && (
                                  <ul className="mb-1 ml-[2.25rem] mr-2 mt-0.5 space-y-0.5">
                                    {topic.subtopics.map((sub, idx) => {
                                      const isSubAct = selectedSubId === sub.id;
                                      return (
                                        <li key={sub.id}>
                                          <button
                                            type="button"
                                            onClick={() => selectSub(topic.id, sub.id)}
                                            aria-current={isSubAct ? 'page' : undefined}
                                            className="lab-row lab-row-muted min-h-8 py-1.5 text-xs leading-snug"
                                          >
                                            {isSubAct && (
                                              <span aria-hidden="true" className="todo-rail" />
                                            )}
                                            <span
                                              aria-hidden="true"
                                              className="flex-shrink-0 tabular-nums"
                                            >
                                              {(idx + 1).toString().padStart(2, '0')}
                                            </span>
                                            <span className="min-w-0 flex-1 break-words">
                                              {sub.name}
                                            </span>
                                            <DoneMark
                                              lab="dsa"
                                              topicId={topic.id}
                                              subtopicId={sub.id}
                                            />
                                          </button>
                                        </li>
                                      );
                                    })}
                                    {/* Add subtopic */}
                                    <li>
                                      {addingSubTo === topic.id ? (
                                        <div className="mt-1 flex gap-1.5">
                                          <input
                                            autoFocus
                                            value={newSubInput}
                                            onChange={(e) => setNewSubInput(e.target.value)}
                                            onKeyDown={(e) => {
                                              if (e.key === 'Enter') handleAddSub(topic.id);
                                              if (e.key === 'Escape') setAddingSubTo(null);
                                            }}
                                            placeholder="Subtopic name"
                                            aria-label={`New subtopic of ${topic.name}`}
                                            className="todo-input todo-input-quiet min-w-0 flex-1 px-2.5 py-1.5 text-xs"
                                          />
                                          <button
                                            type="button"
                                            onClick={() => handleAddSub(topic.id)}
                                            disabled={!newSubInput.trim()}
                                            className="todo-btn todo-btn-quiet w-8 px-0"
                                            aria-label="Add subtopic"
                                            title="Add subtopic"
                                          >
                                            <Icon name="CheckIcon" size={14} />
                                          </button>
                                        </div>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => setAddingSubTo(topic.id)}
                                          className="lab-row lab-row-muted min-h-8 gap-1.5 py-1.5 text-xs"
                                        >
                                          <Icon name="PlusIcon" size={12} />
                                          Add subtopic
                                        </button>
                                      )}
                                    </li>
                                  </ul>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            </nav>
          )}
        </aside>

        {/* ═══════════════════════ CENTER PANEL ═══════════════════════════ */}
        <main
          ref={mainRef}
          className={`lab-main scrollbar-clean ${currentTopic ? study.pane : ''}`}
          data-night={currentTopic && night.enabled ? 'true' : undefined}
        >
          {lab.isMobile && !focus && (
            <LabMobileBar
              title={contextLabel}
              onTopics={lab.openTopics}
              onCopilot={mode === 'guided' ? lab.openCopilot : undefined}
              onGuide={() => setGuideOpen(true)}
            />
          )}
          {/* Back to the parent screen: a topic goes back to the Wiki Index (or the week plan / organizer it was opened from), a subtopic to its topic */}
          {selectedTopicId !== 'wiki' && currentTopic && (
            <LabBackBar
              href={currentSub ? nav.topicHref : getParam('from') === 'journey' ? '/journey' : nav.wikiHref}
              parentName={currentSub ? currentTopic.name : getParam('from') === 'journey' ? 'My Journey' : wikiParentName}
              currentName={currentSub ? currentSub.name : currentTopic.name}
            />
          )}
          {nav.pending ? (
            <LabScreenLoading />
          ) : organizing ? (
            <WeekOrganizer
              topics={topics}
              weekPlan={weekPlan}
              backHref={organizerBackHref}
              onOpenTopic={selectTopic}
            />
          ) : selectedTopicId === 'wiki' ? (
            <DSAWikiIndex
              grouped={grouped}
              topics={topics}
              weekPlan={weekPlan}
              onSelectTopic={selectTopic}
              onSelectSub={selectSub}
              onBeforeOrganize={rememberOrganizerPlace}
              managementHref={manageHref(DSA_MANAGEMENT)}
              onOpenGuide={() => setGuideOpen(true)}
            />
          ) : !currentTopic ? (
            <div className="flex h-full flex-col items-center justify-center px-8 text-center">
              <Icon name="CodeBracketIcon" size={28} className="mb-3 text-muted-foreground" />
              <h2 className="text-base font-semibold text-foreground">Select a topic</h2>
              <p className="mt-1 max-w-xs text-sm leading-relaxed text-muted-foreground">
                Choose a topic from the sidebar. Its sections are written on demand: open one and
                press Generate.
              </p>
            </div>
          ) : (
            <TopicDetail
              key={`${currentTopic.id}|${currentSub?.id ?? ''}`}
              night={night}
              stage={stage}
              overview={overview}
              scrollOnResume={!overview && stage !== 'understand' && getParam('from') === 'journey'}
              revealSectionId={getParam('section') ?? undefined}
              mode={mode}
              assessment={mode === 'independent' && getParam('assessment') === '1'}
              focus={focus}
              onStage={(id) => updateUrl({ stage: id }, 'replace')}
              onOverview={() => updateUrl({ stage: overview ? stage : 'overview' }, 'replace')}
              onFocus={() => { lab.close(); setFocus((value) => !value); }}
              onMode={(value) => updateUrl({ mode: value === 'guided' ? null : value, assessment: null }, 'replace')}
              savedSectionsReady={savedSectionsReady}
              savedSectionsFailed={savedSectionsFailed}
              retrySavedSections={retrySavedSections}
              onCodeEvidence={(value) => setCoachCode({ topicId: currentTopic.id, text: value })}
              topic={currentTopic}
              subtopic={currentSub}
              sections={sections}
              quiz={quiz}
              week={weekPlan.weekOf(currentTopic.id)}
              prevItem={prevItem}
              nextItem={nextItem}
              onGenerate={generateSection}
              onGenerateWithContext={generateWithContext}
              onNavigate={navigateTo}
              onAddGeneratedSubtopic={handleAddGeneratedSubtopic}
              onOpenGuide={() => setGuideOpen(true)}
            />
          )}
        </main>

        {/* ═══════════════════════ RIGHT COPILOT ══════════════════════════ */}
        <aside
          aria-label="AI Copilot"
          role={lab.isMobile && lab.sheet === 'right' ? 'dialog' : undefined}
          aria-modal={lab.isMobile && lab.sheet === 'right' ? true : undefined}
          data-sheet={lab.sheet === 'right' ? 'open' : 'closed'}
          inert={lab.isMobile && lab.sheet !== 'right' ? true : undefined}
          className="lab-copilot border-l flex flex-col overflow-hidden"
          style={{
            width: rightExpanded ? 300 : 48,
            minWidth: rightExpanded ? 300 : 48,
            flexShrink: 0,
            transition: 'width 220ms cubic-bezier(0.4,0,0.2,1)',
          }}
        >
          {/* Stays mounted while collapsed (hidden), so the conversation survives a collapse. */}
          <div className={rightExpanded ? 'h-full w-[300px] max-md:w-full' : 'hidden'}>
            <LabCopilot
              context={contextLabel}
              journeyContext={currentTopic && mode === 'guided' ? {
                pattern: currentTopic.category,
                stage: STAGES.find((entry) => entry.id === stage)?.title ?? '',
                evidence: [
                  priorMistakes && `Recent unresolved mistakes:\n${priorMistakes}`,
                  coachCode?.topicId === currentTopic.id ? coachCode.text : '',
                ].filter(Boolean).join('\n'),
              } : undefined}
              labType="dsa"
              collapseLabel={lab.isMobile ? 'Close' : 'Collapse'}
              onCollapse={() => collapseRight()}
            />
          </div>
          {!rightExpanded && <LabCopilotRail onOpen={() => setRightOpen(true)} />}
        </aside>
      </div>

      <LabGuideModal
        isOpen={guideOpen}
        onClose={() => setGuideOpen(false)}
        initialLab="dsa"
      />

      {/* Answers confirmDialog() (deleting a plan, removing a week with questions): it is not mounted app-wide. */}
      <ConfirmHost panelClassName="dsa-type" />
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
   TOPIC DETAIL
══════════════════════════════════════════════════════════════════════════ */
/** A page Previous / Next can go to: a topic or one of its subtopics. */
type NavItem = { id: string; label: string; topicId: string; type: 'topic' | 'subtopic' };

/** Thin wrapper that owns the snippet hook for a single section card. */
function SectionSnippetSlot({
  topicId,
  subtopicId,
  sectionId,
}: {
  topicId: string;
  subtopicId: string;
  sectionId: string;
}) {
  const { snippets, loading, error, add, remove, update } = useSnippets(
    'dsa',
    topicId,
    subtopicId,
    sectionId,
    true
  );
  return (
    <SnippetPanel
      snippets={snippets}
      loading={loading}
      error={error}
      onAdd={(title, language, code, shared) => add(title, language, code, shared)}
      onDelete={remove}
      onEdit={(id, title, language, code) => update(id, { title, language, code })}
    />
  );
}

function TopicDetail({
  night,
  stage,
  overview,
  scrollOnResume,
  revealSectionId,
  mode,
  assessment,
  focus,
  onStage,
  onOverview,
  onFocus,
  onMode,
  savedSectionsReady,
  savedSectionsFailed,
  retrySavedSections,
  onCodeEvidence,
  topic,
  subtopic,
  sections: baseSections,
  quiz,
  week,
  prevItem,
  nextItem,
  onGenerate,
  onGenerateWithContext,
  onNavigate,
  onAddGeneratedSubtopic,
  onOpenGuide,
}: {
  night: ReturnType<typeof useTopicNightReading>;
  stage: StageId;
  overview: boolean;
  scrollOnResume: boolean;
  revealSectionId?: string;
  mode: 'guided' | 'independent' | 'interview';
  assessment: boolean;
  focus: boolean;
  onStage: (stage: StageId) => void;
  onOverview: () => void;
  onFocus: () => void;
  onMode: (mode: 'guided' | 'independent' | 'interview') => void;
  savedSectionsReady: boolean;
  savedSectionsFailed: boolean;
  retrySavedSections: () => void;
  onCodeEvidence: (evidence: string) => void;
  topic: DSATopic;
  subtopic: DSATopic['subtopics'][0] | null;
  sections: Record<string, SectionState>;
  quiz: ReturnType<typeof useLabQuiz>;
  week: number | null;
  prevItem: NavItem | null;
  nextItem: NavItem | null;
  onGenerate: (id: string, forceAi?: boolean) => void;
  onGenerateWithContext: (id: string, context: string, mode: ContextMode) => Promise<void>;
  onNavigate: (item: NavItem) => void;
  onAddGeneratedSubtopic: (topicId: string, generated: GeneratedSubtopic) => void;
  onOpenGuide?: () => void;
}) {
  const { hint } = parseBrief(topic.brief);
  const name = subtopic?.name ?? topic.name;
  const courseSchedule =
    !subtopic && !topic.isCustom && ['gr-course-schedule', 'dsa-34'].includes(topic.id);
  const desc = courseSchedule
    ? 'Given a list of prerequisites, can you finish every course? Model the prerequisites as directed edges and look for a cycle.'
    : (subtopic?.brief ?? hint ?? topic.brief);
  const labSettings = useLabSettings('dsa');
  const [promptModalSection, setPromptModalSection] = useState<
    (typeof SECTION_DEFS)[number] | null
  >(null);
  // The quiz isn't a template section: its state comes from the AI quiz, not from `sections`.
  const sections: Record<string, SectionState> = {
    ...baseSections,
    quiz: {
      generated: quiz.questions.length > 0,
      generating: quiz.generating && quiz.questions.length === 0,
      content: '',
      context: '',
      error: quiz.error,
    },
  };
  const { data: journey, update: updateJourney, loaded: journeyLoaded } = useJourney();
  const problemEvidence = journey.evidence[topic.id];
  const bookmarked = journey.savedTopics.includes(topic.id);
  const [previousStage, setPreviousStage] = useState<StageId>(stage);
  useEffect(() => {
    if (!overview) setPreviousStage(stage);
  }, [overview, stage]);
  const subtopicId = subtopic?.id;
  useEffect(() => {
    if (!journeyLoaded || mode !== 'guided' || overview) return;
    const recordVisibleStage = () => {
      if (document.visibilityState !== 'visible') return;
      const at = Date.now();
      updateJourney((current) => ({
        ...current,
        position: { topicId: topic.id, subtopicId, stage, at },
        visits: { ...current.visits, [topic.id]: at },
      }));
    };
    recordVisibleStage();
    document.addEventListener('visibilitychange', recordVisibleStage);
    return () => document.removeEventListener('visibilitychange', recordVisibleStage);
  }, [journeyLoaded, mode, overview, stage, subtopicId, topic.id, updateJourney]);

  const recordQuiz = (question: { q: string }, correct: boolean, assisted: boolean) => {
    const at = Date.now();
    updateJourney((current) =>
      recordQuizAnswer(current, topic.id, question.q, correct, assisted, at)
    );
  };

  const genCount = Object.values(sections).filter((s) => s.generated).length;
  const navCard =
    'todo-focus group flex min-w-0 flex-1 items-center gap-3 rounded-lg border bg-card px-4 py-3 hover:bg-muted';

  return (
    <div className={`lab-container max-w-card ${study.page}`}>
      <TopicStudyHeader
        title={name}
        description={
          mode === 'guided'
            ? desc
            : mode === 'interview'
              ? 'Timed interview practice'
              : 'Independent problem-solving'
        }
        night={night}
        onGuide={onOpenGuide}
        readyCount={genCount}
        sectionCount={mode === 'guided' ? SECTION_DEFS.length : 0}
        metadata={
          <>
            {!assessment && <span>{topic.category}</span>}
            <DifficultyTag difficulty={topic.difficulty} />
            <LcTag brief={topic.brief} />
            <WeekPill week={week} />
            {mode === 'guided' && (
              <Tag>{mastery(problemEvidence, Boolean(journey.visits[topic.id]), false)}</Tag>
            )}
            {topic.isCustom && <Tag>{topic.isShared ? 'Everyone' : 'Only you'}</Tag>}
          </>
        }
        prerequisites={
          mode === 'guided' &&
          topic.prerequisites.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="text-sm text-muted-foreground">Prerequisites</span>
              {topic.prerequisites.map((prerequisite) => (
                <Tag key={prerequisite}>{prerequisite}</Tag>
              ))}
            </div>
          )
        }
        actions={
          <>
            <button
              type="button"
              className={study.quietButton}
              aria-pressed={bookmarked}
              aria-label="Bookmark problem"
              onClick={() =>
                updateJourney((current) => ({
                  ...current,
                  savedTopics: current.savedTopics.includes(topic.id)
                    ? current.savedTopics.filter((id) => id !== topic.id)
                    : [...current.savedTopics, topic.id],
                }))
              }
            >
              <Icon name="BookmarkIcon" size={16} variant={bookmarked ? 'solid' : 'outline'} />
              {bookmarked ? 'Saved' : 'Save problem'}
            </button>
            <Link className={study.quietButton} href="/journey">
              My Journey
            </Link>
            <label className={study.quietSelect} title="Study mode">
              <Icon name="AdjustmentsHorizontalIcon" size={15} className="flex-shrink-0" />
              <select
                aria-label="Study mode"
                className={study.quietSelectControl}
                value={mode}
                onChange={(event) => onMode(event.target.value as typeof mode)}
              >
                <option value="guided">Guided learning</option>
                <option value="independent">Independent practice</option>
                <option value="interview">Mock interview</option>
              </select>
              <Icon
                name="ChevronUpDownIcon"
                size={14}
                className="pointer-events-none absolute right-2.5 flex-shrink-0 opacity-70"
              />
            </label>
            <ProjectSelector className="h-8" />
            <Link
              href={manageHref(DSA_MANAGEMENT, {
                tab: 'topic',
                topic: topic.id,
                sub: subtopic?.id,
              })}
              className="todo-btn todo-btn-secondary relative h-8 w-8 rounded-lg px-0"
              aria-label="Topic management"
              title="Topic management"
            >
              <Icon name="Cog6ToothIcon" size={16} />
              {labSettings.hasTopicSettings(topic.id) && (
                <>
                  <span
                    aria-hidden="true"
                    className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary"
                  />
                  <span className="sr-only">(has topic settings)</span>
                </>
              )}
            </Link>
            <div className="ml-auto">
              <CompleteButton
                lab="dsa"
                topicId={topic.id}
                subtopicId={subtopic?.id ?? ''}
                className="h-8"
              />
            </div>
          </>
        }
      />

      {/* ── Video-based lab content (from YouTube generator) ── */}
      {mode === 'guided' && subtopic?.content && (
        <div className="lab-card p-4 sm:p-[1.25rem]">
          <div className="mb-2 flex items-center justify-between gap-3">
            <p className="dsa-caption text-muted-foreground">Video-based lab</p>
            {subtopic.sourceUrl && (
              <a
                href={subtopic.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="todo-focus flex items-center gap-1 rounded text-xs font-medium lab-ink hover:underline"
              >
                <Icon name="PlayCircleIcon" size={14} />
                Watch source video
              </a>
            )}
          </div>
          <MarkdownLite content={subtopic.content} />
        </div>
      )}

      {mode !== 'guided' ? (
        <ProblemPractice
          key={`${topic.id}:${mode}:${assessment}`}
          topic={topic}
          mode={mode}
          assessment={assessment}
          update={updateJourney}
          onEvidence={onCodeEvidence}
        />
      ) : (
        <div className="space-y-[1.5rem]">
          {savedSectionsFailed && (
            <div className={journeyStyles.lessonAlert} role="alert">
              Saved lesson content could not load.
              <button type="button" className={journeyStyles.button} onClick={retrySavedSections}>
                Retry loading
              </button>
            </div>
          )}

          {topic.id === 'tp-container-most-water' && (
            <AlgorithmVisualizer initial="container" fixed />
          )}

          {/* ── Content outline (quick-jump across all 13 sections) ── */}
          <nav aria-labelledby="dsa-content-outline" className="lab-card-muted p-4 sm:p-[1.25rem]">
            <p id="dsa-content-outline" className="dsa-caption mb-3 text-muted-foreground">
              Content outline
            </p>
            <ol className="grid grid-cols-[repeat(auto-fill,minmax(min(10rem,100%),1fr))] gap-1">
              {SECTION_DEFS.map((def) => {
                const s = sections[def.id];
                return (
                  <li key={def.id}>
                    <a
                      href={`#sec-${def.id}`}
                      onClick={jumpToAnchor}
                      title={def.label}
                      data-semantic={s?.generated ? 'done' : undefined}
                      className={`todo-focus flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs leading-snug transition-smooth ${s?.generated ? 'text-success mix-bg-success/10 hover:mix-bg-success/[0.16]' : 'text-muted-foreground hover:text-foreground hover:mix-bg-foreground/[0.05]'}`}
                    >
                      <span
                        aria-hidden="true"
                        className={`h-1.5 w-1.5 flex-shrink-0 rounded-full ${s?.generated ? 'bg-success' : s?.generating ? 'bg-primary motion-safe:animate-pulse' : 'mix-bg-muted-foreground/30'}`}
                      />
                      <span className="min-w-0 break-words leading-snug">{def.label}</span>
                      {s?.generated && <span className="sr-only">(generated)</span>}
                    </a>
                  </li>
                );
              })}
            </ol>
          </nav>

          {/* ── Generate Questions ── */}
          <GenerateQuestionsPanel
            topicName={topic.name}
            subtopicName={subtopic?.name}
            labName="dsa"
            accentVar="--lab-accent"
            onAddSubtopic={(generated) => onAddGeneratedSubtopic(topic.id, generated)}
          />

          {/* ── Guided Practice ── */}
          <GuidedPracticeCard lab="dsa" topicId={topic.id} subtopicId={subtopic?.id ?? ''} name={name} />

          {/* ── Videos, Links & Notes ── */}
          <LabPageVideos lab="dsa" topic={topic} subtopic={subtopic ?? null} />

          {/* ── All 13 On-demand sections ── */}
          <div className="space-y-4">
            {SECTION_DEFS.map((def) => {
              const s = sections[def.id] ?? {
                generated: false,
                generating: false,
                content: '',
                context: '',
                error: null,
              };
              return (
                <div key={def.id} id={`sec-${def.id}`} className="scroll-mt-[4.5rem]">
                  <OnDemandSection
                    icon={def.icon}
                    title={def.label}
                    subtitle={def.subtitle}
                    content={s.content}
                    isGenerated={s.generated}
                    isGenerating={s.generating}
                    onGenerate={def.id === 'quiz' ? quiz.generateFirst : () => onGenerate(def.id)}
                    onGenerateWithContext={
                      def.id === 'quiz'
                        ? undefined
                        : (context, mode) => onGenerateWithContext(def.id, context, mode)
                    }
                    onOpenPromptSettings={
                      def.id === 'quiz' ? undefined : () => setPromptModalSection(def)
                    }
                    savedContext={s.context}
                    customised={labSettings.isCustomised(def.id)}
                    allowEmptyRegenerate={
                      def.id !== 'quiz' && !!(def.guidance || DSA_DEFAULT_GUIDANCE[def.id])
                    }
                    projectSave={
                      def.id === 'quiz'
                        ? undefined
                        : sectionSaveInfo({
                            lab: 'dsa',
                            topic,
                            subtopic,
                            sectionId: def.id,
                            sectionLabel: def.label,
                            state: s,
                          })
                    }
                    renderContent={
                      def.id === 'approaches'
                        ? (c) => <ApproachTabs content={c} />
                        : def.id === 'references'
                          ? (c) => <ResourceCards content={c} />
                          : undefined
                    }
                    snippetSlot={
                      def.id === 'approaches' || def.id === 'implementation' ? (
                        <SectionSnippetSlot
                          topicId={topic.id}
                          subtopicId={subtopic?.id ?? ''}
                          sectionId={def.id}
                        />
                      ) : undefined
                    }
                    error={s.error}
                  >
                    {def.id === 'quiz' && s.generated ? (
                      <QuizCarousel
                        key={`${topic.id}|${subtopic?.id ?? ''}`}
                        questions={quiz.questions}
                        hasMore={true}
                        generateMore={quiz.generate}
                        onAnswer={recordQuiz}
                        lab="dsa"
                        topicName={subtopic?.name ?? topic.name}
                      />
                    ) : undefined}
                  </OnDemandSection>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Mark as complete (again, at the end of the page) ── */}
      <div className="flex justify-center pt-2">
        <CompleteButton lab="dsa" topicId={topic.id} subtopicId={subtopic?.id ?? ''} size="lg" />
      </div>

      {/* ── Prev / Next navigation ── */}
      <nav
        aria-label="Previous and next page"
        className="flex items-stretch justify-between gap-3 border-t pt-[1.5rem]"
      >
        {prevItem ? (
          <button
            type="button"
            onClick={() => onNavigate(prevItem)}
            className={`${navCard} text-left`}
          >
            <Icon
              name="ArrowLeftIcon"
              size={16}
              className="flex-shrink-0 text-muted-foreground transition-colors group-hover:lab-ink"
            />
            <span className="min-w-0 flex-1">
              <span className="dsa-caption block text-muted-foreground">Previous</span>
              <span className="mt-0.5 block break-words text-sm font-medium leading-snug text-foreground">
                {prevItem.label}
              </span>
            </span>
          </button>
        ) : (
          <span className="flex-1" />
        )}
        {nextItem ? (
          <button
            type="button"
            onClick={() => onNavigate(nextItem)}
            className={`${navCard} justify-end text-right`}
          >
            <span className="min-w-0 flex-1">
              <span className="dsa-caption block text-muted-foreground">Next</span>
              <span className="mt-0.5 block break-words text-sm font-medium leading-snug text-foreground">
                {nextItem.label}
              </span>
            </span>
            <Icon
              name="ArrowRightIcon"
              size={16}
              className="flex-shrink-0 text-muted-foreground transition-colors group-hover:lab-ink"
            />
          </button>
        ) : (
          <span className="flex-1" />
        )}
      </nav>

      {promptModalSection && (
        <SectionPromptModal
          lab="dsa"
          section={promptModalSection}
          currentSettings={labSettings.get(promptModalSection.id)}
          labWideSettings={labSettings.labWide}
          topicSettings={labSettings.topic(topic.id)}
          currentTopic={{ name: topic.name, brief: desc, subtopicName: subtopic?.name }}
          isOpen={true}
          onClose={() => setPromptModalSection(null)}
          onSave={async (vals) => {
            await labSettings.save(promptModalSection.id, vals);
          }}
          onSaveAndGenerate={async (vals) => {
            await labSettings.save(promptModalSection.id, vals);
            await onGenerateWithContext(promptModalSection.id, vals.context || '', 'regenerate');
          }}
        />
      )}
    </div>
  );
}
