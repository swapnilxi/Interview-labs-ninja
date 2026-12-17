'use client';

/**
 * thumbnails.ts — the library's cover for a document kept on this device, made once and cached in readerStore:
 *   pdf                      its first page, drawn by pdf.js into a small JPEG
 *   html, docx, md, txt, …   its opening text (title + first lines), shown as a miniature page
 * A cloud-only document (nothing on this device yet) has no cover: the tile shows its format instead.
 * Covers are made one at a time so a full library does not open every PDF at once.
 */

import { openPdfForRendering } from './pdfProcessor';
import * as readerDb from './readerDb';
import { readerStore } from './readerStore';
import { normalizeFormat } from './formats';

export type Thumb =
  { kind: 'image'; data: string } | { kind: 'text'; heading?: string; text: string };

const VERSION = 1;
const key = (id: string) => `thumb:v${VERSION}:${id}`;
const THUMB_WIDTH = 320;
const TEXT_CHARS = 420;

let queue: Promise<unknown> = Promise.resolve();
const inQueue = <T>(fn: () => Promise<T>): Promise<T> => {
  const next = queue.then(fn, fn);
  queue = next.catch(() => {});
  return next;
};

async function pdfCover(blob: Blob): Promise<Thumb | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let pdf: any = null;
  try {
    pdf = await openPdfForRendering(await blob.arrayBuffer());
    const page = await pdf.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: THUMB_WIDTH / base.width });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    return { kind: 'image', data: canvas.toDataURL('image/jpeg', 0.72) };
  } catch {
    return null;
  } finally {
    pdf?.destroy?.();
  }
}

function textCover(name: string, extracted: string): Thumb | null {
  const text = extracted.replace(/\r\n?/g, '\n').trim();
  if (!text) return null;
  const [first, ...rest] = text.split(/\n\s*\n/);
  // The first paragraph is a heading when it is short and is not the whole document.
  const heading = first.length <= 80 && rest.length > 0 ? first.trim() : undefined;
  const body = (heading ? rest.join('\n\n') : text).slice(0, TEXT_CHARS);
  return { kind: 'text', heading: heading && heading !== name ? heading : undefined, text: body };
}

/** The cover of a document on this device (cached), or null when there is nothing to show. */
export async function getThumb(id: string): Promise<Thumb | null> {
  const cached = await readerStore.getValue<Thumb>(key(id)).catch(() => undefined);
  if (cached) return cached;
  return inQueue(async () => {
    const doc = await readerDb.getDocument(id).catch(() => null);
    if (!doc) return null;
    let thumb: Thumb | null = null;
    if (normalizeFormat(doc.sourceType) === 'pdf') {
      const blob = await readerDb.getDocumentBlob(id).catch(() => null);
      if (blob) thumb = await pdfCover(blob);
    }
    if (!thumb) {
      const extracted =
        doc.extractedText || doc.chunks.map((c) => c.content || c.text || '').join('\n\n');
      thumb = textCover(doc.name, extracted);
    }
    if (thumb) await readerStore.setValue(key(id), thumb).catch(() => {});
    return thumb;
  });
}

export function forgetThumb(id: string): Promise<void> {
  return readerStore.deleteValue(key(id)).catch(() => {});
}
