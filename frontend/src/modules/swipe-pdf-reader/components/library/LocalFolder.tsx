'use client';

/* eslint-disable @typescript-eslint/no-explicit-any -- the File System Access API is not in TypeScript's DOM types yet. */

import { useCallback, useEffect, useRef, useState } from 'react';
import Icon from '@/components/ui/AppIcon';
import { formatOfFile, FORMAT_META, type ReaderFormat } from '../../utils/formats';
import { readerStore } from '../../utils/readerStore';
import { embedLocalHtmlAssets } from '../../utils/localHtmlAssets';

interface FolderFile {
  name: string;
  path: string;
  format: ReaderFormat;
  size: number;
  modified: number;
  handle?: any;
  file?: File;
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
  out: FolderFile[] = [],
  assets = new Map<string, any>()
): Promise<FolderFile[]> {
  for await (const entry of dir.values()) {
    if (out.length >= MAX_FILES || assets.size >= 2000) break;
    if (entry.name.startsWith('.')) continue;
    if (entry.kind === 'directory') {
      if (depth < MAX_DEPTH) await listFolder(entry, `${prefix}${entry.name}/`, depth + 1, out, assets);
      continue;
    }
    assets.set(prefix + entry.name, entry);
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
 * "Files on this device": the readable files (PDF, Word, HTML, Markdown, text) in a folder the person picks, up to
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
  const [opening, setOpening] = useState(false);
  const [filter, setFilter] = useState('');
  const filePicker = useRef<HTMLInputElement>(null);
  const assetsRef = useRef(new Map<string, any>());
  const folderPicker = useRef<HTMLInputElement | null>(null);
  const [folderName, setFolderName] = useState('');

  const load = useCallback(async (dir: any) => {
    setLoading(true);
    setError(null);
    try {
      const assets = new Map<string, any>();
      const list = await listFolder(dir, '', 0, [], assets);
      assetsRef.current = assets;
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
    setError(null);
    if (!canOpenFolder()) {
      folderPicker.current?.click();
      return;
    }
    try {
      const dir = await (window as any).showDirectoryPicker({ id: 'swipe-reader', mode: 'read' });
      setHandle(dir);
      setFolderName('');
      readerStore.setValue(FOLDER_KEY, dir).catch(() => {});
      load(dir);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      folderPicker.current?.click();
      setError('If your app cannot select a folder, use Choose file instead.');
    }
  };

  const allow = async () => {
    if (!handle) return;
    try {
      const state = await handle.requestPermission?.({ mode: 'read' });
      if (state === 'granted') load(handle);
      else setError('Folder access was not granted. Choose a file instead.');
    } catch { setError('Folder access is unavailable. Choose a file instead.'); }
  };

  const forget = async () => {
    await readerStore.deleteValue(FOLDER_KEY).catch(() => {});
    setHandle(null);
    setFolderName('');
    assetsRef.current.clear();
    setFiles(null);
    setNeedsPermission(false);
  };

  const selectFiles = (selected: FileList | null) => {
    if (!selected?.length) return;
    const all = Array.from(selected);
    const next: FolderFile[] = [];
    assetsRef.current = new Map(all.slice(0, 2000).map(file => [(file.webkitRelativePath || file.name), file]));
    for (const file of all) {
      const format = formatOfFile(file.name, file.type);
      if (!format || next.length >= MAX_FILES) continue;
      next.push({ name: file.name, path: file.webkitRelativePath || file.name, format,
        size: file.size, modified: file.lastModified, file });
    }
    setHandle(null);
    setNeedsPermission(false);
    setFolderName((all[0].webkitRelativePath || '').split('/')[0] || 'Selected files');
    setFiles(next.sort((a, b) => b.modified - a.modified));
    setError(null);
  };

  const openPicked = async (f: FolderFile) => {
    setOpening(true);
    try {
      const file = f.file ?? await f.handle.getFile();
      if (f.format !== 'html') { onOpen(file); return; }
      const enriched = await embedLocalHtmlAssets(file, f.path, async (path) => {
        const asset = assetsRef.current.get(path);
        return asset instanceof File ? asset : asset ? await asset.getFile() : null;
      }).catch(() => file);
      onOpen(enriched);
    } catch {
      setError('This file could not be read. Choose it again.');
    } finally { setOpening(false); }
  };

  const shown = (files ?? []).filter(
    (f) => !filter || f.path.toLowerCase().includes(filter.toLowerCase())
  );

  return (
    <section
      className="space-y-3 rounded-2xl border bg-card p-4"
      aria-label="Files on this device"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Icon name="FolderOpenIcon" size={18} className="text-muted-foreground" />
        <h2 className="text-sm font-semibold text-foreground">Files on this device</h2>
        {(handle || folderName) && <span className="truncate text-xs text-muted-foreground">· {handle?.name || folderName}</span>}
        <div className="flex flex-wrap gap-1.5 sm:ml-auto">
          <button type="button" disabled={busy || opening} onClick={() => filePicker.current?.click()} className="min-h-[44px] rounded-full border px-3 text-sm font-medium disabled:opacity-50">Choose file</button>
          <input ref={filePicker} type="file" className="sr-only" tabIndex={-1} aria-label="Choose a local file" onChange={(e) => { const file = e.target.files?.[0]; if (file) onOpen(file); e.target.value = ''; }} />
          <input ref={(el) => { folderPicker.current = el; el?.setAttribute('webkitdirectory', ''); }} type="file" multiple className="sr-only" tabIndex={-1} aria-label="Choose a local folder" onChange={(e) => { selectFiles(e.target.files); e.target.value = ''; }} />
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
            disabled={busy || opening}
            className="min-h-[44px] rounded-full border px-3 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50"
          >
            {handle || folderName ? 'Change folder' : 'Choose folder'}
          </button>
          {(handle || folderName) && (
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

      {!handle && !folderName && (
        <p className="text-sm text-muted-foreground">
          Choose a file or folder from Downloads or Documents. Folder access depends on your browser or app; if it is unavailable, choose a file instead.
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
                      disabled={busy || opening}
                      onClick={() => openPicked(f)}
                      className="min-h-[44px] shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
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
