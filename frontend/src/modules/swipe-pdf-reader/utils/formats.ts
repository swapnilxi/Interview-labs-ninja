/**
 * The Swipe Reader's file formats and the two shelves they sit on.
 *
 *   PDF reader:   .pdf, .docx (documents with pages or Word layout)
 *   HTML reader:  .html/.htm, .md, .txt and pasted text (text you read as a page)
 *
 * A document's `sourceType` is its format; documents saved before formats existed are 'pdf', 'html' or 'paste'.
 */

export type ReaderFormat = 'pdf' | 'docx' | 'html' | 'md' | 'txt' | 'paste';
export type ReaderShelf = 'pdf' | 'html';

export const READER_ACCEPT =
  '.pdf,.docx,.html,.htm,.xhtml,.md,.markdown,.txt,.text,application/pdf,text/html,text/markdown,text/plain';
export const FORMATS_LABEL = 'PDF, Word (.docx), HTML, Markdown or text';

/** Per-format limits on what a browser can open comfortably. */
export const MAX_FILE_BYTES: Record<ReaderFormat, number> = {
  pdf: 50 * 1024 * 1024,
  docx: 30 * 1024 * 1024,
  html: 10 * 1024 * 1024,
  md: 10 * 1024 * 1024,
  txt: 10 * 1024 * 1024,
  paste: 5 * 1024 * 1024,
};

export function formatOfFile(name: string, mime = ''): ReaderFormat | null {
  const ext = /\.([^.]+)$/.exec(name.toLowerCase())?.[1] ?? '';
  if (ext === 'pdf' || mime === 'application/pdf') return 'pdf';
  if (ext === 'docx') return 'docx';
  if (ext === 'html' || ext === 'htm' || ext === 'xhtml' || mime === 'text/html') return 'html';
  if (ext === 'md' || ext === 'markdown' || mime === 'text/markdown') return 'md';
  if (ext === 'txt' || ext === 'text' || mime === 'text/plain') return 'txt';
  return null;
}

export function normalizeFormat(value: string | undefined | null): ReaderFormat {
  return (['pdf', 'docx', 'html', 'md', 'txt', 'paste'] as const).includes(value as ReaderFormat)
    ? (value as ReaderFormat)
    : 'pdf';
}

export function shelfOf(format: string | undefined | null): ReaderShelf {
  const f = normalizeFormat(format);
  return f === 'pdf' || f === 'docx' ? 'pdf' : 'html';
}

export const FORMAT_META: Record<ReaderFormat, { label: string; icon: string; tone: string }> = {
  pdf: {
    label: 'PDF',
    icon: 'DocumentIcon',
    tone: 'text-rose-600 dark:text-rose-400 bg-rose-500/10',
  },
  docx: {
    label: 'Word',
    icon: 'DocumentTextIcon',
    tone: 'text-sky-600 dark:text-sky-400 bg-sky-500/10',
  },
  html: {
    label: 'HTML',
    icon: 'CodeBracketIcon',
    tone: 'text-amber-600 dark:text-amber-400 bg-amber-500/10',
  },
  md: {
    label: 'Markdown',
    icon: 'HashtagIcon',
    tone: 'text-violet-600 dark:text-violet-400 bg-violet-500/10',
  },
  txt: {
    label: 'Text',
    icon: 'Bars3BottomLeftIcon',
    tone: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10',
  },
  paste: {
    label: 'Note',
    icon: 'ClipboardDocumentListIcon',
    tone: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10',
  },
};

export const SHELF_META: Record<ReaderShelf, { label: string; formats: string }> = {
  pdf: { label: 'PDF reader', formats: 'PDF and Word' },
  html: { label: 'HTML reader', formats: 'HTML, Markdown and text' },
};

/** What a "page" is called in a document of this format (for page pickers and AI targets). */
export function unitName(format: ReaderFormat, plural = false): string {
  if (format === 'pdf') return plural ? 'pages' : 'page';
  return plural ? 'parts' : 'part';
}
