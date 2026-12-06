export interface PdfDocument {
  id: string;
  name: string;
  type?: 'pdf' | 'paste' | 'html' | 'docx' | 'md' | 'txt';
  sourceType: 'pdf' | 'paste' | 'html' | 'docx' | 'md' | 'txt';
  totalPages?: number;
  totalChunks: number;
  extractedText: string;
  chunks: DocumentChunk[];
  createdAt: string;
  updatedAt?: string;
  lastOpenedAt?: string;
  /** Where it is kept: only on this device, or in the cloud library (and cached here once opened). */
  source?: 'local' | 'cloud';
  /** A cloud document's rendered source (HTML / Markdown / text), when the server kept it. */
  rawContent?: string;
}

export interface DocumentChunk {
  id: string;
  documentId: string;
  documentTitle: string;
  chunkIndex: number;
  totalChunks: number;
  pageNumber?: number;
  title: string;
  content: string;
  text?: string;
  keyTakeaway?: string;
  highlightTerms?: string[];
}

export interface ProcessingState {
  status: 'idle' | 'uploading' | 'processing' | 'success' | 'error';
  progress: number; // 0 to 100
  message?: string;
  document?: PdfDocument;
  error?: string;
}

// Bookmark is defined and owned by readerDb — re-exported here for
// components that import from types.ts for convenience.
export type { Bookmark } from './utils/readerDb';
