'use client';

import React from 'react';
import Icon from '@/components/ui/AppIcon';
import { DocumentChunk } from '../types';

interface PdfChunkCardItemProps {
  chunk: DocumentChunk;
  documentTitle: string;
  sourceType?: 'pdf' | 'paste' | 'html' | 'docx' | 'md' | 'txt';
}

export default function PdfChunkCardItem({
  chunk,
  documentTitle,
  sourceType = 'pdf',
}: PdfChunkCardItemProps) {
  return (
    <div className="w-full h-full flex flex-col bg-card border border-border rounded-3xl shadow-xl overflow-hidden select-none relative">
      {/* Header Banner */}
      <div className="px-5 pt-4 pb-3 border-b mix-border-border/60 mix-bg-primary/5 flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl mix-bg-primary/10 lab-ink flex items-center justify-center shrink-0">
            <Icon name={sourceType === 'pdf' ? 'DocumentIcon' : sourceType === 'html' ? 'CodeBracketIcon' : 'ClipboardDocumentListIcon'} size={18} />
          </div>
          <div className="min-w-0">
            <h4 className="text-xs font-bold text-foreground truncate max-w-[180px]" title={documentTitle}>
              {documentTitle}
            </h4>
            <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground font-medium">
              <span>Chunk {chunk.chunkIndex} / {chunk.totalChunks}</span>
              {sourceType === 'pdf' && chunk.pageNumber && (
                <>
                  <span className="mix-text-muted-foreground/40">•</span>
                  <span className="lab-ink font-semibold">Page {chunk.pageNumber}</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Progress pill & indicator */}
        <div className="flex items-center gap-1.5 px-3 py-1 rounded-full mix-bg-primary/10 border mix-border-primary/20 lab-ink text-xs font-bold">
          <span>{Math.round((chunk.chunkIndex / chunk.totalChunks) * 100)}%</span>
          <span className="text-[10px] text-muted-foreground font-normal">progress</span>
        </div>
      </div>

      {/* Main Content Body */}
      {/* overscroll-contain stops the page from bouncing once the card text
          reaches its end — otherwise the swipe gesture fights the scroll. */}
      <div className="flex-1 min-h-0 p-5 overflow-y-auto overscroll-contain scrollbar-clean flex flex-col justify-between space-y-4">
        <div>
          {/* Card Title */}
          <h3 className="font-heading text-lg font-bold text-foreground mb-3 leading-snug">
            {chunk.title}
          </h3>

          {/* Paragraph Content */}
          <p className="text-sm mix-text-foreground/90 leading-relaxed whitespace-pre-wrap break-words">
            {chunk.content}
          </p>
        </div>

        {/* Key Takeaway Box */}
        {/* Documents imported before 2026-12-07 carry a placeholder ("Key point from chunk 3"): not a takeaway. */}
        {chunk.keyTakeaway && !/^Key point from chunk \d+$/.test(chunk.keyTakeaway) && (
          <div className="p-3.5 rounded-2xl mix-bg-muted/50 border mix-border-border/80 mt-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold lab-ink mb-1">
              <Icon name="LightBulbIcon" size={14} />
              <span>Key Takeaway</span>
            </div>
            <p className="text-xs mix-text-foreground/80 leading-relaxed font-medium">
              {chunk.keyTakeaway}
            </p>
          </div>
        )}

        {/* Highlight terms pills */}
        {chunk.highlightTerms && chunk.highlightTerms.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {chunk.highlightTerms.map((term, i) => (
              <span
                key={i}
                className="px-2 py-0.5 rounded-md bg-secondary text-secondary-foreground text-[10px] font-medium"
              >
                #{term}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Swipe hints footer */}
      <div className="px-5 py-2.5 border-t mix-border-border/50 mix-bg-muted/20 flex items-center justify-between text-[11px] text-muted-foreground font-medium">
        <span className="flex items-center gap-1.5">
          <Icon name="ArrowLeftIcon" size={13} className="mix-text-muted-foreground/70" /> Swipe left for next
        </span>
        <span className="flex items-center gap-1.5">
          Swipe right for back <Icon name="ArrowRightIcon" size={13} className="mix-text-muted-foreground/70" />
        </span>
      </div>
    </div>
  );
}
