'use client';

import { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import Icon from '@/components/ui/AppIcon';
import type { PdfDocument } from '../../types';
import { normalizeFormat } from '../../utils/formats';
import PdfPages from './PdfPages';
import SandboxedHtml from './SandboxedHtml';

/** Raw HTML in Markdown (README-style `<p align="center">`, `<details>`, `<br>`) is never rendered as HTML, and showing
 *  it as literal tags read as noise: keep the text inside the tags and drop the tags (what the swipe cards do too). */
type MdNode = { type: string; value?: string; children?: MdNode[] };
function remarkHtmlAsText() {
  const strip = (v: string) =>
    v
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ')
      .trim();
  const walk = (node: MdNode, root: boolean) => {
    if (!node.children) return;
    node.children = node.children.flatMap((child): MdNode[] => {
      if (child.type !== 'html') {
        walk(child, false);
        return [child];
      }
      const text = strip(child.value || '');
      if (!text) return [];
      const leaf: MdNode = { type: 'text', value: text };
      return [root ? { type: 'paragraph', children: [leaf] } : leaf];
    });
  };
  return (tree: MdNode) => walk(tree, true);
}

/**
 * The Read view: the document as it was written, not its source.
 *   pdf → its real pages; docx / html → the page in a sandboxed frame; md → rendered Markdown (raw HTML ignored);
 *   txt / notes → the text. Without a rendered source (an old document, or a cloud PDF opened on another device) it
 *   shows the extracted text, page by page or section by section.
 * Reports the text the reader selects (for the AI panel) and, for a PDF, the page in view.
 */
export default function RenderedView({
  doc,
  blob,
  startPage,
  onPage,
  onSelection,
  fullScreen = false,
}: {
  doc: PdfDocument;
  blob: Blob | null;
  startPage?: number;
  onPage?: (page: number) => void;
  onSelection?: (text: string) => void;
  fullScreen?: boolean;
}) {
  const format = normalizeFormat(doc.sourceType);
  const [source, setSource] = useState<string | null>(null);
  const [pdfFailed, setPdfFailed] = useState(false);
  const [sourceError, setSourceError] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const onSelectionRef = useRef(onSelection);
  onSelectionRef.current = onSelection;

  useEffect(() => {
    let cancelled = false;
    setSource(null);
    setSourceError(false);
    setPdfFailed(false);
    if (blob && format !== 'pdf') {
      blob.text().then((t) => !cancelled && setSource(t)).catch(() => { if (!cancelled) setSourceError(true); });
    }
    return () => {
      cancelled = true;
    };
  }, [blob, format]);

  // A selection inside the reader (Markdown, text, or a PDF page's text layer).
  useEffect(() => {
    const onChange = () => {
      const sel = document.getSelection();
      const root = rootRef.current;
      if (!sel || !root) return;
      if (sel.isCollapsed) return; // keep the last selection until a new one is made (tapping a button clears it)
      if (sel.anchorNode && root.contains(sel.anchorNode))
        onSelectionRef.current?.(sel.toString().trim());
    };
    document.addEventListener('selectionchange', onChange);
    return () => document.removeEventListener('selectionchange', onChange);
  }, []);

  let body: React.ReactNode;
  if (sourceError) {
    body = <TextFallback doc={doc} pdfFailed={false} />;
  } else if (format === 'pdf' && blob && !pdfFailed) {
    body = (
      <PdfPages
        blob={blob}
        startPage={startPage}
        onPage={onPage}
        onFailed={() => setPdfFailed(true)}
      />
    );
  } else if ((format === 'html' || format === 'docx') && blob) {
    body =
      source === null ? (
        <Loading />
      ) : (
        <SandboxedHtml
          html={source}
          kind={format}
          title={doc.name}
          fullScreen={fullScreen}
          onSelection={(t) => t && onSelectionRef.current?.(t)}
        />
      );
  } else if (format === 'md' && blob) {
    body =
      source === null ? (
        <Loading />
      ) : (
        <article className="rd-prose mx-auto max-w-[70ch]">
          <ReactMarkdown
            remarkPlugins={[remarkGfm, remarkHtmlAsText]}
            components={{
              a: ({ node: _node, ...props }) => (
                <a {...props} target="_blank" rel="noopener noreferrer" />
              ),
            }}
          >
            {source}
          </ReactMarkdown>
        </article>
      );
  } else if ((format === 'txt' || format === 'paste') && blob) {
    body =
      source === null ? (
        <Loading />
      ) : (
        <article className="rd-prose rd-plain mx-auto max-w-[70ch]">{source}</article>
      );
  } else {
    body = <TextFallback doc={doc} pdfFailed={pdfFailed} />;
  }

  return <div ref={rootRef} className={fullScreen ? 'h-full' : undefined}>{body}</div>;
}

function Loading() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center" role="status">
      <Icon name="ArrowPathIcon" size={22} className="animate-spin text-muted-foreground" />
      <span className="sr-only">Opening</span>
    </div>
  );
}

/** The extracted text, grouped by page (PDF) or as titled sections. */
function TextFallback({ doc, pdfFailed }: { doc: PdfDocument; pdfFailed: boolean }) {
  const isPdf = normalizeFormat(doc.sourceType) === 'pdf';
  const groups: Array<{ key: string; heading?: string; paragraphs: string[] }> = [];
  for (const chunk of doc.chunks) {
    const key = isPdf ? `p${chunk.pageNumber ?? 0}` : chunk.id;
    const last = groups[groups.length - 1];
    if (isPdf && last && last.key === key) last.paragraphs.push(chunk.content);
    else
      groups.push({
        key,
        heading: isPdf ? (chunk.pageNumber ? `Page ${chunk.pageNumber}` : undefined) : chunk.title,
        paragraphs: [chunk.content],
      });
  }
  return (
    <div className="mx-auto max-w-[70ch] space-y-2">
      <p className="flex items-center gap-1.5 rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground">
        <Icon name="InformationCircleIcon" size={14} className="shrink-0" />
        {pdfFailed
          ? 'This PDF could not be drawn here, so its text is shown instead.'
          : isPdf
            ? 'The original file is not on this device, so the text is shown page by page.'
            : 'Showing the text of this document.'}
      </p>
      <article className="rd-prose">
        {groups.map((g) => (
          <section key={g.key} id={isPdf ? `rd-page-${g.key.slice(1)}` : undefined}>
            {g.heading && <h2>{g.heading}</h2>}
            {g.paragraphs.map((p, i) => (
              <p key={i} className="rd-plain">
                {p}
              </p>
            ))}
          </section>
        ))}
      </article>
    </div>
  );
}
