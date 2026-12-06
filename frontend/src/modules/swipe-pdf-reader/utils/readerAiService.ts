import { apiJson } from '@/lib/http/apiClient';
import { defaultAIRequestFields } from '@/lib/services/settingsService';
import type {
  WorkbookBlock,
  WorkbookContent,
  WorkbookSection,
} from '@/modules/ai-lms/workbooks/types';
import type { PdfDocument } from '../types';

/**
 * The Swipe Reader's AI endpoints (`/api/pdf/ai/*`, the same paths in fastapi and nextjs-api mode). Each call sends
 * what the AI needs with it, plus the AI settings from Config; the server stores nothing.
 */

export type AssistAction = 'explain' | 'simplify' | 'summarize' | 'key_points' | 'ask';

function post<T>(path: string, body: Record<string, unknown>): Promise<T> {
  return apiJson<T>(`/api/pdf/ai/${path}`, {
    method: 'POST',
    body: JSON.stringify({ ...defaultAIRequestFields(), ...body }),
  });
}

export const readerAiService = {
  assist(
    action: AssistAction,
    title: string,
    text: string,
    question = ''
  ): Promise<{ text: string }> {
    return post('assist', { action, title, text, question });
  },

  /** Plan the chapters (one call). Every chapter comes back pending. */
  outline(
    title: string,
    instructions: string,
    parts: string[]
  ): Promise<{ content: WorkbookContent }> {
    return post('workbook/outline', { title, instructions, parts });
  },

  /** Write ONE chapter from its own parts. Only ever called for the chapter the reader asked for. */
  section(
    title: string,
    instructions: string,
    sections: WorkbookSection[],
    index: number,
    parts: string[]
  ): Promise<{ blocks: WorkbookBlock[] }> {
    const section = sections[index];
    return post('workbook/section', {
      title,
      instructions,
      sections: sections.map((s) => ({ title: s.title, summary: s.summary, goals: s.goals })),
      index,
      section_id: section.id,
      material: parts.slice(section.from - 1, section.to).join('\n\n'),
    });
  },

  explain(
    title: string,
    sectionTitle: string,
    block: WorkbookBlock,
    question: string
  ): Promise<{ text: string }> {
    return post('workbook/explain', { title, section_title: sectionTitle, block, question });
  },
};

/** The reader's cloud library (`/api/pdf/*`). */
export const readerCloudService = {
  /** Keep a document read on this device in the cloud; answers with the stored document (a new id). */
  importDocument(doc: PdfDocument, rawContent: string | null): Promise<PdfDocument> {
    return apiJson<PdfDocument>('/api/pdf/import', {
      method: 'POST',
      body: JSON.stringify({
        name: doc.name,
        format: doc.sourceType,
        totalPages: doc.sourceType === 'pdf' ? doc.totalPages || 1 : undefined,
        extractedText: doc.extractedText || doc.chunks.map((c) => c.content).join('\n\n'),
        rawContent,
        chunks: doc.chunks.map((c) => ({
          title: c.title,
          content: c.content,
          pageNumber: c.pageNumber,
        })),
      }),
    });
  },
  deleteDocument(id: string): Promise<unknown> {
    return apiJson(`/api/pdf/documents/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
};
