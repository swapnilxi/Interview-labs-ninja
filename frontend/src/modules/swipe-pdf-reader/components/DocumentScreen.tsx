'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { createPortal } from 'react-dom';
import Icon from '@/components/ui/AppIcon';
import { buildUrl, useUrlState } from '@/lib/navigation/urlState';
import { useSmartBack } from '@/lib/navigation/smartBack';
import { toast } from '@/lib/ui/toast';
import type { PdfDocument } from '../types';
import PdfDeckReaderView from './PdfDeckReaderView';
import RenderedView from './read/RenderedView';
import ReaderAiPanel from './read/ReaderAiPanel';
import ReaderWorkbooks from './workbook/ReaderWorkbooks';
import { openDocument, saveLocal } from '../utils/library';
import { FORMAT_META, normalizeFormat } from '../utils/formats';
import { readerCloudService } from '../utils/readerAiService';
import { readerStore } from '../utils/readerStore';
import * as readerDb from '../utils/readerDb';

type Mode = 'read' | 'swipe' | 'workbook';

const MODES: Array<{ id: Mode; label: string; icon: string }> = [
  { id: 'read', label: 'Read', icon: 'BookOpenIcon' },
  { id: 'swipe', label: 'Swipe', icon: 'Square3Stack3DIcon' },
  { id: 'workbook', label: 'Workbook', icon: 'PencilSquareIcon' },
];

const posKey = (id: string) => `swipe-reader.page.${id}`;

/**
 * One document (`/swipe-reader?doc=<id>`), in one of three modes kept in `&mode=`:
 *   read      the document rendered (PDF pages, the HTML page, Markdown, text) with the AI reading help beside it
 *   swipe     the swipe deck of cards (&card=<n>)
 *   workbook  interactive workbooks made from it (&wb=, &chapter=)
 */
export default function DocumentScreen({
  id,
  initial,
}: {
  id: string;
  initial?: { doc: PdfDocument; blob: Blob | null };
}) {
  const { get, update, pathname, searchParams } = useUrlState();
  const goBack = useSmartBack();
  const full = get('full') === '1';
  const closeFull = () => update({ full: null }, 'replace');
  useEffect(() => {
    if (!full) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') update({ full: null }, 'replace'); };
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = previous; window.removeEventListener('keydown', onKey); };
  }, [full, update]);
  const mode: Mode = (['swipe', 'workbook'] as const).includes(get('mode') as 'swipe')
    ? (get('mode') as Mode)
    : 'read';
  const libraryHref = buildUrl(pathname, searchParams, {
    doc: null,
    card: null,
    mode: null,
    wb: null,
    chapter: null,
    from: null,
    to: null,
    ai: null,
    full: null,
  });

  const [opened, setOpened] = useState<{ doc: PdfDocument; blob: Blob | null } | null | undefined>(
    initial && initial.doc.id === id ? initial : undefined
  );
  const [page, setPage] = useState(0);
  const [selection, setSelection] = useState('');
  const [aiOpen, setAiOpen] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (opened && opened.doc.id === id) {
      readerDb.touchLastOpened(id).catch(() => {});
      return;
    }
    let cancelled = false;
    setOpened(undefined);
    openDocument(id).then((res) => {
      if (cancelled) return;
      if (!res) {
        toast.error('That document is not on this device any more.');
        update({ doc: null, mode: null, card: null, full: null }, 'replace');
      } else setOpened(res);
    });
    return () => {
      cancelled = true;
    };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  // The AI panel is open by default on wide screens.
  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches)
      setAiOpen(true);
  }, []);

  const onPage = useCallback(
    (p: number) => {
      setPage(p);
      try {
        localStorage.setItem(posKey(id), String(p));
      } catch {
        /* private mode */
      }
    },
    [id]
  );

  if (opened === undefined) {
    return (
      <div
        className="flex min-h-[50vh] items-center justify-center"
        role="status"
        aria-label="Opening document"
      >
        <Icon name="ArrowPathIcon" size={24} className="animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (opened === null) return null;

  const { doc, blob } = opened;
  const format = normalizeFormat(doc.sourceType);
  const meta = FORMAT_META[format];
  const isPdf = format === 'pdf';
  const startPage = (() => {
    try {
      return Number(localStorage.getItem(posKey(id))) || 1;
    } catch {
      return 1;
    }
  })();
  const isDemo = doc.id.startsWith('demo-');
  const inCloud = doc.source === 'cloud' || doc.id.startsWith('cloud-');

  const keepInCloud = async () => {
    setUploading(true);
    try {
      let raw: string | null = null;
      if (blob && format !== 'pdf') {
        raw = await blob.text();
        // Embedded images make a converted Word file huge; the cloud copy keeps the text and layout without them.
        if (raw.length > 2_000_000) raw = raw.replace(/<img[^>]*src="data:[^"]*"[^>]*>/gi, '');
        if (raw.length > 2_000_000) raw = null;
      }
      const stored = await readerCloudService.importDocument(doc, raw);
      const next: PdfDocument = { ...stored, source: 'cloud', rawContent: undefined };
      await saveLocal(next, blob, 'cloud');
      const progress = await readerDb.getProgress(doc.id).catch(() => null);
      if (progress)
        await readerDb.saveProgress(next.id, progress.chunkIndex, next.totalChunks).catch(() => {});
      await readerStore.moveWorkbooks(doc.id, next.id, next.name).catch(() => {});
      await readerDb.deleteDocument(doc.id);
      try {
        const p = localStorage.getItem(posKey(doc.id));
        if (p) localStorage.setItem(posKey(next.id), p);
      } catch {
        /* ignore */
      }
      setOpened({ doc: next, blob });
      update({ doc: next.id }, 'replace');
      toast.success('Saved to your cloud library. It opens on your other devices too.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save to the cloud.');
    } finally {
      setUploading(false);
    }
  };

  const setMode = (m: Mode) =>
    update({ mode: m === 'read' ? null : m, card: null, wb: null, chapter: null }, 'replace');

  if (full && mode === 'read' && typeof document !== 'undefined') {
    return createPortal(
      <section aria-label="Full-screen reader" className="fixed inset-0 z-[10000] flex h-[100dvh] flex-col bg-background pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
        <header className="flex min-h-[56px] shrink-0 items-center gap-2 border-b px-4">
          <button type="button" onClick={closeFull} className="min-h-[44px] shrink-0 rounded-full border px-3 text-sm font-medium">Exit full screen</button>
          <h1 className="min-w-0 flex-1 truncate text-sm font-medium">{doc.name}</h1>
        </header>
        <div className="min-h-0 flex-1 overflow-auto">
          <RenderedView doc={doc} blob={blob} startPage={isPdf ? startPage : undefined} onPage={onPage} fullScreen />
        </div>
      </section>, document.body
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 pb-[6rem] pt-3 sm:px-[1.5rem]">
      {/* Header: back, title, where it is kept, the three modes */}
      <header className="mb-4 space-y-3">
        <div className="flex items-center gap-2">
          <Link
            href={libraryHref}
            onClick={(e) => {
              e.preventDefault();
              goBack(libraryHref);
            }}
            className="flex h-10 items-center gap-1 rounded-full pr-2 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            <Icon name="ChevronLeftIcon" size={18} />
            Library
          </Link>
          <div className="min-w-0 flex-1" />
          {!isDemo && !inCloud && (
            <button
              type="button"
              onClick={keepInCloud}
              disabled={uploading}
              className="flex min-h-[40px] items-center gap-1.5 rounded-full border px-3 text-sm text-foreground hover:bg-muted disabled:opacity-50"
            >
              <Icon
                name={uploading ? 'ArrowPathIcon' : 'CloudArrowUpIcon'}
                size={16}
                className={uploading ? 'animate-spin' : ''}
              />
              <span className="hidden sm:inline">Save to cloud</span>
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${meta.tone}`}
          >
            <Icon name={meta.icon} size={13} />
            {meta.label}
          </span>
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <Icon name={inCloud ? 'CloudIcon' : 'DevicePhoneMobileIcon'} size={13} />
            {isDemo ? 'Sample' : inCloud ? 'Cloud · saved here for offline' : 'On this device'}
          </span>
        </div>
        {mode === 'read' && <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => update({ full: '1' }, 'replace')} className="min-h-[44px] rounded-full border px-4 text-sm font-medium">Full screen</button>
          <a href={buildUrl(pathname, searchParams, { full: '1', mode: null })} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center rounded-full border px-4 text-sm font-medium">Open in new tab</a>
        </div>}
        <h1 className="break-words text-xl font-semibold leading-tight text-foreground sm:text-2xl">
          {doc.name}
        </h1>
        <div
          role="tablist"
          aria-label="How to read"
          className="grid max-w-md grid-cols-3 gap-1 rounded-full border bg-muted p-1"
        >
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={mode === m.id}
              onClick={() => setMode(m.id)}
              className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-full text-sm font-medium transition-colors ${
                mode === m.id
                  ? 'bg-card text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Icon name={m.icon} size={16} />
              {m.label}
            </button>
          ))}
        </div>
      </header>

      {mode === 'read' && (
        <div
          className={`gap-[1.5rem] ${aiOpen ? 'lg:grid lg:grid-cols-[minmax(0,1fr)_380px]' : ''}`}
        >
          <div className="min-w-0">
            <RenderedView
              doc={doc}
              blob={blob}
              startPage={isPdf ? startPage : undefined}
              onPage={onPage}
              onSelection={setSelection}
            />
          </div>
          {aiOpen && (
            <div className="fixed inset-x-0 bottom-0 z-40 h-[80dvh] pb-[calc(env(safe-area-inset-bottom)+5rem)] lg:pb-0 rounded-t-3xl border-t bg-card shadow-2xl lg:sticky lg:inset-auto lg:top-[76px] lg:z-auto lg:h-[calc(100dvh-96px)] lg:rounded-2xl lg:border lg:shadow-none">
              <ReaderAiPanel
                doc={doc}
                selection={selection}
                page={isPdf ? page || startPage : 0}
                onClearSelection={() => {
                  setSelection('');
                  document.getSelection()?.removeAllRanges();
                }}
                onSwipe={() => setMode('swipe')}
                onWorkbookForPage={(p) =>
                  update({
                    mode: 'workbook',
                    wb: 'new',
                    from: p || null,
                    to: p || null,
                    card: null,
                  })
                }
                onClose={() => setAiOpen(false)}
              />
            </div>
          )}
          {!aiOpen && (
            <button
              type="button"
              onClick={() => setAiOpen(true)}
              className="fixed bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] right-4 z-40 flex h-[3rem] items-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-lg lg:bottom-[1.5rem]"
            >
              <Icon name="SparklesIcon" size={18} />
              {selection ? 'Ask about selection' : 'Reading help'}
            </button>
          )}
        </div>
      )}

      {mode === 'swipe' && (
        <PdfDeckReaderView
          key={doc.id}
          document={doc}
          routed={{ backHref: libraryHref, card: get('card') }}
          onBackToInput={() => goBack(libraryHref)}
        />
      )}

      {mode === 'workbook' && <ReaderWorkbooks doc={doc} />}
    </div>
  );
}
