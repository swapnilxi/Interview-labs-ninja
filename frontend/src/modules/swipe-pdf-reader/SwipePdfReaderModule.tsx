'use client';

import { useEffect, useState } from 'react';
import { useUrlState } from '@/lib/navigation/urlState';
import { toast } from '@/lib/ui/toast';
import ConfirmHost from '@/components/ui/ConfirmHost';
import type { PdfDocument } from './types';
import DocumentScreen from './components/DocumentScreen';
import ReaderLibrary, { type StorageChoice } from './components/library/ReaderLibrary';
import PasteNote from './components/library/PasteNote';
import { registerReaderOfflineSupport } from './utils/offlineAssets';
import {
  importFile,
  importPastedText,
  ImportFileError,
  type ImportedFile,
} from './utils/fileImport';
import { saveLocal, useLibrary } from './utils/library';
import { readerCloudService } from './utils/readerAiService';

/**
 * The Swipe Reader (`/swipe-reader`), a reader first. Every screen lives in the URL:
 *   (nothing)                   the library: documents on this device and in the cloud, by date (?shelf=pdf|html)
 *   ?add=paste                  paste a note
 *   ?doc=<id>[&mode=…]          one document: read (default) | swipe (&card=) | workbook (&wb=, &chapter=)
 * Files are read on this device (any format); "Cloud" also keeps a copy in the caller's cloud library.
 */
/** The app's own confirm dialog (Remove a document, a workbook…); without it `confirmDialog` falls back to the browser's. */
export default function SwipePdfReaderModule() {
  return (
    <>
      <SwipeReaderScreens />
      <ConfirmHost />
    </>
  );
}

function SwipeReaderScreens() {
  const { get, update } = useUrlState();
  const docId = get('doc');
  const adding = get('add') === 'paste';
  const { items, cloudError, refresh } = useLibrary();
  const [importing, setImporting] = useState<{ label: string; pct: number } | null>(null);
  const [justOpened, setJustOpened] = useState<
    { doc: PdfDocument; blob: Blob | null } | undefined
  >();

  useEffect(() => {
    registerReaderOfflineSupport();
  }, []);

  // Back on the library: show what changed (a new document, progress, a removal).
  useEffect(() => {
    if (!docId && !adding) refresh();
  }, [docId, adding, refresh]);

  const keep = async ({ doc, blob, format }: ImportedFile, storage: StorageChoice) => {
    let kept: PdfDocument = doc;
    try {
      await saveLocal(doc, blob, 'local');
    } catch {
      toast.error('This device is out of storage: the document opens now but is not kept.');
    }
    if (storage === 'cloud') {
      setImporting({ label: 'Saving to your cloud library…', pct: 95 });
      try {
        let raw = format === 'pdf' ? null : await blob.text();
        if (raw && raw.length > 2_000_000)
          raw = raw.replace(/<img[^>]*src="data:[^"]*"[^>]*>/gi, '');
        if (raw && raw.length > 2_000_000) raw = null;
        const stored = await readerCloudService.importDocument(doc, raw);
        kept = { ...stored, source: 'cloud', rawContent: undefined };
        await saveLocal(kept, blob, 'cloud').catch(() => {});
        const { deleteDocument } = await import('./utils/readerDb');
        await deleteDocument(doc.id).catch(() => {});
      } catch (err) {
        toast.error(
          `Kept on this device only: ${err instanceof Error ? err.message : 'the cloud is not reachable.'}`
        );
      }
    }
    setJustOpened({ doc: kept, blob });
    update({ doc: kept.id, add: null, mode: null, card: null, shelf: null, tab: null });
  };

  const openFile = async (file: File, storage: StorageChoice) => {
    setImporting({ label: `Opening ${file.name}…`, pct: 5 });
    try {
      const imported = await importFile(file, (pct, label) => setImporting({ label, pct }));
      await keep(imported, storage);
    } catch (err) {
      toast.error(err instanceof ImportFileError ? err.message : 'This file could not be opened.');
    } finally {
      setImporting(null);
    }
  };

  if (docId) return <DocumentScreen key={docId} id={docId} initial={justOpened} />;

  if (adding) {
    return (
      <PasteNote
        busy={!!importing}
        onCancel={() => update({ add: null }, 'replace')}
        onCreate={async (title, text) => {
          setImporting({ label: 'Saving…', pct: 50 });
          try {
            await keep(importPastedText(text, title), 'device');
          } finally {
            setImporting(null);
          }
        }}
      />
    );
  }

  return (
    <ReaderLibrary
      items={items}
      cloudError={cloudError}
      onRefresh={refresh}
      onOpenFile={openFile}
      importing={importing}
    />
  );
}
