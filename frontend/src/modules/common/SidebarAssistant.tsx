'use client';

import { useEffect, useImperativeHandle, useRef, useState, type FormEvent, type Ref } from 'react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import Icon from '@/components/ui/AppIcon';
import Modal from '@/components/ui/Modal';
import { useAssistant } from '@/modules/ai-todo/schedule/assistant/useAssistant';
import {
  useVoiceConversation,
  type VoicePhase,
} from '@/modules/ai-todo/schedule/assistant/useVoiceConversation';
import { DEFAULT_VOICE, Speaker, textToSay } from '@/modules/ai-todo/schedule/assistant/voice';
import styles from './SidebarAssistant.module.css';

const AssistantThread = dynamic(
  () => import('@/modules/ai-todo/schedule/assistant/AssistantThread')
);

const PROMPTS = [
  'What should I do today?',
  'What’s overdue?',
  'Add a to-do to review my notes tomorrow',
];

const CALL_STATE: Record<VoicePhase, { label: string; action: string; icon: string }> = {
  off: { label: 'Starting call…', action: 'Start talking', icon: 'MicrophoneIcon' },
  listening: { label: 'Listening…', action: 'Finish speaking', icon: 'CheckIcon' },
  transcribing: {
    label: 'Transcribing…',
    action: 'Waiting for the transcript',
    icon: 'EllipsisHorizontalIcon',
  },
  thinking: {
    label: 'Checking your workspace…',
    action: 'Waiting for Hammy',
    icon: 'EllipsisHorizontalIcon',
  },
  speaking: { label: 'Hammy is speaking', action: 'Interrupt Hammy', icon: 'StopIcon' },
  paused: { label: 'Mic paused', action: 'Resume microphone', icon: 'MicrophoneIcon' },
  error: { label: 'Call paused', action: 'Try the microphone again', icon: 'MicrophoneIcon' },
};

export function HammyAvatar({ size }: { size: number }) {
  return <Image src="/assistant/hammy.webp" alt="" width={size} height={size} unoptimized />;
}

export interface SidebarAssistantHandle {
  call: () => void;
}

export default function SidebarAssistant({
  ref,
  onNavigate,
}: {
  ref: Ref<SidebarAssistantHandle>;
  onNavigate: () => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'call' | 'text'>('call');
  const [draft, setDraft] = useState('');
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [playbackError, setPlaybackError] = useState('');
  const [taskDraft, setTaskDraft] = useState('');
  const [speaker] = useState(() => new Speaker());
  const assistant = useAssistant('sidebar', open);
  const { timeline, busy, send } = assistant;
  const portrait = useRef<HTMLDivElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const convo = useVoiceConversation({
    send,
    settings: DEFAULT_VOICE,
    // Prefer the browser's live speech recognizer; use server transcription only as a fallback.
    provider: undefined,
    preferBrowser: true,
    player: speaker,
    onLevel: (level) => portrait.current?.style.setProperty('--mic-level', level.toFixed(3)),
  });
  const endVoice = convo.close;

  const call = () => {
    setSpeakingId(null);
    setPlaybackError('');
    setOpen(true);
    setMode('call');
    if (!busy) {
      speaker.preparePlayback();
      convo.open();
    }
  };

  useImperativeHandle(ref, () => ({ call }));

  const close = () => {
    convo.close();
    speaker.releasePlayback();
    setSpeakingId(null);
    setOpen(false);
  };

  const showText = () => {
    convo.close();
    setSpeakingId(null);
    setMode('text');
  };

  const followLink = () => {
    close();
    onNavigate();
  };

  const openSchedule = (id: number, runId?: number) => {
    followLink();
    const params = new URLSearchParams({ tab: 'schedule', schedule: String(id) });
    if (runId) params.set('run', String(runId));
    router.push(`/ai-todo?${params}`);
  };

  useEffect(() => {
    if (!open || mode !== 'text') return;
    input.current?.focus({ preventScroll: true });
  }, [open, mode]);

  useEffect(() => {
    if (!open) return;
    const onVisibility = () => {
      if (!document.hidden) return;
      endVoice();
      speaker.releasePlayback();
      setSpeakingId(null);
      setMode('text');
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      speaker.releasePlayback();
    };
  }, [endVoice, open, speaker]);

  useEffect(() => {
    const viewport = window.visualViewport;
    const overlay = scroll.current?.closest<HTMLElement>('[data-modal-root]');
    if (!open || !viewport || !overlay) return;
    const fitViewport = () => {
      if (viewport.scale > 1.05) {
        overlay.style.removeProperty('--hammy-visible-top');
        overlay.style.removeProperty('--hammy-visible-height');
        return;
      }
      overlay.style.setProperty('--hammy-visible-top', `${viewport.offsetTop}px`);
      overlay.style.setProperty('--hammy-visible-height', `${viewport.height}px`);
    };
    fitViewport();
    viewport.addEventListener('resize', fitViewport);
    viewport.addEventListener('scroll', fitViewport);
    return () => {
      viewport.removeEventListener('resize', fitViewport);
      viewport.removeEventListener('scroll', fitViewport);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const el = scroll.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [open, mode, timeline, busy]);

  const suggest = (text: string) => {
    setDraft(text);
    input.current?.focus({ preventScroll: true });
  };

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (!draft.trim() || busy) return;
    speaker.stop();
    setSpeakingId(null);
    void send(draft);
    setDraft('');
  };

  const submitCallTask = (event?: FormEvent) => {
    event?.preventDefault();
    const title = taskDraft.trim();
    if (!title || busy) return;
    setTaskDraft('');
    // Pause capture while the task is saved, then resume the same call.
    convo.pause();
    void send(`Add a task: ${title}`).finally(() => {
      if (open && mode === 'call') convo.tap();
    });
  };

  const readAloud = (id: string, text: string) => {
    if (speakingId === id) {
      speaker.stop();
      setSpeakingId(null);
      return;
    }
    if (mode === 'call') showText();
    speaker.preparePlayback();
    setSpeakingId(id);
    setPlaybackError('');
    void speaker
      .speak(textToSay(text, undefined, 5000), DEFAULT_VOICE, 'deepgram')
      .catch(() => setPlaybackError('Couldn’t play the reply. Try again.'))
      .finally(() => setSpeakingId((current) => (current === id ? null : current)));
  };

  const phase = busy && (convo.phase === 'off' || convo.phase === 'paused') ? 'thinking' : convo.phase;
  const status = phase === 'off' ? CALL_STATE.paused : CALL_STATE[phase];
  const caption = phase === 'listening' ? convo.caption : phase === 'error' ? convo.error : '';
  const inCall = mode === 'call';
  const emptyContent = inCall ? null : (
    <div className={styles.suggestions}>
      <p>Ask about your tasks, projects, and goals.</p>
      {PROMPTS.map((prompt) => (
        <button key={prompt} type="button" onClick={() => suggest(prompt)}>
          {prompt}
        </button>
      ))}
    </div>
  );

  return (
    <Modal
      isOpen={open}
      onClose={close}
      labelledBy="hammy-assistant-title"
      overlayClassName={`flex items-center justify-center p-4 ${styles.overlay}`}
      backdropClassName="bg-black/55"
      className={`flex ${styles.panel} ${inCall && !timeline.length && !busy ? styles.callOnly : ''}`}
    >
      <header className={styles.header}>
        <div className={styles.identity}>
          <span className={styles.badge}>
            <HammyAvatar size={34} />
          </span>
          <div>
            <h2 id="hammy-assistant-title">Hammy</h2>
            <p>To-Do assistant</p>
          </div>
        </div>
        <div className={styles.modes} role="group" aria-label="Conversation mode">
          <button
            type="button"
            aria-pressed={inCall}
            onClick={() => {
              if (!inCall) call();
            }}
            disabled={busy && !inCall}
          >
            <Icon name="PhoneIcon" size={15} /> Call
          </button>
          <button
            type="button"
            aria-pressed={!inCall}
            onClick={() => {
              if (inCall) showText();
            }}
          >
            <Icon name="ChatBubbleLeftIcon" size={15} /> Text
          </button>
        </div>
        <button type="button" className={styles.close} aria-label="Close Hammy" onClick={close}>
          <Icon name="XMarkIcon" size={20} />
        </button>
      </header>

      {inCall && (
        <section className={styles.call} aria-label="Hammy call" data-phase={phase}>
          <div ref={portrait} className={styles.portrait} aria-hidden="true">
            <HammyAvatar size={112} />
          </div>
          <p className={styles.status} role="status">
            {status.label}
          </p>
          <p className={styles.caption} role={phase === 'error' ? 'alert' : undefined}>
            {caption || (phase === 'listening' ? 'Try asking “What should I do today?”' : '')}
          </p>
          <div className={styles.controls}>
            <button
              type="button"
              aria-label={status.action}
              title={status.action}
              disabled={phase === 'thinking' || phase === 'transcribing'}
              onClick={phase === 'off' ? call : convo.tap}
            >
              <Icon name={status.icon} size={20} />
            </button>
            {(phase === 'listening' || phase === 'speaking') && (
              <button
                type="button"
                aria-label="Pause call"
                title="Pause call"
                onClick={convo.pause}
              >
                <Icon name="PauseIcon" size={20} />
              </button>
            )}
            <button type="button" className={styles.hangup} onClick={showText}>
              <Icon name="PhoneXMarkIcon" size={18} /> End call
            </button>
          </div>
          <form className={styles.callTask} onSubmit={submitCallTask}>
            <label className="sr-only" htmlFor="hammy-call-task">Add a task during the call</label>
            <input
              id="hammy-call-task"
              type="text"
              value={taskDraft}
              maxLength={240}
              placeholder="Add a task…"
              onChange={(event) => setTaskDraft(event.target.value)}
              disabled={busy}
            />
            <button type="submit" disabled={!taskDraft.trim() || busy}>
              <Icon name="PlusIcon" size={17} />
              Add task
            </button>
          </form>
        </section>
      )}
      <div ref={scroll} className={styles.body}>
        <AssistantThread
          timeline={timeline}
          busy={busy}
          speakingId={speakingId}
          focusRun={null}
          onSpeak={readAloud}
          onSuggest={suggest}
          onRetry={(id) => {
            if (inCall) showText();
            void assistant.retry(id);
          }}
          onUndo={(id, index) => void assistant.undo(id, index)}
          onConfirm={(id, index, yes) => void assistant.confirm(id, index, yes)}
          onEditSchedule={openSchedule}
          onOpenSchedule={openSchedule}
          onOpenTasks={followLink}
          scheduleActionLabel="Open schedule"
          avatar={<HammyAvatar size={27} />}
          emptyContent={emptyContent}
        />
      </div>

      {!inCall && (
        <>
          {playbackError && (
            <p role="alert" className={styles.playbackError}>
              {playbackError}
            </p>
          )}
          <form className={styles.composer} onSubmit={submit}>
            <label className="sr-only" htmlFor="hammy-message">
              Message Hammy
            </label>
            <textarea
              id="hammy-message"
              ref={input}
              value={draft}
              rows={2}
              maxLength={4000}
              placeholder="Message Hammy…"
              data-no-mic=""
              enterKeyHint="send"
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing)
                  return;
                event.preventDefault();
                submit();
              }}
            />
            <button
              type="submit"
              disabled={!draft.trim() || busy}
              aria-label="Send message"
              title="Send message"
            >
              <Icon name="ArrowUpIcon" size={20} />
            </button>
          </form>
        </>
      )}
    </Modal>
  );
}
