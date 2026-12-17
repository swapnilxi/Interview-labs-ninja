/**
 * fe-apis/pdf/documents.ts
 *
 * GET /api/pdf/documents: the cloud documents the caller may see (their own and the old unowned ones), newest first.
 * Twin of get_all_pdf_documents in backend/modules/swipe_pdf_reader/db.py.
 */

import { NextResponse } from 'next/server';
import { getSQLiteDatabase } from '../_shared/db';
import { ensurePdfTables, VISIBLE_TO } from './schema';

export function handleListDocuments(userId: number): NextResponse {
  try {
    const res = getSQLiteDatabase('lab_ninja');
    if (!res) return NextResponse.json([]);
    const { db } = res;
    ensurePdfTables(db);

    const rows = db
      .prepare(
        `SELECT id, name, file_path as filePath, total_pages as totalPages,
                total_chunks as totalChunks, created_at as createdAt, updated_at as updatedAt,
                COALESCE(format, 'pdf') as format,
                CASE WHEN raw_content IS NOT NULL AND raw_content != '' THEN 1 ELSE 0 END as hasRaw
         FROM pdf_documents
         WHERE ${VISIBLE_TO}
         ORDER BY datetime(created_at) DESC`
      )
      .all(userId) as Record<string, unknown>[];

    const docs = rows.map(({ format, hasRaw, ...r }) => ({
      ...r,
      type: format,
      sourceType: format,
      hasRaw: Boolean(hasRaw),
      source: 'cloud',
      syncStatus: 'synced',
    }));

    return NextResponse.json(docs);
  } catch (err) {
    console.warn('[fe-api/pdf/documents] SQLite query fallback:', err);
    return NextResponse.json([]);
  }
}
