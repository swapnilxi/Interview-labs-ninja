'use client';

/**
 * readerStore.ts — the Swipe Reader's own IndexedDB database (`labninja-swipe-reader`), next to the documents store
 * (`swipePdfDb`): interactive workbooks made from a document, and the folder the person picked to list local files.
 * Everything stays on this device; nothing here is sent to the server except what an AI call needs.
 */

import type { WorkbookContent } from '@/modules/ai-lms/workbooks/types';
import type { ProgressState } from '@/modules/ai-lms/workbooks/progress';

const DB_NAME = 'labninja-swipe-reader';
const DB_VERSION = 1;

export interface WorkbookScope {
  /** 'all' = the whole document; 'range' = units from..to (1-based, inclusive). */
  kind: 'all' | 'range';
  from: number;
  to: number;
  /** What a unit is: a PDF page, or a part (card) of any other document. */
  unit: 'page' | 'part';
}

export interface ReaderWorkbook {
  id: string;
  docId: string;
  docName: string;
  title: string;
  instructions: string;
  scope: WorkbookScope;
  /** The material split into numbered parts (workbookGen.splitSource); chapters point at runs of them. */
  parts: string[];
  content: WorkbookContent | null;
  progress: ProgressState;
  createdAt: string;
  updatedAt: string;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined')
    return Promise.reject(new Error('This browser cannot store data.'));
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('workbooks')) {
          const store = db.createObjectStore('workbooks', { keyPath: 'id' });
          store.createIndex('docId', 'docId', { unique: false });
        }
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null;
        reject(req.error);
      };
    });
  }
  return dbPromise;
}

function run<T>(
  store: string,
  mode: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest
): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(store, mode);
        const req = fn(tx.objectStore(store));
        req.onsuccess = () => resolve(req.result as T);
        req.onerror = () => reject(req.error);
      })
  );
}

export const readerStore = {
  async listWorkbooks(docId?: string): Promise<ReaderWorkbook[]> {
    const all = await run<ReaderWorkbook[]>('workbooks', 'readonly', (s) =>
      docId ? s.index('docId').getAll(docId) : s.getAll()
    );
    return all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },
  getWorkbook(id: string): Promise<ReaderWorkbook | undefined> {
    return run<ReaderWorkbook | undefined>('workbooks', 'readonly', (s) => s.get(id));
  },
  async saveWorkbook(wb: ReaderWorkbook): Promise<void> {
    await run('workbooks', 'readwrite', (s) => s.put(wb));
  },
  async deleteWorkbook(id: string): Promise<void> {
    await run('workbooks', 'readwrite', (s) => s.delete(id));
  },
  /** A document moved to a new id (kept in the cloud): its workbooks follow it. */
  async moveWorkbooks(fromDocId: string, toDocId: string, docName: string): Promise<void> {
    for (const wb of await readerStore.listWorkbooks(fromDocId)) {
      await readerStore.saveWorkbook({ ...wb, docId: toDocId, docName });
    }
  },
  getValue<T>(key: string): Promise<T | undefined> {
    return run<T | undefined>('kv', 'readonly', (s) => s.get(key));
  },
  async setValue(key: string, value: unknown): Promise<void> {
    await run('kv', 'readwrite', (s) => s.put(value, key));
  },
  async deleteValue(key: string): Promise<void> {
    await run('kv', 'readwrite', (s) => s.delete(key));
  },
};
