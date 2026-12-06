'use client';

/* eslint-disable @typescript-eslint/no-explicit-any -- the File System Access API is not in TypeScript's DOM types yet. */

import { useCallback, useEffect, useState } from 'react';
import Icon from '@/components/ui/AppIcon';
import { formatOfFile, FORMAT_META, type ReaderFormat } from '../../utils/formats';
import { readerStore } from '../../utils/readerStore';

interface FolderFile {
  name: string;
  path: string;
  format: ReaderFormat;
  size: number;
  modified: number;
  handle: any;
}

const FOLDER_KEY = 'folder';
const MAX_FILES = 500;
const MAX_DEPTH = 3;

/** Whether this browser can list a folder's files (Chrome and Edge on a computer; not Safari, Firefox or Android). */
export const canOpenFolder = (): boolean =>
  typeof window !== 'undefined' && typeof (window as any).showDirectoryPicker === 'function';

async function listFolder(
  dir: any,
  prefix = '',
  depth = 0,
  out: FolderFile[] = []
): Promise<FolderFile[]> {
  for await (const entry of dir.values()) {
    if (out.length >= MAX_FILES) break;
    if (entry.name.startsWith('.')) continue;
    if (entry.kind === 'directory') {
      if (depth < MAX_DEPTH) await listFolder(entry, `${prefix}${entry.name}/`, depth + 1, out);
      continue;
    }
    const format = formatOfFile(entry.name);
    if (!format) continue;
    try {
      const file: File = await entry.getFile();
      out.push({
        name: entry.name,
        path: prefix + entry.name,
        format,
        size: file.size,
        modified: file.lastModified,
        handle: entry,
      });
    } catch {
      /* unreadable: skip */
    }
  }
  return out;
}

const sizeLabel = (bytes: number) =>
  bytes > 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/**
 * "Files on this computer": the readable files (PDF, Word, HTML, Markdown, text) in a folder the person picks, up to
 * three folders deep. The browser only shows files in a folder chosen here; the choice is remembered (the browser
 * asks again for permission on a later visit). Opening a file reads it like any other, on this device.
 */
export default function LocalFolder({
  libraryNames,
  onOpen,
  busy,
}: {
  /** Names already on the shelves (so a file that is already there says so). */
  libraryNames: Set<string>;
  onOpen: (file: File) => void;
  busy: boolean;
}) {
  const [handle, setHandle] = useState<any>(null);
  const [files, setFiles] = useState<FolderFile[] | null>(null);
  const [needsPermission, setNeedsPermission] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState('');

  const load = useCallback(async (dir: any) => {
    setLoading(true);
    setError(null);
    try {
      const list = await listFolder(dir);
      list.sort((a, b) => b.modified - a.modified);
      setFiles(list);
      setNeedsPermission(false);
    } catch {
      setError('This folder could not be read.');
    } finally {
      setLoading(false);
    }
  }, []);

  // The folder picked on an earlier visit: list it at once if the browser still allows it.
  useEffect(() => {
    if (!canOpenFolder()) return;
    readerStore
      .getValue<any>(FOLDER_KEY)
      .then(async (saved) => {
        if (!saved) return;
        setHandle(saved);
        const state = await saved.queryPermission?.({ mode: 'read' });
        if (state === 'granted') load(saved);
        else setNeedsPermission(true);
      })
      .catch(() => {});
  }, [load]);

  const pick = async () => {
    try {
      const dir = await (window as any).showDirectoryPicker({ id: 'swipe-reader', mode: 'read' });
      setHandle(dir);
      readerStore.setValue(FOLDER_KEY, dir).catch(() => {});
      load(dir);
    } catch {
      /* cancelled */
    }
  };

  const allow = async () => {
    if (!handle) return;
    const state = await handle.requestPermission?.({ mode: 'read' });
    if (state === 'granted') load(handle);
  };

  const forget = async () => {
    await readerStore.deleteValue(FOLDER_KEY).catch(() => {});
    setHandle(null);
    setFiles(null);
    setNeedsPermission(false);
  };

  if (!canOpenFolder()) return null;

  const shown = (files ?? []).filter(
    (f) => !filter || f.path.toLowerCase().includes(filter.toLowerCase())
  );

  return (
    <section
      className="space-y-3 rounded-2xl border bg-card p-4"
      aria-label="Files on this computer"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Icon name="FolderOpenIcon" size={18} className="text-muted-foreground" />
        <h2 className="text-sm font-semibold text-foreground">Files on this computer</h2>
        {handle && <span className="truncate text-xs text-muted-foreground">· {handle.name}</span>}
        <div className="ml-auto flex gap-1.5">
          {handle && files && (
            <button
              type="button"
              onClick={() => load(handle)}
              className="rounded-full px-3 py-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              Refresh
            </button>
          )}
          <button
            type="button"
            onClick={pick}
            className="rounded-full bg-muted px-3 py-1.5 text-xs font-medium text-foreground hover:mix-bg-muted/70"
          >
            {handle ? 'Change folder' : 'Choose a folder'}
          </button>
          {handle && (
            <button
              type="button"
              onClick={forget}
              className="rounded-full px-3 py-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              Forget
            </button>
          )}
        </div>
      </div>

      {!handle && (
        <p className="text-sm text-muted-foreground">
          Choose a folder (Documents, Downloads…) to see its PDF, Word, HTML, Markdown and text
          files here. Nothing is uploaded; opening a file reads it on this computer.
        </p>
      )}
      {needsPermission && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          The browser needs your permission again to show this folder.
          <button
            type="button"
            onClick={allow}
            className="rounded-full bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
          >
            Show files
          </button>
        </div>
      )}
      {loading && <p className="text-sm text-muted-foreground">Looking for files…</p>}
      {error && <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}

      {files &&
        !loading &&
        (files.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No PDF, Word, HTML, Markdown or text files in this folder.
          </p>
        ) : (
          <>
            {files.length > 8 && (
              <input
                type="search"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder={`Filter ${files.length} files…`}
                className="w-full rounded-xl border bg-background px-3 py-2 text-base text-foreground sm:text-sm"
              />
            )}
            <ul className="max-h-[22rem] divide-y overflow-y-auto">
              {shown.map((f) => {
                const meta = FORMAT_META[f.format];
                const inLibrary = libraryNames.has(f.name.toLowerCase());
                return (
                  <li key={f.path} className="flex items-center gap-3 py-2">
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${meta.tone}`}
                    >
                      <Icon name={meta.icon} size={15} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm text-foreground">{f.path}</p>
                      <p className="text-xs text-muted-foreground">
                        {meta.label} · {sizeLabel(f.size)} ·{' '}
                        {new Date(f.modified).toLocaleDateString()}
                        {inLibrary ? ' · In your library' : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => onOpen(await f.handle.getFile())}
                      className="shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
                    >
                      Open
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        ))}
    </section>
  );
}
