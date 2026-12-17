'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  emptyState,
  readState,
  withDone,
  type ProgressState,
} from '@/modules/ai-lms/workbooks/progress';
import type { SaveStatus, WorkbookProgress } from '@/modules/ai-lms/workbooks/useWorkbookProgress';
import { readerStore, type ReaderWorkbook } from '../../utils/readerStore';

const SAVE_DELAY_MS = 400;

/**
 * A reader workbook's answers, kept on this device: the same shape as the LMS's useWorkbookProgress (so ChapterView,
 * InteractiveBlock and SaveIndicator work unchanged), saved into the workbook's own IndexedDB record shortly after
 * each change. Nothing is sent anywhere.
 */
export function useLocalWorkbookProgress(workbook: ReaderWorkbook | null): WorkbookProgress {
  const [state, setState] = useState<ProgressState | null>(null);
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const stateRef = useRef<ProgressState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirty = useRef(false);
  const workbookRef = useRef(workbook);
  workbookRef.current = workbook;
  const id = workbook?.id;

  useEffect(() => {
    if (!workbookRef.current) return;
    const next = withDone(readState(workbookRef.current.progress), workbookRef.current.content);
    stateRef.current = next;
    setState(next);
    setStatus('idle');
  }, [id]);

  const flush = useCallback(async () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    const wb = workbookRef.current;
    if (!wb || !stateRef.current || !dirty.current) return;
    dirty.current = false;
    setStatus('saving');
    try {
      // Re-read so a chapter written meanwhile (saved by the workbook screen) is never overwritten.
      const fresh = (await readerStore.getWorkbook(wb.id)) || wb;
      await readerStore.saveWorkbook({
        ...fresh,
        progress: stateRef.current,
        updatedAt: new Date().toISOString(),
      });
      setStatus('saved');
      setSaveError(null);
    } catch (err) {
      setStatus('error');
      setSaveError(err instanceof Error ? err.message : 'Not saved.');
    }
  }, []);

  const update = useCallback(
    (change: (prev: ProgressState) => ProgressState, options?: { quiet?: boolean }) => {
      const next = withDone(change(stateRef.current ?? emptyState()), workbookRef.current?.content);
      stateRef.current = next;
      setState(next);
      if (options?.quiet) return;
      dirty.current = true;
      setStatus('pending');
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => flush(), SAVE_DELAY_MS);
    },
    [flush]
  );

  useEffect(() => () => void flush(), [flush]);

  const reset = useCallback(async () => {
    const next = withDone(emptyState(), workbookRef.current?.content);
    stateRef.current = next;
    setState(next);
    dirty.current = true;
    await flush();
    setStatus('idle');
  }, [flush]);

  return {
    state,
    status,
    started: true,
    loadError: null,
    saveError,
    update,
    reload: async () => {},
    retry: () => flush(),
    reset,
  };
}
