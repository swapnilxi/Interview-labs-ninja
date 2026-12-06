/**
 * fe-apis/pdf/schema.ts
 *
 * The cloud reader tables (twin of backend/modules/swipe_pdf_reader/db.py's init_pdf_db). `format` says which reader
 * opens the document (pdf, docx, html, md, txt, paste; NULL = an old PDF), `raw_content` keeps the source of an
 * HTML / Markdown / text / Word document so it can be shown rendered on another device, and `owner_id` scopes it to
 * the person who uploaded it (NULL = uploaded before documents were per user: visible to everyone, as before).
 */

type Db = {
  prepare(sql: string): {
    run(...params: unknown[]): unknown;
    all(...params: unknown[]): unknown[];
  };
};

export function ensurePdfTables(db: Db): void {
  db.prepare(
    `CREATE TABLE IF NOT EXISTS pdf_documents (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      file_path TEXT,
      total_pages INTEGER DEFAULT 1,
      total_chunks INTEGER DEFAULT 0,
      extracted_text TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`
  ).run();
  db.prepare(
    `CREATE TABLE IF NOT EXISTS pdf_chunks (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL,
      chunk_index INTEGER NOT NULL,
      page_number INTEGER DEFAULT 1,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      FOREIGN KEY (document_id) REFERENCES pdf_documents(id) ON DELETE CASCADE
    )`
  ).run();
  const columns = new Set(
    (db.prepare('PRAGMA table_info(pdf_documents)').all() as Array<{ name: string }>).map(
      (c) => c.name
    )
  );
  if (!columns.has('format')) db.prepare('ALTER TABLE pdf_documents ADD COLUMN format TEXT').run();
  if (!columns.has('raw_content'))
    db.prepare('ALTER TABLE pdf_documents ADD COLUMN raw_content TEXT').run();
  if (!columns.has('owner_id'))
    db.prepare('ALTER TABLE pdf_documents ADD COLUMN owner_id INTEGER').run();
}

/** The rows a user may see: their own, and the old ones nobody owns. */
export const VISIBLE_TO = '(owner_id IS NULL OR owner_id = ?)';
