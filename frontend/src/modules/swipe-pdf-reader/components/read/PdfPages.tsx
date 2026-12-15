'use client';

import { useEffect, useRef, useState } from 'react';
import Icon from '@/components/ui/AppIcon';
import { loadPdfJsLib, openPdfForRendering } from '../../utils/pdfProcessor';

/**
 * A PDF as its real pages: each page is drawn by pdf.js when it comes near the screen (and dropped again far away, so
 * a 500-page book does not hold 500 canvases), with pdf.js's text layer on top so its text can be selected. Reports
 * the page most in view, and starts at `startPage`.
 */
export default function PdfPages({
  blob,
  startPage,
  onPage,
  onFailed,
}: {
  blob: Blob;
  startPage?: number;
  onPage?: (page: number) => void;
  /** pdf.js could not open the file: the parent shows the text instead. */
  onFailed?: () => void;
}) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [pdf, setPdf] = useState<any>(null);
  const [sizes, setSizes] = useState<Array<{ w: number; h: number }>>([]);
  const [width, setWidth] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onPageRef = useRef(onPage);
  onPageRef.current = onPage;
  const onFailedRef = useRef(onFailed);
  onFailedRef.current = onFailed;

  // Open the file and read every page's size (cheap) so the column has its full height before anything is drawn.
  useEffect(() => {
    let cancelled = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let doc: any = null;
    (async () => {
      try {
        doc = await openPdfForRendering(await blob.arrayBuffer());
        if (cancelled) { await doc.destroy?.(); return; }
        // Show at once with page 1's size for every page, then correct the others in the background (a long book
        // would otherwise wait for every page to be read first).
        const first = (await doc.getPage(1)).getViewport({ scale: 1 });
        if (cancelled) return;
        const out = Array.from({ length: doc.numPages }, () => ({
          w: first.width,
          h: first.height,
        }));
        setSizes(out.slice());
        setPdf(doc);
        let changed = false;
        for (let i = 2; i <= doc.numPages; i++) {
          const vp = (await doc.getPage(i)).getViewport({ scale: 1 });
          if (cancelled) return;
          if (vp.width !== out[i - 1].w || vp.height !== out[i - 1].h) {
            out[i - 1] = { w: vp.width, h: vp.height };
            changed = true;
          }
          if (changed && (i % 25 === 0 || i === doc.numPages)) {
            setSizes(out.slice());
            changed = false;
          }
        }
      } catch {
        if (!cancelled) onFailedRef.current?.();
      }
    })();
    return () => {
      cancelled = true;
      doc?.destroy?.();
    };
  }, [blob]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(Math.min(el.clientWidth, 900)));
    ro.observe(el);
    setWidth(Math.min(el.clientWidth, 900));
    return () => ro.disconnect();
  }, []);

  // Jump to the remembered page once the layout exists.
  const jumped = useRef(false);
  useEffect(() => {
    if (jumped.current || !pdf || !width || !startPage || startPage <= 1) return;
    jumped.current = true;
    requestAnimationFrame(() => {
      document.getElementById(`rd-page-${startPage}`)?.scrollIntoView({ block: 'start' });
    });
  }, [pdf, width, startPage]);

  // The page most in view.
  useEffect(() => {
    if (!pdf) return;
    const ratios = new Map<number, number>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          ratios.set(Number((e.target as HTMLElement).dataset.page), e.intersectionRatio);
        let best = 0;
        let bestRatio = 0;
        ratios.forEach((r, p) => {
          if (r > bestRatio) {
            bestRatio = r;
            best = p;
          }
        });
        if (best) onPageRef.current?.(best);
      },
      { threshold: [0, 0.25, 0.5, 0.75, 1] }
    );
    containerRef.current?.querySelectorAll('[data-page]').forEach((n) => io.observe(n));
    return () => io.disconnect();
  }, [pdf, width]);

  if (!pdf) {
    return (
      <div
        ref={containerRef}
        className="flex min-h-[40vh] items-center justify-center"
        role="status"
      >
        <Icon name="ArrowPathIcon" size={22} className="animate-spin text-muted-foreground" />
        <span className="sr-only">Opening the PDF</span>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="space-y-4">
      {sizes.map((size, i) => (
        <PdfPage key={i} pdf={pdf} number={i + 1} size={size} width={width} />
      ))}
    </div>
  );
}

function PdfPage({
  pdf,
  number,
  size,
  width,
}: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  pdf: any;
  number: number;
  size: { w: number; h: number };
  width: number;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [near, setNear] = useState(false);
  const scale = width ? width / size.w : 1;
  const height = size.h * scale;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), {
      rootMargin: '1200px 0px',
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!near || !el || !width) return;
    let cancelled = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let task: any = null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let textLayer: any = null;
    (async () => {
      const page = await pdf.getPage(number);
      if (cancelled) return;
      const viewport = page.getViewport({ scale });
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width * ratio);
      canvas.height = Math.floor(viewport.height * ratio);
      const layer = document.createElement('div');
      layer.className = 'textLayer';
      el.replaceChildren(canvas, layer);
      el.style.setProperty('--scale-factor', String(scale));
      el.style.setProperty('--total-scale-factor', String(scale));
      task = page.render({
        canvas,
        canvasContext: canvas.getContext('2d'),
        viewport,
        transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : undefined,
      });
      try {
        await task.promise;
      } catch {
        if (!cancelled) el.textContent = 'This page could not be displayed. Reopen the document to retry.';
        return;
      }
      try {
        if (cancelled) return;
        const lib = await loadPdfJsLib();
        textLayer = new lib.TextLayer({
          textContentSource: page.streamTextContent(),
          container: layer,
          viewport,
        });
        await textLayer.render();
      } catch {
        // Keep the rendered canvas even if text selection is unavailable.
      }
    })().catch(() => { if (!cancelled) el.textContent = 'This page could not be displayed. Reopen the document to retry.'; });
    return () => {
      cancelled = true;
      task?.cancel?.();
      textLayer?.cancel?.();
      el.replaceChildren();
    };
  }, [near, pdf, number, scale, width]);

  return (
    <div
      id={`rd-page-${number}`}
      data-page={number}
      ref={ref}
      className="rd-page"
      style={{ width: width || '100%', height: width ? height : 400 }}
      aria-label={`Page ${number}`}
    />
  );
}
