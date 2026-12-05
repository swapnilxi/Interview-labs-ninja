'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { apiFetch } from '@/lib/http/apiClient';
import type { DSATopic } from '../labs/dsa-lab/types';
import { EMPTY_JOURNEY, isStage, type JourneyData } from './model';

const EVENT = 'labninja:learning-journey';

function read(key: string): JourneyData | null {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? 'null') as Partial<JourneyData> | null;
    if (!data) return null;
    return {
      ...EMPTY_JOURNEY,
      ...data,
      evidence: data.evidence ?? {},
      visits: data.visits ?? {},
      notes: Array.isArray(data.notes) ? data.notes : [],
      savedTopics: Array.isArray(data.savedTopics) ? data.savedTopics : [],
      position: data.position && isStage(data.position.stage) ? data.position : null,
    };
  } catch {
    return null;
  }
}

export function useJourney() {
  const { user } = useAuth();
  const key = user ? `labninja.journey.v1:${user.id}` : null;
  const [snapshot, setSnapshot] = useState<{ key: string; data: JourneyData } | null>(null);

  useEffect(() => {
    if (!key) return;
    const sync = () => setSnapshot({ key, data: read(key) ?? EMPTY_JOURNEY });
    const storage = (event: StorageEvent) => {
      if (!event.key || event.key === key) sync();
    };
    const local = (event: Event) => {
      const detail = (event as CustomEvent<{ key: string; data: JourneyData }>).detail;
      if (detail.key === key) setSnapshot(detail);
    };
    sync();
    window.addEventListener('storage', storage);
    window.addEventListener(EVENT, local);
    return () => {
      window.removeEventListener('storage', storage);
      window.removeEventListener(EVENT, local);
    };
  }, [key]);

  const data = snapshot && snapshot.key === key ? snapshot.data : EMPTY_JOURNEY;
  const latest = useRef(data);
  latest.current = data;
  const update = useCallback(
    (transform: (current: JourneyData) => JourneyData) => {
      if (!key) return;
      const next = transform(read(key) ?? latest.current);
      latest.current = next;
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Work in memory if browser storage is unavailable.
      }
      window.dispatchEvent(new CustomEvent(EVENT, { detail: { key, data: next } }));
    },
    [key]
  );
  return { data, update, available: !!key, loaded: !!key && snapshot?.key === key };
}

export function useJourneyCatalogue(enabled = true) {
  const [topics, setTopics] = useState<DSATopic[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!enabled || topics) return;
    const controller = new AbortController();
    setFailed(false);
    apiFetch('/dsa/topics', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Catalogue unavailable');
        const items: DSATopic[] = await response.json();
        if (!controller.signal.aborted) setTopics(items);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [enabled, retry, topics]);

  return { topics, failed, reload: () => setRetry((n) => n + 1) };
}
