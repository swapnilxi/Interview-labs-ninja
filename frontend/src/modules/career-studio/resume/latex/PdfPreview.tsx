"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { loadPdfJs } from "@/modules/swipe-pdf-reader/utils/pdfProcessor";

export default function PdfPreview({ url, pages }: { url: string; pages: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [page, setPage] = useState(1);
  const [shownPage, setShownPage] = useState<number>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let loading: PDFDocumentLoadingTask;
    void loadPdfJs().then(async (pdfjs) => {
      if (!active) return;
      loading = pdfjs.getDocument({ url, isEvalSupported: false }) as PDFDocumentLoadingTask;
      const document = await loading.promise;
      if (active) setPdf(document);
    }).catch(() => {
      if (active) setFailed(true);
    });
    return () => {
      active = false;
      void loading?.destroy().catch(() => {});
    };
  }, [url]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!pdf || !canvas) return;

    let active = true;
    let render: RenderTask;
    void pdf.getPage(page).then(async (pdfPage) => {
      if (!active) return;
      const viewport = pdfPage.getViewport({ scale: 1.5 });
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      render = pdfPage.render({ canvas, viewport });
      await render.promise;
      pdfPage.cleanup();
      if (active) setShownPage(page);
    }).catch(() => {
      if (active) setFailed(true);
    });
    return () => {
      active = false;
      render?.cancel();
    };
  }, [pdf, page]);

  return (
    <div className="space-y-3">
      {pages > 1 && !failed && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)} className="min-h-10 rounded-md border border-border px-3 disabled:opacity-50">
            Previous
          </button>
          <span aria-live="polite">Page {page} of {pages}</span>
          <button type="button" disabled={page === pages} onClick={() => setPage(page + 1)} className="min-h-10 rounded-md border border-border px-3 disabled:opacity-50">
            Next
          </button>
        </div>
      )}
      {failed ? (
        <p className="preview-placeholder">PDF preview is unavailable. Use the PDF download or HTML preview.</p>
      ) : (
        <>
          {shownPage !== page && <p className="preview-placeholder" role="status">Rendering page {page}…</p>}
          <canvas
            ref={canvasRef}
            role="img"
            aria-label={`Generated PDF, page ${page} of ${pages}`}
            hidden={shownPage !== page}
            className="h-auto w-full rounded-md border border-border bg-white"
          />
        </>
      )}
    </div>
  );
}
