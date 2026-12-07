'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

/**
 * An HTML page (or a Word file converted to HTML) shown as the page itself, safely:
 *
 * - `sandbox` without allow-scripts: no script in the page ever runs, inline handlers included. allow-same-origin
 *   (safe without scripts) only lets this page read the frame's text selection for the AI panel and size the frame.
 * - A Content-Security-Policy in the document as a second lock (no scripts, no forms, no frames, no plugins).
 * - Links open in a new tab (`<base target="_blank">` + allow-popups), never inside the frame.
 *
 * `kind="docx"` adds a reading stylesheet in the app's colours (a converted Word file has no styles of its own);
 * an HTML page keeps its own look.
 */

const CSP =
  "default-src 'none'; img-src data: blob: https: http:; media-src data: blob: https: http:; " +
  "style-src 'unsafe-inline' https: http:; font-src data: https: http:; form-action 'none'; frame-src 'none'";

function docxStyles(): string {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  const fg = v('--color-foreground', '#111');
  const muted = v('--color-muted-foreground', '#666');
  const border = v('--color-border', '#ddd');
  const bg = v('--color-background', '#fff');
  const accent = v('--lab-accent', v('--color-primary', '#2563eb'));
  return `
    html { color-scheme: light dark; }
    body { margin: 0; padding: 4px 2px 24px; background: ${bg}; color: ${fg};
      font: 17px/1.75 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; overflow-wrap: anywhere; }
    h1, h2, h3, h4, h5, h6 { line-height: 1.3; font-weight: 600; margin: 1.6em 0 0.5em; }
    h1 { font-size: 1.75rem; margin-top: 0.3em; } h2 { font-size: 1.375rem; } h3 { font-size: 1.15rem; }
    p, ul, ol, table, blockquote { margin: 0 0 1em; }
    ul, ol { padding-left: 1.4em; }
    a { color: ${accent}; }
    img { max-width: 100%; height: auto; }
    table { border-collapse: collapse; width: 100%; display: block; overflow-x: auto; }
    td, th { border: 1px solid ${border}; padding: 0.4em 0.6em; vertical-align: top; }
    blockquote { border-left: 3px solid ${border}; padding-left: 1em; color: ${muted}; }`;
}

function wrap(source: string, kind: 'html' | 'docx'): string {
  // Scripts never run here (sandbox + CSP); removing them also spares the console one "Blocked script" error each.
  const html = source.replace(/<script\b[\s\S]*?<\/script\s*>/gi, '');
  const head =
    `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${CSP}">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1"><base target="_blank">` +
    (kind === 'docx'
      ? `<style>${docxStyles()}</style>`
      : '<style>html,body{max-width:100%;} img,video{max-width:100%;height:auto;}</style>');
  // A full page keeps its own <head>; ours goes first so the CSP applies before anything else is read.
  if (/<head[\s>]/i.test(html)) return html.replace(/<head([^>]*)>/i, `<head$1>${head}`);
  if (/<html[\s>]/i.test(html))
    return html.replace(/<html([^>]*)>/i, `<html$1><head>${head}</head>`);
  return `<!doctype html><html><head>${head}</head><body>${html}</body></html>`;
}

export default function SandboxedHtml({
  html,
  kind,
  title,
  onSelection,
}: {
  html: string;
  kind: 'html' | 'docx';
  title: string;
  /** The text selected inside the page ('' when the selection is cleared). */
  onSelection?: (text: string) => void;
}) {
  const ref = useRef<HTMLIFrameElement | null>(null);
  const [height, setHeight] = useState(600);
  const srcDoc = useMemo(() => wrap(html, kind), [html, kind]);
  const onSelectionRef = useRef(onSelection);
  onSelectionRef.current = onSelection;

  useEffect(() => {
    const frame = ref.current;
    if (!frame) return;
    let observer: ResizeObserver | null = null;
    let cleanup = () => {};
    const onLoad = () => {
      const doc = frame.contentDocument;
      if (!doc) return;
      const measure = () => setHeight(Math.max(320, doc.documentElement.scrollHeight + 8));
      measure();
      observer = new ResizeObserver(measure);
      observer.observe(doc.documentElement);
      const onSel = () => onSelectionRef.current?.(doc.getSelection()?.toString().trim() || '');
      doc.addEventListener('selectionchange', onSel);
      // Images load late: measure again when each one arrives.
      doc.querySelectorAll('img').forEach((img) => img.addEventListener('load', measure));
      cleanup = () => doc.removeEventListener('selectionchange', onSel);
    };
    frame.addEventListener('load', onLoad);
    return () => {
      frame.removeEventListener('load', onLoad);
      observer?.disconnect();
      cleanup();
    };
  }, [srcDoc]);

  return (
    <iframe
      ref={ref}
      title={title}
      srcDoc={srcDoc}
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      referrerPolicy="no-referrer"
      className={`block w-full rounded-xl border-0 ${kind === 'html' ? 'bg-white' : ''}`}
      style={{ height }}
    />
  );
}
