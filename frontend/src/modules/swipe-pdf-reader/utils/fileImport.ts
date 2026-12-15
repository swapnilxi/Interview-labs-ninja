'use client';

/**
 * fileImport.ts — reads any file the Swipe Reader accepts into a document, entirely on this device.
 *
 * Every format ends up as the same thing: text chunks for the swipe deck and AI, plus what the Read view renders:
 *   pdf   the PDF file itself (pdf.js draws its pages)
 *   docx  the Word file converted to HTML by mammoth (headings, lists, tables, images)
 *   html  the page's own markup (static, or an opt-in isolated interactive preview)
 *   md    the Markdown source (rendered with react-markdown, raw HTML ignored)
 *   txt   the text
 * The rendered source is kept as the document's blob, so reading works offline.
 */

import type { PdfDocument } from '../types';
import {
  extractPdfTextBestEffort,
  processDocumentChunks,
  PdfExtractionError,
} from './pdfProcessor';
import {
  parseHtmlSections,
  processHtmlDocument,
  sectionsToDocument,
  type HtmlSection,
} from './htmlProcessor';
import { formatOfFile, MAX_FILE_BYTES, type ReaderFormat } from './formats';

export class ImportFileError extends Error {}

export interface ImportedFile {
  doc: PdfDocument;
  /** What the Read view renders (see above). */
  blob: Blob;
  format: ReaderFormat;
}

const stripExt = (name: string) => name.replace(/\.[^.]+$/, '') || name;
const newId = (format: ReaderFormat) =>
  `${format}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

// ── Markdown → heading-led sections of plain text ────────────────────────────────────────────────────────────────

function mdInline(line: string): string {
  return line
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, (_m, alt) => (alt ? `[Image: ${alt}]` : ''))
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(^|[^\w*])([*_])(?!\s)(.+?)(?<!\s)\2(?!\w)/g, '$1$3')
    .replace(/~~(.+?)~~/g, '$1');
}

export function parseMarkdownSections(md: string): { title?: string; sections: HtmlSection[] } {
  const sections: HtmlSection[] = [{ paragraphs: [] }];
  let paragraph: string[] = [];
  let paragraphIsTable = false;
  let fence: string[] | null = null;
  let fenceMarker = '';
  const flush = () => {
    // A table keeps one row per line; prose lines join into one paragraph.
    const text = paragraphIsTable
      ? paragraph.map((r) => r.replace(/\s+/g, ' ').trim()).join('\n')
      : paragraph.join(' ').replace(/\s+/g, ' ').trim();
    if (text.trim()) sections[sections.length - 1].paragraphs.push(text);
    paragraph = [];
    paragraphIsTable = false;
  };
  for (const raw of md.replace(/\r\n?/g, '\n').split('\n')) {
    if (fence) {
      const close = /^\s*(`{3,}|~{3,})\s*$/.exec(raw)?.[1];
      if (close && close[0] === fenceMarker[0] && close.length >= fenceMarker.length) {
        const code = fence.join('\n').trim();
        if (code) sections[sections.length - 1].paragraphs.push(code);
        fence = null;
      } else fence.push(raw);
      continue;
    }
    const opening = /^\s*(`{3,}|~{3,})/.exec(raw)?.[1];
    if (opening) {
      flush();
      fence = [];
      fenceMarker = opening;
      continue;
    }
    const heading = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(raw);
    if (heading) {
      flush();
      const text = mdInline(heading[2]).trim();
      if (heading[1].length <= 4 && text) sections.push({ heading: text, paragraphs: [] });
      else if (text) sections[sections.length - 1].paragraphs.push(text);
      continue;
    }
    if (!raw.trim() || /^\s*([-*_])(\s*\1){2,}\s*$/.test(raw) || /^\s*\|?\s*:?-{3,}/.test(raw)) {
      flush();
      continue;
    }
    const item = /^\s*(?:[-*+]|\d+[.)])\s+(.*)$/.exec(raw);
    if (item) {
      flush();
      paragraph.push(`• ${mdInline(item[1].replace(/^\[[ xX]\]\s*/, ''))}`);
      flush();
      continue;
    }
    const isTableRow = /^\s*\|.*\|\s*$/.test(raw);
    if (paragraph.length && isTableRow !== paragraphIsTable) flush();
    paragraphIsTable = isTableRow;
    const line = raw.replace(/^\s*>\s?/, '').replace(/^\s*\|(.*)\|\s*$/, (_m, cells) =>
      cells
        .split('|')
        .map((c: string) => c.trim())
        .join(' | ')
    );
    paragraph.push(mdInline(line));
  }
  if (fence) {
    const code = fence.join('\n').trim();
    if (code) sections[sections.length - 1].paragraphs.push(code);
  }
  flush();
  const kept = sections.filter((s) => s.paragraphs.length > 0 || s.heading);
  for (const s of kept) if (!s.paragraphs.length && s.heading) s.paragraphs.push(s.heading);
  const firstH1 = /^\s{0,3}#\s+(.+?)\s*#*\s*$/m.exec(md)?.[1];
  return { title: firstH1 ? mdInline(firstH1).trim() : undefined, sections: kept };
}

// ── Each format ──────────────────────────────────────────────────────────────────────────────────────────────────

async function importPdf(
  file: File,
  onProgress?: (pct: number, label: string) => void
): Promise<ImportedFile> {
  try {
    const result = await extractPdfTextBestEffort(file, (page, total) =>
      onProgress?.(
        Math.round((page / Math.max(1, total)) * 90),
        `Reading page ${page} of ${total}…`
      ), true
    );
    const doc = processDocumentChunks(newId('pdf'), stripExt(file.name), 'pdf', result.pageTexts);
    if (!result.text) {
      doc.chunks[0].content = 'No selectable text in this PDF. Open Read to view its pages; OCR is needed for text-based features.';
      doc.chunks[0].text = doc.chunks[0].content;
    }
    return { doc, blob: file, format: 'pdf' };
  } catch (err) {
    if (err instanceof PdfExtractionError) {
      if (err.code === 'encrypted')
        throw new ImportFileError('This PDF is password-protected. Unlock it first.');
      throw new ImportFileError('This PDF could not be opened. Try re-exporting it.');
    }
    throw err;
  }
}

async function docxToHtml(file: File): Promise<string> {
  const mammoth = await import('mammoth');
  const result = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
  return result.value;
}

async function importDocx(
  file: File,
  onProgress?: (pct: number, label: string) => void
): Promise<ImportedFile> {
  onProgress?.(30, 'Reading the Word document…');
  let html: string;
  try {
    html = await docxToHtml(file);
  } catch {
    throw new ImportFileError(
      'This Word file could not be read. Save it again as .docx and retry.'
    );
  }
  onProgress?.(80, 'Making cards…');
  let doc: PdfDocument;
  try {
    doc = processHtmlDocument(newId('docx'), html, stripExt(file.name), 'docx');
  } catch {
    throw new ImportFileError('No readable text was found in this Word file.');
  }
  return { doc, blob: new Blob([html], { type: 'text/html' }), format: 'docx' };
}

/**
 * A saved page's bytes as text, in the page's own encoding: a byte-order mark, else a <meta charset> (or http-equiv
 * Content-Type) in its first 4 KB, else UTF-8, and windows-1252 when the bytes are not valid UTF-8 (pages saved by
 * older tools). `file.text()` always assumed UTF-8, so "Café" in a windows-1252 page read as "Caf\uFFFD".
 */
export function decodeHtmlBytes(bytes: Uint8Array): string {
  const decode = (label: string, fatal = false) => new TextDecoder(label, { fatal }).decode(bytes);
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return decode('utf-8');
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return decode('utf-16le');
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return decode('utf-16be');
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 4096));
  const declared = /<meta[^>]+charset\s*=\s*["']?\s*([\w-]+)/i.exec(head)?.[1]?.toLowerCase();
  if (declared && !/^utf-?8$/.test(declared)) {
    try {
      return decode(declared);
    } catch {
      /* an unknown label: fall through */
    }
  }
  try {
    return decode('utf-8', true);
  } catch {
    return decode('windows-1252');
  }
}

async function importHtml(file: File): Promise<ImportedFile> {
  const html = decodeHtmlBytes(new Uint8Array(await file.arrayBuffer()));
  let doc: PdfDocument;
  try {
    doc = processHtmlDocument(newId('html'), html, stripExt(file.name), 'html');
  } catch {
    // Script-driven and visual-only HTML can still be read in the original preview.
    doc = processDocumentChunks(newId('html'), stripExt(file.name), 'html', [{ pageNumber: 1, text: 'No extractable text was found in this HTML document. Use Read to view the original page.' }]);
  }
  return { doc, blob: new Blob([html], { type: 'text/html' }), format: 'html' };
}

export function markdownDocument(id: string, md: string, fallbackTitle: string): PdfDocument {
  const { title, sections } = parseMarkdownSections(md);
  return sectionsToDocument(id, (title || fallbackTitle).slice(0, 120), 'md', sections);
}

async function importMd(file: File): Promise<ImportedFile> {
  const md = await file.text();
  if (!md.trim()) throw new ImportFileError('This file is empty.');
  let doc: PdfDocument;
  try {
    doc = markdownDocument(newId('md'), md, stripExt(file.name));
  } catch {
    throw new ImportFileError('No readable text was found in this file.');
  }
  return { doc, blob: new Blob([md], { type: 'text/markdown' }), format: 'md' };
}

export function textDocument(
  id: string,
  text: string,
  title: string,
  format: 'txt' | 'paste'
): PdfDocument {
  const doc = processDocumentChunks(id, title, format, [{ pageNumber: 1, text }]);
  return { ...doc, type: format };
}

async function importTxt(file: File): Promise<ImportedFile> {
  const text = await file.text();
  if (!text.trim()) throw new ImportFileError('This file is empty.');
  const doc = textDocument(newId('txt'), text, stripExt(file.name), 'txt');
  return { doc, blob: new Blob([text], { type: 'text/plain' }), format: 'txt' };
}

/** Read one file into a document, or throw ImportFileError with a message to show as is. */
export async function importFile(
  file: File,
  onProgress?: (pct: number, label: string) => void
): Promise<ImportedFile> {
  const format = formatOfFile(file.name, file.type);
  if (!format) throw new ImportFileError(`"${file.name}" is not a file the reader opens.`);
  if (file.size === 0) throw new ImportFileError('This file is empty.');
  if (file.size > MAX_FILE_BYTES[format]) {
    throw new ImportFileError(
      `This file is larger than ${Math.round(MAX_FILE_BYTES[format] / 1024 / 1024)} MB.`
    );
  }
  let out: ImportedFile;
  if (format === 'pdf') out = await importPdf(file, onProgress);
  else if (format === 'docx') out = await importDocx(file, onProgress);
  else if (format === 'html') out = await importHtml(file);
  else if (format === 'md') out = await importMd(file);
  else out = await importTxt(file);
  out.doc.updatedAt = new Date().toISOString();
  return out;
}

/** A pasted note: plain text, or Markdown when it looks like it. */
export function importPastedText(text: string, title: string): ImportedFile {
  const looksMd =
    /^\s{0,3}(#{1,6}\s|[-*]\s|\d+\.\s|```)/m.test(text) && /^\s{0,3}#{1,6}\s/m.test(text);
  if (looksMd) {
    const doc = markdownDocument(newId('md'), text, title);
    return { doc, blob: new Blob([text], { type: 'text/markdown' }), format: 'md' };
  }
  const doc = textDocument(newId('paste'), text, title, 'paste');
  return { doc, blob: new Blob([text], { type: 'text/plain' }), format: 'paste' };
}

export { parseHtmlSections };
