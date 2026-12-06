'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '@/lib/http/apiClient';
import type { PdfDocument } from '../types';
import { DEMO_PDF_DOCUMENTS } from '../data/sampleDocs';
import * as readerDb from './readerDb';
import type { ReaderDocMeta } from './readerDb';
import { normalizeFormat, type ReaderFormat } from './formats';

/** A document on the library shelf: kept on this device, in the cloud, or both (cached here once opened). */
export interface LibraryItem {
  id: string;
  name: string;
  format: ReaderFormat;
  onDevice: boolean;
  inCloud: boolean;
  totalPages?: number;
  totalChunks: number;
  /** When it was last opened (or added): what the library sorts and groups by. */
  date: string;
  /** Reading progress in the swipe deck, 0-100, when started. */
  progress?: number;
}

const dateOf = (m: { lastOpenedAt?: string; updatedAt?: string; createdAt?: string }) =>
  m.lastOpenedAt || m.updatedAt || m.createdAt || new Date(0).toISOString();

/** Everything on the shelves: this device's documents and the cloud library, merged by id, newest first. */
export function useLibrary() {
  const [items, setItems] = useState<LibraryItem[] | null>(null);
  const [cloudError, setCloudError] = useState(false);

  const refresh = useCallback(async () => {
    const local = await readerDb.getAllDocumentMeta().catch(() => [] as ReaderDocMeta[]);
    let cloud: ReaderDocMeta[] = [];
    let failed = false;
    try {
      const res = await apiFetch('/api/pdf/documents');
      if (res.ok) cloud = await res.json();
      else failed = true;
    } catch {
      failed = true;
    }
    setCloudError(failed);
    const byId = new Map<string, LibraryItem>();
    for (const m of local) {
      byId.set(m.id, {
        id: m.id,
        name: m.name,
        format: normalizeFormat(m.sourceType || m.type),
        onDevice: true,
        inCloud: m.source === 'cloud',
        totalPages: m.totalPages,
        totalChunks: m.totalChunks,
        date: dateOf(m),
      });
    }
    for (const m of cloud) {
      const known = byId.get(m.id);
      if (known) known.inCloud = true;
      else
        byId.set(m.id, {
          id: m.id,
          name: m.name,
          format: normalizeFormat(m.sourceType || m.type),
          onDevice: false,
          inCloud: true,
          totalPages: m.totalPages,
          totalChunks: m.totalChunks,
          date: dateOf(m),
        });
    }
    const list = Array.from(byId.values());
    await Promise.all(
      list.map(async (item) => {
        const p = await readerDb.getProgress(item.id).catch(() => null);
        if (p && item.totalChunks > 0) {
          item.progress = Math.min(100, Math.round(((p.chunkIndex + 1) / item.totalChunks) * 100));
        }
      })
    );
    list.sort((a, b) => b.date.localeCompare(a.date));
    setItems(list);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { items, cloudError, refresh };
}

export interface OpenedDocument {
  doc: PdfDocument;
  /** What the Read view renders: the PDF file, or the HTML / Markdown / text source. Null = show the text. */
  blob: Blob | null;
}

const RAW_TYPES: Partial<Record<ReaderFormat, string>> = {
  docx: 'text/html',
  html: 'text/html',
  md: 'text/markdown',
  txt: 'text/plain',
  paste: 'text/plain',
};

/** A document by id: a bundled sample, then this device, then the cloud (cached here for next time and offline). */
export async function openDocument(id: string): Promise<OpenedDocument | null> {
  const demo = DEMO_PDF_DOCUMENTS.find((d) => d.id === id);
  if (demo) {
    readerDb.saveDocument(demo).catch(() => {});
    readerDb.saveChunks(demo.chunks.map((c) => ({ ...c, text: c.content }))).catch(() => {});
    return { doc: demo, blob: null };
  }
  const local = (await readerDb.getDocument(id).catch(() => null)) as PdfDocument | null;
  if (local && local.chunks.length > 0) {
    readerDb.touchLastOpened(id).catch(() => {});
    return { doc: local, blob: await readerDb.getDocumentBlob(id) };
  }
  try {
    const res = await apiFetch(`/api/pdf/documents/${encodeURIComponent(id)}`);
    if (!res.ok) return null;
    const doc = (await res.json()) as PdfDocument;
    if (!doc?.chunks?.length) return null;
    const format = normalizeFormat(doc.sourceType);
    const type = RAW_TYPES[format];
    const blob = doc.rawContent && type ? new Blob([doc.rawContent], { type }) : null;
    const { rawContent: _raw, ...rest } = doc;
    await readerDb
      .saveDocument({ ...rest, source: 'cloud' }, blob ?? undefined, 'cloud')
      .catch(() => {});
    await readerDb.saveChunks(doc.chunks.map((c) => ({ ...c, text: c.content }))).catch(() => {});
    return { doc: { ...rest, source: 'cloud' }, blob };
  } catch {
    return null;
  }
}

/** Keep a freshly read file on this device (its rendered source as the blob). */
export async function saveLocal(
  doc: PdfDocument,
  blob: Blob | null,
  source: 'local' | 'cloud' = 'local'
) {
  await readerDb.requestPersistentStorage().catch(() => false);
  await readerDb.saveDocument({ ...doc, source }, blob ?? undefined, source);
  await readerDb.saveChunks(doc.chunks.map((c) => ({ ...c, text: c.content || c.text || '' })));
}

export interface DocUnit {
  /** 1-based. */
  n: number;
  label: string;
  text: string;
}

/** The document in units a reader can point at: PDF pages, or the parts (cards) of anything else. */
export function docUnits(doc: PdfDocument): DocUnit[] {
  if (normalizeFormat(doc.sourceType) === 'pdf' && doc.chunks.some((c) => c.pageNumber)) {
    const pages = Math.max(doc.totalPages || 0, ...doc.chunks.map((c) => c.pageNumber || 0));
    const units: DocUnit[] = [];
    for (let p = 1; p <= pages; p++) {
      const text = doc.chunks
        .filter((c) => c.pageNumber === p)
        .map((c) => c.content)
        .join('\n\n');
      units.push({ n: p, label: `Page ${p}`, text });
    }
    return units;
  }
  return doc.chunks.map((c, i) => ({
    n: i + 1,
    label: `Part ${i + 1}: ${c.title}`,
    text: c.content,
  }));
}

/** The text of units from..to (1-based, inclusive). */
export function unitsText(units: DocUnit[], from: number, to: number): string {
  return units
    .slice(Math.max(0, from - 1), Math.max(from, to))
    .map((u) => u.text)
    .filter((t) => t.trim())
    .join('\n\n');
}

/** The whole document's text, for the AI. */
export function wholeText(doc: PdfDocument): string {
  return doc.chunks.map((c) => c.content).join('\n\n');
}
