'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { prepareHtml } from '../../utils/htmlPreview';

/**
 * An HTML page (or a Word file converted to HTML) shown as the page itself, safely:
 *
 * - `sandbox` without allow-scripts: no script in the page ever runs, inline handlers included. allow-same-origin
 *   (safe without scripts) only lets this page read the frame's text selection for the AI panel and size the frame.
 * - A Content-Security-Policy in the document as a second lock (no scripts, no forms, no frames, no plugins).
 * - External links open in a new tab; fragment links remain in the frame.
 *
 * `kind="docx"` adds a reading stylesheet in the app's colours (a converted Word file has no styles of its own);
 * an HTML page keeps its own look. Interactive preview is a separate opaque-origin sandbox (never same-origin).
 */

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
  return prepareHtml(source, kind === 'docx' ? docxStyles() : '', false);
}

export default function SandboxedHtml({
  html,
  kind,
  title,
  onSelection,
  fullScreen = false,
}: {
  html: string;
  kind: 'html' | 'docx';
  title: string;
  /** The text selected inside the page ('' when the selection is cleared). */
  onSelection?: (text: string) => void;
  fullScreen?: boolean;
}) {
  const ref = useRef<HTMLIFrameElement | null>(null);
  const [height, setHeight] = useState(600);
  const [interactive, setInteractive] = useState(false);
  const canInteract = kind === 'html' && /<script\b|\son\w+\s*=/i.test(html);
  const active = canInteract && interactive;
  const srcDoc = useMemo(() => active ? prepareHtml(html, '', true) : wrap(html, kind), [html, kind, active]);
  const onSelectionRef = useRef(onSelection);
  onSelectionRef.current = onSelection;

  useEffect(() => {
    const frame = ref.current;
    if (!frame || active) return;
    let observer: ResizeObserver | null = null;
    let cleanup = () => {};
    const onLoad = () => {
      observer?.disconnect();
      cleanup();
      const doc = frame.contentDocument;
      if (!doc) return;
      const measure = () => setHeight(Math.max(320, doc.body?.scrollHeight || 0));
      if (kind === 'docx' && !fullScreen) {
        measure();
        observer = new ResizeObserver(measure);
        if (doc.body) observer.observe(doc.body);
      }
      const onSel = () => onSelectionRef.current?.(doc.getSelection()?.toString().trim() || '');
      doc.addEventListener('selectionchange', onSel);
      // Images load late: measure again when each one arrives.
      const images = kind === 'docx' && !fullScreen ? Array.from(doc.images) : [];
      images.forEach((img) => img.addEventListener('load', measure));
      cleanup = () => { doc.removeEventListener('selectionchange', onSel); images.forEach((img) => img.removeEventListener('load', measure)); };
    };
    frame.addEventListener('load', onLoad);
    if (frame.contentDocument?.readyState === 'complete') onLoad();
    return () => {
      frame.removeEventListener('load', onLoad);
      observer?.disconnect();
      cleanup();
    };
  }, [srcDoc, active, kind, fullScreen]);

  return (
    <div className={fullScreen ? 'flex h-full min-h-0 flex-col' : 'space-y-2'}>
      {canInteract && <div className="flex shrink-0 flex-wrap items-center gap-2 px-2 py-1">
        <button type="button" aria-pressed={interactive} onClick={() => setInteractive(!interactive)} className="min-h-[44px] rounded-full border px-3 text-sm font-medium">{interactive ? 'Static preview' : 'Interactive preview'}</button>
        <span className="text-xs text-muted-foreground">{interactive ? 'Isolated local scripts; external resources are restricted.' : 'For trusted workbooks that need JavaScript.'}</span>
      </div>}
      <iframe
        key={active ? 'interactive' : 'static'}
        ref={ref}
        title={title}
        srcDoc={srcDoc}
        sandbox={active ? 'allow-scripts' : 'allow-same-origin allow-popups allow-popups-to-escape-sandbox'}
        referrerPolicy="no-referrer"
        className={`block w-full min-h-0 border-0 ${fullScreen ? 'flex-1' : 'rounded-xl'} ${kind === 'html' ? 'bg-white' : ''}`}
        style={fullScreen ? undefined : { height: kind === 'html' ? 'calc(100dvh - 120px)' : height }}
      />
    </div>
  );
}
