/**
 * fe-apis/pdf/documentById.ts
 *
 *   GET    /api/pdf/documents/[id]  — a document the caller may see, with its chunks (and its source, if kept)
 *   DELETE /api/pdf/documents/[id]  — remove it (an owned document only by its owner)
 *
 * Twin of get_pdf_document_by_id / delete_pdf_document in backend/modules/swipe_pdf_reader/db.py.
 */

import { NextResponse } from 'next/server';
import { getSQLiteDatabase } from '../_shared/db';
import { ensurePdfTables, VISIBLE_TO } from './schema';

export function handleGetDocumentById(id: string, userId: number): NextResponse {
  try {
    const res = getSQLiteDatabase('lab_ninja');
    if (!res) {
      return NextResponse.json({ detail: 'Cloud document not found.' }, { status: 404 });
    }
    const { db } = res;
    ensurePdfTables(db);

    const docRow = db
      .prepare(
        `SELECT id, name, file_path as filePath, total_pages as totalPages,
                total_chunks as totalChunks, extracted_text as extractedText,
                created_at as createdAt, updated_at as updatedAt,
                COALESCE(format, 'pdf') as format, raw_content as rawContent
         FROM pdf_documents
         WHERE id = ? AND ${VISIBLE_TO}`
      )
      .get(id, userId) as Record<string, unknown> | undefined;

    if (!docRow) {
      return NextResponse.json({ detail: 'Cloud document not found.' }, { status: 404 });
    }

    const chunkRows = db
      .prepare(
        `SELECT id, document_id as documentId, chunk_index as chunkIndex,
                page_number as pageNumber, title, content
         FROM pdf_chunks
         WHERE document_id = ?
         ORDER BY chunk_index ASC`
      )
      .all(id) as Record<string, unknown>[];

    const { format, rawContent, ...doc } = docRow;
    const chunks = chunkRows.map((c) => ({
      ...c,
      pageNumber: format === 'pdf' ? c.pageNumber : undefined,
      documentTitle: doc.name,
      totalChunks: doc.totalChunks,
      text: c.content,
    }));

    return NextResponse.json({
      ...doc,
      type: format,
      sourceType: format,
      ...(rawContent ? { rawContent } : {}),
      source: 'cloud',
      syncStatus: 'synced',
      chunks,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Database error';
    return NextResponse.json({ detail: msg }, { status: 500 });
  }
}

export function handleDeleteDocumentById(id: string, userId: number): NextResponse {
  try {
    const res = getSQLiteDatabase('lab_ninja');
    if (res) {
      const { db } = res;
      ensurePdfTables(db);
      const row = db
        .prepare(`SELECT id FROM pdf_documents WHERE id = ? AND ${VISIBLE_TO}`)
        .get(id, userId);
      if (!row) {
        return NextResponse.json({ detail: 'Cloud document not found.' }, { status: 404 });
      }
      db.prepare('DELETE FROM pdf_chunks WHERE document_id = ?').run(id);
      db.prepare('DELETE FROM pdf_documents WHERE id = ?').run(id);
    }
  } catch (err) {
    console.warn('[fe-api/pdf/documentById] Delete error:', err);
  }

  return NextResponse.json({ status: 'deleted', id });
}
