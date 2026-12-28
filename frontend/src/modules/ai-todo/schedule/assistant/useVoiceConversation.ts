'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ThreadItem } from '@/lib/services/agentService';
import type { VoiceProvider } from '@/modules/ai-lms/services/voiceService';
import {
  listenOnce,
  speaker,
  textToSay,
  type Listening,
  type Speaker,
  type VoiceSettings,
} from './voice';

/**
 * Voice mode: listen → think → speak → listen again, until it is closed. You can tap to finish speaking early, tap to
 * interrupt the answer (it listens again at once), or pause. It also pauses by itself after silence, after an error,
 * and when an answer is waiting for a tap (deleting a schedule asks for confirmation).
 */

export type VoicePhase =
  'off' | 'listening' | 'transcribing' | 'thinking' | 'speaking' | 'paused' | 'error';

interface Options {
  send: (text: string, opts: { voice?: boolean }) => Promise<ThreadItem | null>;
  settings: VoiceSettings;
  provider?: VoiceProvider;
  player?: Speaker;
  /** 0–1 microphone level while listening (called often: keep it cheap). */
  onLevel?: (level: number) => void;
  /** Prefer browser speech recognition over a server transcription round trip. */
  preferBrowser?: boolean;
}

export function useVoiceConversation({
  send,
  settings,
  provider,
  player = speaker,
  onLevel,
  preferBrowser = false,
}: Options) {
  const [phase, setPhase] = useState<VoicePhase>('off');
  const [caption, setCaption] = useState('');
  const [heard, setHeard] = useState('');
  const [answer, setAnswer] = useState<ThreadItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const openRef = useRef(false);
  const turnRef = useRef(0);
  const mounted = useRef(false);
  const phaseRef = useRef<VoicePhase>('off');
  const listening = useRef<Listening | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const levelRef = useRef(onLevel);
  levelRef.current = onLevel;

  const go = (p: VoicePhase) => {
    phaseRef.current = p;
    setPhase(p);
  };

  const listen = useCallback(async () => {
    if (!openRef.current || phaseRef.current === 'listening') return;
    const turn = ++turnRef.current;
    const current = () => openRef.current && turnRef.current === turn;
    player.stop();
    go('listening');
    setCaption('');
    setError(null);
    let text = '';
    try {
      const l = listenOnce({
        provider,
        preferBrowser,
        onTranscribing: () => {
          if (current()) go('transcribing');
        },
        onLevel: (v) => {
          if (current()) levelRef.current?.(v);
        },
        onInterim: (value) => {
          if (current()) setCaption(value);
        },
      });
      listening.current = l;
      text = await l.done;
    } catch (err) {
      if (!current()) return;
      listening.current = null;
      levelRef.current?.(0);
      setError(err instanceof Error ? err.message : 'Voice input failed.');
      go('error');
      return;
    }
    if (!current()) return;
    listening.current = null;
    levelRef.current?.(0);
    if (!text) {
      go('paused');
      return;
    }
    setHeard(text);
    setCaption('');
    setAnswer(null);
    go('thinking');
    const reply = await send(text, { voice: true });
    if (!current()) return;
    setAnswer(reply);
    if (!reply) {
      go('paused');
      return;
    }
    if (reply.failed) {
      setError(reply.text);
      go('error');
      return;
    }
    go('speaking');
    try {
      await player.speak(textToSay(reply.text, reply.speech), settingsRef.current, provider);
    } catch (err) {
      if (!current()) return;
      const detail = err instanceof Error ? err.message : '';
      setError(
        detail.includes('not configured')
          ? detail
          : 'Couldn’t play the reply. You can read it below.'
      );
      go('error');
      return;
    }
    if (!current() || phaseRef.current !== 'speaking') return;
    if (reply.actions?.some((a) => a.state === 'confirm')) {
      go('paused');
      return;
    }
    void listen();
  }, [player, provider, send]);

  const open = useCallback(() => {
    if (openRef.current) return;
    openRef.current = true;
    setHeard('');
    setAnswer(null);
    setError(null);
    phaseRef.current = 'off';
    void listen();
  }, [listen]);

  const close = useCallback(() => {
    openRef.current = false;
    turnRef.current += 1;
    listening.current?.cancel();
    listening.current = null;
    player.stop();
    levelRef.current?.(0);
    go('off');
  }, [player]);

  /** The big button: done talking / interrupt the answer / start listening again. */
  const tap = useCallback(() => {
    const p = phaseRef.current;
    if (p === 'listening') listening.current?.finish();
    else if (p === 'speaking') {
      phaseRef.current = 'paused';
      player.stop();
      void listen();
    } else if (p === 'paused' || p === 'error') void listen();
  }, [listen, player]);

  /** Stop listening (or speaking) and wait. */
  const pause = useCallback(() => {
    const p = phaseRef.current;
    if (p === 'listening' || p === 'transcribing') {
      turnRef.current += 1;
      listening.current?.cancel();
      listening.current = null;
      levelRef.current?.(0);
      go('paused');
    } else if (p === 'speaking') {
      phaseRef.current = 'paused';
      player.stop();
      go('paused');
    }
  }, [player]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // React can replay effects after the first interaction in development. Release the mic on a real unmount.
      queueMicrotask(() => {
        if (mounted.current || !openRef.current) return;
        openRef.current = false;
        turnRef.current += 1;
        listening.current?.cancel();
        player.stop();
      });
    };
  }, [player]);

  return { phase, caption, heard, answer, error, open, close, tap, pause };
}
