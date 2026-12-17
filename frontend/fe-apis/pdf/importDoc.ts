/**
 * fe-apis/pdf/importDoc.ts
 *
 * POST /api/pdf/import: keep a document the browser already read (any format) in the cloud, for the caller only.
 * The reader extracts and chunks every file on the device (pdf.js, the DOCX/HTML/Markdown readers), so the server
 * stores what it was sent instead of parsing the file again; the result is the same on every device. Twin of
 * import_document in backend/modules/swipe_pdf_reader/router.py: same limits, texts and stored rows.
 */

import { NextResponse } from 'next/server';
import { getSQLiteDatabase } from '../_shared/db';
import { ensurePdfTables } from './schema';
import { handleGetDocumentById } from './documentById';

export const IMPORT_FORMATS = ['pdf', 'docx', 'html', 'md', 'txt', 'paste'] as const;
export const IMPORT_LIMITS = {
  name: 200,
  chunks: 5000,
  chunkTitle: 200,
  chunkContent: 20_000,
  text: 2_000_000,
  raw: 2_000_000,
  pages: 10_000,
} as const;

type Row = Record<string, unknown>;

export class ImportError extends Error {
  status: number;
  constructor(status: number, detail: string) {
    super(detail);
    this.status = status;
  }
}

const cpLength = (value: string): number => Array.from(value).length;
const isObject = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isWhole = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value);

export interface ImportedDoc {
  name: string;
  format: string;
  totalPages: number | null;
  extractedText: string;
  rawContent: string | null;
  chunks: Array<{ chunkIndex: number; pageNumber: number | null; title: string; content: string }>;
}

/** The document to store, or an ImportError with the text to answer with. */
export function normalizeImport(payload: unknown): ImportedDoc {
  if (!isObject(payload)) throw new ImportError(422, 'Send the document as a JSON object.');
  const format = payload.format;
  if (typeof format !== 'string' || !(IMPORT_FORMATS as readonly string[]).includes(format)) {
    throw new ImportError(422, 'Format must be one of: pdf, docx, html, md, txt, paste.');
  }
  const rawName =
    // eslint-disable-next-line no-control-regex -- removing control characters is the point
    typeof payload.name === 'string' ? payload.name.replace(/[\u0000-\u001f\u007f]/g, '') : '';
  const name = Array.from(rawName.replace(/^[ ]+|[ ]+$/g, ''))
    .slice(0, IMPORT_LIMITS.name)
    .join('');
  if (!name) throw new ImportError(422, 'Give the document a name.');

  let totalPages: number | null = null;
  if (format === 'pdf') {
    const pages = payload.totalPages;
    if (!isWhole(pages) || pages < 1 || pages > IMPORT_LIMITS.pages) {
      throw new ImportError(422, 'A PDF needs its page count.');
    }
    totalPages = pages;
  }

  const text = payload.extractedText;
  if (typeof text !== 'string') throw new ImportError(422, 'Send the extracted text.');
  if (cpLength(text) > IMPORT_LIMITS.text) {
    throw new ImportError(413, 'This document is too long to keep in the cloud.');
  }

  let rawContent: string | null = null;
  if (payload.rawContent !== undefined && payload.rawContent !== null) {
    if (typeof payload.rawContent !== 'string')
      throw new ImportError(422, 'The source must be text.');
    if (cpLength(payload.rawContent) > IMPORT_LIMITS.raw) {
      throw new ImportError(413, 'The source of this document is too large to keep in the cloud.');
    }
    rawContent = payload.rawContent || null;
  }

  const rawChunks = payload.chunks;
  if (!Array.isArray(rawChunks) || rawChunks.length === 0) {
    throw new ImportError(422, 'Send the document as a non-empty list of chunks.');
  }
  if (rawChunks.length > IMPORT_LIMITS.chunks) {
    throw new ImportError(413, 'This document has too many chunks to keep in the cloud.');
  }
  const chunks = rawChunks.map((item: unknown, i: number) => {
    if (!isObject(item) || typeof item.content !== 'string' || typeof item.title !== 'string') {
      throw new ImportError(422, 'Every chunk needs a title and its text.');
    }
    if (cpLength(item.content) > IMPORT_LIMITS.chunkContent) {
      throw new ImportError(422, 'A chunk is too long.');
    }
    const page = item.pageNumber;
    return {
      chunkIndex: i + 1,
      pageNumber:
        format === 'pdf' && isWhole(page) && page >= 1 && page <= (totalPages ?? 0) ? page : null,
      title:
        Array.from(item.title).slice(0, IMPORT_LIMITS.chunkTitle).join('') || `Section ${i + 1}`,
      content: item.content,
    };
  });

  return { name, format, totalPages, extractedText: text, rawContent, chunks };
}

export async function handleImportDocument(
  request: Request,
  userId: number
): Promise<NextResponse> {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ detail: 'Send the document as a JSON object.' }, { status: 422 });
  }
  let doc: ImportedDoc;
  try {
    doc = normalizeImport(payload);
  } catch (err) {
    if (err instanceof ImportError)
      return NextResponse.json({ detail: err.message }, { status: err.status });
    throw err;
  }

  const res = getSQLiteDatabase('lab_ninja');
  if (!res)
    return NextResponse.json({ detail: 'The cloud library is not available.' }, { status: 503 });
  const { db } = res;
  ensurePdfTables(db);

  const id = `cloud-${doc.format}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const now = new Date().toISOString();
  db.exec('BEGIN');
  try {
    db.prepare(
      `INSERT INTO pdf_documents
        (id, name, file_path, total_pages, total_chunks, extracted_text, created_at, updated_at, format, raw_content, owner_id)
       VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      doc.name,
      doc.totalPages ?? 1,
      doc.chunks.length,
      doc.extractedText,
      now,
      now,
      doc.format,
      doc.rawContent,
      userId
    );
    const insert = db.prepare(
      `INSERT INTO pdf_chunks (id, document_id, chunk_index, page_number, title, content)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    for (const c of doc.chunks) {
      insert.run(
        `${id}-chunk-${c.chunkIndex}`,
        id,
        c.chunkIndex,
        c.pageNumber ?? 1,
        c.title,
        c.content
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return handleGetDocumentById(id, userId);
}
