'use client';

import { useState, useCallback, useEffect, useRef, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import Header from '@/components/common/Header';
import Icon from '@/components/ui/AppIcon';
import Modal from '@/components/ui/Modal';
import ConfirmHost from '@/components/ui/ConfirmHost';
import { useDistractionShortcutLabel } from '@/modules/ai-todo/shared/useDistractionShortcutLabel';
import TodoCopilot from '@/modules/ai-todo/tasks/TodoCopilot';
import TabSwitcher, { TodoTab } from '@/modules/ai-todo/shared/TabSwitcher';
import QuickDaily from '@/modules/ai-todo/quick/QuickDaily';
import RoutinesView from '@/modules/ai-todo/routines/RoutinesView';
import SmartTodo from '@/modules/ai-todo/tasks/SmartTodo';
import PlanProject from '@/modules/ai-todo/projects/PlanProject';
import Goals from '@/modules/ai-todo/goals/Goals';
import AssistantView from '@/modules/ai-todo/schedule/assistant/AssistantView';
import TodayView from '@/modules/ai-todo/today/TodayView';
import VoiceCapture from '@/modules/ai-todo/capture/VoiceCapture';
import { todoService } from '@/lib/services/todoService';

const VALID_TABS: TodoTab[] = ['today', 'quick', 'routines', 'smart', 'plan', 'goals', 'schedule'];

function TodoPageInner() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const rawTab = searchParams.get('tab') as TodoTab | null;
  const activeTab: TodoTab = rawTab && VALID_TABS.includes(rawTab) ? rawTab : 'today';

  const setActiveTab = useCallback((tab: TodoTab) => {
    // A section opens at its own top: the sub-view params of the section you are leaving (view=...) must not
    // follow you into the next one. Clicking the tab you are already on only does something if you are
    // deeper inside it (then it takes you back to its top).
    if (tab === activeTab && !searchParams.has('view') && !searchParams.has('project')) return;
    router.push(`/ai-todo?tab=${tab}`);
  }, [router, activeTab, searchParams]);

  const [model, setModel] = useState<'ollama' | 'gemini'>('gemini');
  // The mic button (every tab on phones; the other tabs on desktop, where Today has the capture card in view) opens a
  // sheet that starts listening at once. The home-screen shortcut "Speak a task" lands here with ?capture=voice.
  const [voiceSheetOpen, setVoiceSheetOpen] = useState(false);
  const captureParam = searchParams.get('capture');
  useEffect(() => {
    if (captureParam === 'voice') setVoiceSheetOpen(true);
  }, [captureParam]);
  const closeVoiceSheet = useCallback(() => {
    setVoiceSheetOpen(false);
    if (captureParam) {
      const params = new URLSearchParams(searchParams.toString());
      params.delete('capture');
      router.replace(`/ai-todo?${params.toString()}`, { scroll: false });
    }
  }, [captureParam, router, searchParams]);
  // lg and up: the Copilot is a column that can be collapsed. Below lg it is a drawer opened from the header button.
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [copilotSheetOpen, setCopilotSheetOpen] = useState(false);
  const [isDesktop, setIsDesktop] = useState(true);
  const copilotRef = useRef<HTMLElement>(null);
  const copilotTriggerRef = useRef<HTMLButtonElement>(null);
  const inboxTriggerRef = useRef<HTMLButtonElement>(null);
  const capturePanelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const query = window.matchMedia('(min-width: 1024px)');
    const sync = () => setIsDesktop(query.matches);
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);

  // Growing into a desktop width turns the drawer into the column: don't leave it "open" behind the scenes.
  useEffect(() => {
    if (isDesktop) setCopilotSheetOpen(false);
  }, [isDesktop]);

  const closeCopilotSheet = useCallback(() => {
    setCopilotSheetOpen(false);
    // The page behind is `inert` until this render commits, and an inert button can't take focus: hand it back a frame later.
    requestAnimationFrame(() => copilotTriggerRef.current?.focus({ preventScroll: true }));
  }, []);

  // Drawer open: into the question box; Escape closes it (unless a dialog is on top, which takes the Escape itself).
  useEffect(() => {
    if (!copilotSheetOpen) return;
    const frame = requestAnimationFrame(() => copilotRef.current?.querySelector<HTMLInputElement>('input[aria-label]')?.focus({ preventScroll: true }));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('[data-modal-root]')) closeCopilotSheet();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('keydown', onKey);
    };
  }, [copilotSheetOpen, closeCopilotSheet]);

  // Distraction Inbox states (Feature 6)
  const [captureOpen, setCaptureOpen] = useState(false);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [inboxItems, setInboxItems] = useState<any[]>([]);
  const [captureText, setCaptureText] = useState('');
  const [captureSaving, setCaptureSaving] = useState(false);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [convertError, setConvertError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const loadInbox = useCallback(async () => {
    const items = await todoService.getInboxItems();
    setInboxItems(items || []);
  }, []);

  useEffect(() => {
    loadInbox();
  }, [loadInbox]);

  const shortcutLabel = useDistractionShortcutLabel();

  // Closing the capture panel from inside it (Esc, Cancel, a saved thought) hands focus back to the header button.
  const closeCapture = useCallback((returnFocus = true) => {
    setCaptureOpen(false);
    if (returnFocus) requestAnimationFrame(() => inboxTriggerRef.current?.focus({ preventScroll: true }));
  }, []);

  // A click anywhere else dismisses the panel (what you typed stays, so reopening it loses nothing).
  useEffect(() => {
    if (!captureOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target || capturePanelRef.current?.contains(target) || inboxTriggerRef.current?.contains(target)) return;
      setCaptureOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [captureOpen]);

  // Hotkey listener: Alt/Option + D
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!(e.altKey || e.metaKey) || e.ctrlKey || e.shiftKey || e.repeat || e.isComposing) return;
      // Match the physical key: on macOS, Option+D types "∂", so `e.key === 'd'` never matched there.
      const isD = e.code === 'KeyD' || e.key.toLowerCase() === 'd' || e.key === '∂';
      if (!isD) return;
      // Not while a dialog is open — the capture popover would open behind it.
      if (document.querySelector('[data-modal-root]')) return;
      e.preventDefault();
      setCaptureOpen(prev => !prev);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <>
      <Header />
      <ConfirmHost />
      <div className="h-app-screen overflow-hidden bg-background pt-[60px] text-foreground">
        {/* .todo-shell + data-copilot let the floating buttons stay clear of the Copilot panel */}
        <div className="todo-shell flex h-full" data-copilot={copilotOpen ? 'open' : 'collapsed'}>
          {/* Main content area. A real <main>: the one landmark screen-reader users jump to, and it keeps this page's own
              <header> from being read as a second site banner. */}
          <main id="todo-main" className="flex-1 min-w-0 overflow-y-auto scrollbar-clean" inert={copilotSheetOpen && !isDesktop ? true : undefined}>
            {/* The task list is hundreds of tab stops long and the Copilot column comes after it in the page: this is the
                way across. Hidden until it has keyboard focus (see .todo-skip-link). */}
            {isDesktop && copilotOpen && (
              <button
                type="button"
                className="todo-skip-link"
                onClick={() => copilotRef.current?.querySelector<HTMLInputElement>('input[aria-label]')?.focus()}
              >
                Skip to Task Copilot
              </button>
            )}
            {/* pb-[7rem]: room for the floating mic. The Assistant has no mic and its message box must reach the bottom. */}
            <div
              className={`max-w-[1440px] mx-auto px-4 sm:px-[2rem] lg:pl-[2.5rem] lg:pr-[3.5rem] pt-[1rem] sm:pt-[1.5rem] ${activeTab === 'schedule' ? 'pb-0' : 'pb-[7rem]'}`}
            >
              {/* Page header: a title and one quiet line — no tile, no tagline, no wash behind it. */}
              <header className="relative mb-[1rem] flex items-center justify-between gap-3 sm:items-start">
                <div className="relative min-w-0">
                  <h1 className="font-heading text-[2rem] font-semibold leading-[1.1] tracking-[-0.026em] text-foreground sm:text-2xl sm:leading-tight">AI To-Do</h1>
                  {/* Phones: the large title carries the page; the tagline would wrap beside the buttons. */}
                  <p className="mt-1 hidden text-sm text-muted-foreground sm:block">
                    Your tasks, routines and plans in one workspace.
                  </p>
                </div>
                <div className="relative flex shrink-0 items-center gap-2 sm:mt-1">
                  <Link href="/ai-todo/connect" className="todo-btn todo-btn-quiet h-9 shrink-0" title="AI access and connected assistants" aria-label="AI access and connected assistants">
                    <Icon name="LinkIcon" size={16} /><span className="hidden sm:inline">AI access</span>
                  </Link>
                  {/* Distraction inbox: a header control rather than a floating button, so nothing ever sits on top of a
                      task row. Alt/Option+D opens the same panel from anywhere on the page. */}
                  <button
                    ref={inboxTriggerRef}
                    type="button"
                    onClick={() => { setCaptureOpen(prev => !prev); setCaptureError(null); }}
                    className="todo-btn todo-btn-quiet relative h-9 w-9 shrink-0 px-0"
                    title={`Capture a distraction (${shortcutLabel})`}
                    aria-label={`Capture a distraction (${shortcutLabel})${inboxItems.length ? `, ${inboxItems.length} in inbox` : ''}`}
                    aria-haspopup="dialog"
                    aria-expanded={captureOpen}
                  >
                    <Icon name="InboxArrowDownIcon" size={16} />
                    {inboxItems.length > 0 && (
                      <span className="absolute -right-1.5 -top-1.5 flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full bg-warning px-1 text-xs font-bold leading-none text-warning-foreground" aria-hidden="true">
                        {inboxItems.length}
                      </span>
                    )}
                  </button>
                  {/* Below lg the Copilot is not a column: it opens as a drawer from here */}
                  <button
                    ref={copilotTriggerRef}
                    type="button"
                    onClick={() => setCopilotSheetOpen(true)}
                    aria-haspopup="dialog"
                    aria-expanded={copilotSheetOpen}
                    className="todo-btn todo-btn-quiet relative shrink-0 lg:hidden"
                  >
                    <Icon name="SparklesIcon" size={14} variant="solid" className="text-primary" />
                    Copilot
                  </button>
                </div>
              </header>

              {/* Tab Switcher */}
              <div className="mb-[1.25rem] sm:mb-[1.5rem]">
                <TabSwitcher activeTab={activeTab} onTabChange={setActiveTab} />
              </div>

              {/* Tab Content */}
              {activeTab === 'today' && (
                <TodayView model={model} />
              )}

              {activeTab === 'quick' && (
                <QuickDaily model={model} />
              )}

              {activeTab === 'routines' && (
                <RoutinesView />
              )}

              {activeTab === 'smart' && (
                <SmartTodo key={refreshKey} model={model} />
              )}

              {activeTab === 'plan' && (
                <PlanProject model={model} />
              )}

              {activeTab === 'goals' && (
                <Goals model={model} />
              )}

              {activeTab === 'schedule' && (
                <AssistantView />
              )}
            </div>
          </main>

          {/* Reopen button: the slim strip the column collapses to (lg and up; below that the header button opens the drawer) */}
          {!copilotOpen && (
            <button
              onClick={() => setCopilotOpen(true)}
              className="todo-focus hidden lg:flex flex-shrink-0 w-[48px] h-full border-l mix-border-foreground/10 flex-col items-center pt-4 gap-3 text-muted-foreground hover:mix-bg-foreground/[0.05] hover:text-foreground transition-smooth"
              title="Open Copilot"
              aria-label="Open Task Copilot"
            >
              <Icon name="SparklesIcon" size={16} variant="solid" className="text-primary" />
              <span className="text-xs font-medium writing-mode-vertical" style={{ writingMode: 'vertical-rl' }}>
                Copilot
              </span>
            </button>
          )}

          {/* Copilot: one element for both presentations, so the conversation survives a collapse or a resize. It stays
              mounted while collapsed (hidden by CSS); the column and the drawer are styled in tailwind.css (.todo-copilot). */}
          <aside
            ref={copilotRef}
            className="todo-copilot"
            data-desktop={copilotOpen ? 'open' : 'collapsed'}
            data-sheet={copilotSheetOpen ? 'open' : 'closed'}
            aria-label="Task Copilot"
            {...(!isDesktop && copilotSheetOpen ? { role: 'dialog', 'aria-modal': true } : {})}
          >
            <TodoCopilot
              model={model}
              onModelChange={setModel}
              onCollapse={isDesktop ? () => setCopilotOpen(false) : closeCopilotSheet}
              collapseLabel={isDesktop ? 'Collapse' : 'Close'}
            />
          </aside>
          {copilotSheetOpen && !isDesktop && <div className="todo-copilot-backdrop" onClick={closeCopilotSheet} aria-hidden="true" />}

          {/* Distraction capture panel (Alt/Option+D, or the inbox button in the page header). Fixed, so it opens in view
              wherever the list is scrolled to; inside .todo-shell so it keeps clear of the Copilot column. */}
          {captureOpen && (
            <div
              ref={capturePanelRef}
              className="todo-capture-popover todo-popover p-4 animate-fade-in"
              role="dialog"
              aria-label="Capture distraction"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                  <Icon name="InboxArrowDownIcon" size={14} className="text-muted-foreground" aria-hidden="true" />
                  <span>Capture a distraction</span>
                  <span className="text-xs font-normal text-muted-foreground">({shortcutLabel})</span>
                </span>
                <button
                  type="button"
                  onClick={() => { setInboxOpen(true); closeCapture(false); }}
                  className="todo-focus rounded text-xs font-semibold text-primary hover:underline"
                >
                  View inbox ({inboxItems.length})
                </button>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!captureText.trim() || captureSaving) return;
                  setCaptureSaving(true);
                  setCaptureError(null);
                  const item = await todoService.createInboxItem(captureText.trim());
                  setCaptureSaving(false);
                  if (!item) {
                    // Keep the text so the thought isn't lost.
                    setCaptureError("Couldn't save to your inbox. Please try again.");
                    return;
                  }
                  setCaptureText('');
                  closeCapture();
                  loadInbox();
                }}
              >
                <input
                  type="text"
                  autoFocus
                  value={captureText}
                  onChange={e => setCaptureText(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Escape') closeCapture(); }}
                  placeholder="e.g. read css grid blog post..."
                  aria-label="Distraction to capture"
                  aria-invalid={captureError ? true : undefined}
                  aria-describedby={captureError ? 'todo-capture-error' : undefined}
                  className="todo-input px-3 py-2 text-sm"
                />
                {captureError && (
                  <p id="todo-capture-error" role="alert" className="mt-2 text-xs text-error">{captureError}</p>
                )}
                <div className="mt-3 flex justify-end gap-2">
                  <button type="button" onClick={() => closeCapture()} className="todo-btn todo-btn-ghost">
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!captureText.trim() || captureSaving}
                    className="todo-btn todo-btn-primary"
                  >
                    {captureSaving ? 'Saving…' : 'Capture'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>

      {/* Speak a task from anywhere in the To-Do: the floating mic and its sheet. Not on the Assistant tab, which has its
          own voice (and its message box sits where the button would). */}
      {activeTab !== 'schedule' && (
        <button
          type="button"
          onClick={() => setVoiceSheetOpen(true)}
          className={`vc-fab ${activeTab === 'today' ? 'vc-fab-today lg:hidden' : ''}`}
          aria-label="Speak a task"
          title="Speak a task (Alt/Option + N on Today)"
        >
          <Icon name="MicrophoneIcon" size={24} />
        </button>
      )}
      <Modal
        isOpen={voiceSheetOpen}
        onClose={closeVoiceSheet}
        label="Speak a task"
        backdropClassName="bg-black/45 backdrop-blur-sm"
        overlayClassName="flex items-end justify-center sm:items-center"
        className="vc-sheet"
      >
        <div className="ios-sheet-grabber -mt-2 sm:hidden" data-sheet-grabber="" aria-hidden="true">
          <span />
        </div>
        <div className="ios-sheet-head mb-2 px-0 pb-0">
          <p className="ios-sheet-title">Speak a task</p>
          <button type="button" onClick={closeVoiceSheet} className="todo-btn todo-btn-ghost h-9 w-9 px-0" aria-label="Close">
            <Icon name="XMarkIcon" size={18} />
          </button>
        </div>
        <VoiceCapture model={model} compact listenOnMount onDone={closeVoiceSheet} />
        <p className="mt-3 text-center text-xs text-muted-foreground">
          Try “Remind me to call Priya tomorrow at 5” or “Pay rent on Friday, urgent”.
        </p>
      </Modal>

      {/* Conversion Drawer (Inbox slide-over) */}
      <Modal
        isOpen={inboxOpen}
        onClose={() => setInboxOpen(false)}
        labelledBy="todo-inbox-title"
        backdropClassName="bg-black/40 backdrop-blur-sm"
        overlayClassName="flex justify-end"
        className="w-full sm:w-[400px] bg-card border-l border-border h-full flex flex-col shadow-2xl"
      >
        {/* Header */}
        <div className="p-4 border-b border-border flex items-center justify-between mix-bg-muted/30">
          <div className="flex items-center gap-2">
            <Icon name="InboxIcon" size={18} className="text-muted-foreground" variant="solid" />
            <span id="todo-inbox-title" className="font-heading text-sm font-semibold text-foreground">Distraction Inbox</span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 font-bold">
              {inboxItems.length} Unprocessed
            </span>
          </div>
          <button
            onClick={() => setInboxOpen(false)}
            className="todo-btn todo-btn-ghost p-1"
            aria-label="Close inbox"
          >
            <Icon name="XMarkIcon" size={16} />
          </button>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 scrollbar-clean">
          {convertError && (
            <div role="alert" className="todo-alert todo-alert-error">
              <Icon name="ExclamationTriangleIcon" size={14} className="mt-px shrink-0" />
              <p className="flex-1 leading-relaxed">{convertError}</p>
            </div>
          )}
          {inboxItems.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-10 text-center text-muted-foreground">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-muted">
                <Icon name="InboxIcon" size={20} />
              </span>
              <p className="text-xs">Your distraction inbox is empty.</p>
            </div>
          ) : (
            inboxItems.map(item => (
              <div key={item.id} className="p-3 border border-border rounded-lg mix-bg-muted/20 space-y-2.5">
                <p className="text-xs text-foreground font-medium leading-relaxed">{item.content}</p>
                <div className="flex items-center gap-2">
                  <button
                    onClick={async () => {
                      setConvertError(null);
                      try {
                        await todoService.createTaskStrict({
                          title: item.content,
                          priority: 'p3',
                          status: 'backlog',
                          context: 'Converted from Distraction Inbox'
                        });
                      } catch (err) {
                        // Inbox item is kept, so nothing is lost.
                        setConvertError(err instanceof Error ? err.message : "Couldn't convert it to a task.");
                        return;
                      }
                      await todoService.deleteInboxItem(item.id);
                      loadInbox();
                      setRefreshKey(prev => prev + 1);
                    }}
                    className="todo-btn todo-btn-active border flex-1 py-1 text-xs"
                  >
                    <Icon name="BoltIcon" size={12} />
                    Quick Task
                  </button>
                  <button
                    onClick={async () => {
                      await todoService.deleteInboxItem(item.id);
                      loadInbox();
                    }}
                    className="todo-btn todo-btn-secondary py-1 text-xs hover:text-error"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-border mix-bg-muted/20 text-center">
          <p className="text-xs text-muted-foreground">
            Convert distractions to tasks to schedule them, or dismiss them to clear your mind.
          </p>
        </div>
      </Modal>
    </>
  );
}

export default function TodoPage() {
  return (
    <Suspense fallback={null}>
      <TodoPageInner />
    </Suspense>
  );
}
