'use client';

/**
 * htmlProcessor.ts — turns an HTML page (a saved .html file or pasted markup) into swipe cards.
 *
 * The markup is parsed with DOMParser, which never runs scripts or loads resources, and only its *text* is kept:
 * the reader renders plain text, so nothing from the page is ever injected as HTML. Headings (h1-h4) split the
 * page into sections; each section is chunked like pasted text and its cards are titled after the heading.
 */

import type { DocumentChunk, PdfDocument } from '../types';
import { processDocumentChunks } from './pdfProcessor';

export const MAX_HTML_BYTES = 10 * 1024 * 1024;

/**
 * Elements whose content is never reading material. Not `form`: old CMS and ASP.NET pages wrap the whole page in one,
 * so dropping it dropped the article (its controls are dropped one by one below).
 */
const DROP_SELECTOR = [
  'script',
  'style',
  'noscript',
  'template',
  'svg',
  'canvas',
  'iframe',
  'object',
  'embed',
  'nav',
  'button',
  'select',
  'input',
  'textarea',
  'dialog',
  '[hidden]',
  '[aria-hidden="true"]',
].join(',');

const HEADINGS = new Set(['H1', 'H2', 'H3', 'H4']);

/** Elements that end the current paragraph (everything else is inline and joins the running text). */
const BLOCKS = new Set([
  'ADDRESS',
  'ARTICLE',
  'ASIDE',
  'BLOCKQUOTE',
  'BODY',
  'DD',
  'DETAILS',
  'DIV',
  'DL',
  'DT',
  'FIELDSET',
  'FIGCAPTION',
  'FIGURE',
  'FOOTER',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'HEADER',
  'HR',
  'LI',
  'MAIN',
  'OL',
  'P',
  'PRE',
  'SECTION',
  'SUMMARY',
  'TABLE',
  'TBODY',
  'TD',
  'TFOOT',
  'TH',
  'THEAD',
  'TR',
  'UL',
  'BR',
  'CAPTION',
]);

export interface HtmlSection {
  heading?: string;
  paragraphs: string[];
}

export interface ParsedHtml {
  title?: string;
  sections: HtmlSection[];
}

/** Second pass when the first finds no text: only what can never be read (a page that hides its text until a
 *  script shows it still has the text in [hidden] / aria-hidden elements). */
const MINIMAL_DROP_SELECTOR = 'script,style,noscript,template';

const clean = (s: string) => s.replace(/[\s\u00a0]+/g, ' ').trim();

/**
 * The element to read: <main> or <article> when it holds the page's text (at least a fifth of it), else <body>.
 * An empty <main> (a layout shell, or a page whose article sits beside it) must not hide the whole page.
 */
function readingRoot(dom: Document): Element | null {
  const body = dom.body;
  if (!body) return null;
  const total = clean(body.textContent || '').length;
  for (const sel of ['main', 'article']) {
    const el = dom.querySelector(sel);
    if (el && total > 0 && clean(el.textContent || '').length >= total * 0.2) return el;
  }
  return body;
}

/** Splits a page into heading-led sections of plain-text paragraphs. */
export function parseHtmlSections(html: string): ParsedHtml {
  const strict = parseWith(html, DROP_SELECTOR);
  if (strict.sections.length > 0) return strict;
  return parseWith(html, MINIMAL_DROP_SELECTOR);
}

function parseWith(html: string, dropSelector: string): ParsedHtml {
  const dom = new DOMParser().parseFromString(html, 'text/html');
  dom.querySelectorAll(dropSelector).forEach((el) => el.remove());

  const root = readingRoot(dom);
  const sections: HtmlSection[] = [{ paragraphs: [] }];
  let inline = '';

  const current = () => sections[sections.length - 1];
  const flush = () => {
    const text = clean(inline);
    if (text) current().paragraphs.push(text);
    inline = '';
  };

  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      inline += node.textContent || '';
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as Element;
    const tag = el.tagName;

    if (HEADINGS.has(tag)) {
      flush();
      const heading = clean(el.textContent || '');
      if (heading) sections.push({ heading, paragraphs: [] });
      return;
    }
    if (tag === 'PRE') {
      flush();
      const code = (el.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
      if (code) current().paragraphs.push(code);
      return;
    }
    if (tag === 'IMG') {
      const alt = clean(el.getAttribute('alt') || '');
      if (alt) inline += ` [Image: ${alt}] `;
      return;
    }

    const isBlock = BLOCKS.has(tag);
    if (isBlock) flush();
    if (tag === 'LI') inline += '• ';
    el.childNodes.forEach(walk);
    if (isBlock) flush();
  };

  if (root) root.childNodes.forEach(walk);
  flush();

  const title = clean(dom.title || '') || sections.find((s) => s.heading)?.heading;
  return { title, sections: sections.filter((s) => s.paragraphs.length > 0 || s.heading).map((s) => s.paragraphs.length ? s : { ...s, paragraphs: [s.heading!] }) };
}

/** Builds a readable document (cards titled after their section heading) from heading-led sections. */
export function sectionsToDocument(
  docId: string,
  docTitle: string,
  sourceType: 'html' | 'docx' | 'md',
  sections: HtmlSection[]
): PdfDocument {
  if (sections.length === 0) {
    throw new Error('No readable text was found in this document.');
  }
  const chunks: DocumentChunk[] = [];
  for (const section of sections) {
    const text = section.paragraphs.join('\n\n');
    const part = processDocumentChunks(docId, docTitle, sourceType, [
      { pageNumber: 1, text },
    ]).chunks;
    part.forEach((chunk, i) => {
      if (section.heading) {
        const heading =
          section.heading.length > 60 ? `${section.heading.slice(0, 57)}...` : section.heading;
        chunk.title = i === 0 ? heading : `${heading} (cont.)`;
      }
      chunks.push(chunk);
    });
  }

  const totalChunks = chunks.length;
  chunks.forEach((chunk, i) => {
    chunk.chunkIndex = i + 1;
    chunk.id = `${docId}-chunk-${i + 1}`;
    chunk.totalChunks = totalChunks;
    chunk.pageNumber = undefined;
  });

  return {
    id: docId,
    name: docTitle,
    type: sourceType,
    sourceType,
    totalChunks,
    extractedText: sections
      .map((s) => [s.heading, ...s.paragraphs].filter(Boolean).join('\n\n'))
      .join('\n\n'),
    chunks,
    createdAt: new Date().toISOString(),
  };
}

/** Builds a readable document from HTML markup (a web page, or a Word file converted to HTML). */
export function processHtmlDocument(
  docId: string,
  html: string,
  fallbackTitle: string,
  sourceType: 'html' | 'docx' = 'html'
): PdfDocument {
  const { title, sections } = parseHtmlSections(html);
  const docTitle = (sourceType === 'docx' ? fallbackTitle : title || fallbackTitle).slice(0, 120);
  return sectionsToDocument(docId, docTitle, sourceType, sections);
}
