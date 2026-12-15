'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Icon from '@/components/ui/AppIcon';
import { useUrlState } from '@/lib/navigation/urlState';
import { confirmDialog } from '@/lib/ui/confirm';
import { toast } from '@/lib/ui/toast';
import { DEMO_PDF_DOCUMENTS } from '../../data/sampleDocs';
import {
  FORMAT_META,
  FORMATS_LABEL,
  SHELF_META,
  shelfOf,
  type ReaderShelf,
} from '../../utils/formats';
import type { LibraryItem } from '../../utils/library';
import * as readerDb from '../../utils/readerDb';
import { readerCloudService } from '../../utils/readerAiService';
import { forgetThumb, getThumb, type Thumb } from '../../utils/thumbnails';
import LocalFolder from './LocalFolder';

export type StorageChoice = 'device' | 'cloud';

const VIEW_KEY = 'swipe-reader.view';
const STORAGE_KEY = 'swipe-reader.storage';

/** Today / Yesterday / This week / This month / "March 2026": the library's date shelves. */
function dateGroup(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86_400_000);
  if (diff <= 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (diff < 7) return 'This week';
  if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()) return 'This month';
  return d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

const readPref = <T extends string>(key: string, allowed: readonly T[], fallback: T): T => {
  try {
    const v = localStorage.getItem(key) as T | null;
    return v && allowed.includes(v) ? v : fallback;
  } catch {
    return fallback;
  }
};

/**
 * The Swipe Reader's home (`/swipe-reader`): a library like a Kindle's, every document you opened, on this device or
 * in your cloud library, newest first and shelved by date. Filter by reader (`?shelf=pdf|html`), grid or list, open a
 * file (kept on this device, or also saved to the cloud), paste a note, or pick a folder to list its files.
 */
export default function ReaderLibrary({
  items,
  cloudError,
  onRefresh,
  onOpenFile,
  importing,
}: {
  items: LibraryItem[] | null;
  cloudError: boolean;
  onRefresh: () => void;
  onOpenFile: (file: File, storage: StorageChoice) => void;
  importing: { label: string; pct: number } | null;
}) {
  const { get, update } = useUrlState();
  const shelfParam = get('shelf') || (get('tab') === 'html' ? 'html' : null);
  const shelf: ReaderShelf | 'all' =
    shelfParam === 'pdf' || shelfParam === 'html' ? shelfParam : 'all';
  const [view, setViewState] = useState<'grid' | 'list'>(() =>
    readPref(VIEW_KEY, ['grid', 'list'] as const, 'grid')
  );
  const [storage, setStorageState] = useState<StorageChoice>(() =>
    readPref(STORAGE_KEY, ['device', 'cloud'] as const, 'device')
  );
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  const setView = (v: 'grid' | 'list') => {
    setViewState(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* ignore */
    }
  };
  const setStorage = (s: StorageChoice) => {
    setStorageState(s);
    try {
      localStorage.setItem(STORAGE_KEY, s);
    } catch {
      /* ignore */
    }
  };

  const all = useMemo(() => items ?? [], [items]);
  const counts = {
    all: all.length,
    pdf: all.filter((i) => shelfOf(i.format) === 'pdf').length,
    html: 0,
  };
  counts.html = counts.all - counts.pdf;
  const shown = all.filter(
    (i) =>
      (shelf === 'all' || shelfOf(i.format) === shelf) &&
      (!query || i.name.toLowerCase().includes(query.toLowerCase()))
  );
  const groups = useMemo(() => {
    const out: Array<{ label: string; items: LibraryItem[] }> = [];
    for (const item of shown) {
      const label = dateGroup(item.date);
      const last = out[out.length - 1];
      if (last && last.label === label) last.items.push(item);
      else out.push({ label, items: [item] });
    }
    return out;
  }, [shown]);
  const libraryNames = useMemo(() => new Set(all.map((i) => i.name.toLowerCase())), [all]);

  const open = (id: string) => update({ doc: id, mode: null, card: null, shelf: null, tab: null });

  const remove = async (item: LibraryItem) => {
    const where =
      item.onDevice && item.inCloud
        ? 'from this device and your cloud library'
        : item.inCloud
          ? 'from your cloud library'
          : 'from this device';
    const ok = await confirmDialog({
      title: `Remove “${item.name}”?`,
      message: `It is deleted ${where}, with its reading progress.`,
      confirmLabel: 'Remove',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      if (item.inCloud && !item.id.startsWith('demo-'))
        await readerCloudService.deleteDocument(item.id);
      if (item.onDevice) await readerDb.deleteDocument(item.id);
      await forgetThumb(item.id);
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not remove it.');
    }
  };

  const shelfChip = (id: ReaderShelf | 'all', label: string, count: number) => (
    <button
      key={id}
      type="button"
      role="tab"
      aria-selected={shelf === id}
      onClick={() => update({ shelf: id === 'all' ? null : id, tab: null }, 'replace')}
      className={`flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-sm font-medium transition-colors ${
        shelf === id
          ? 'bg-foreground text-background'
          : 'bg-muted text-muted-foreground hover:text-foreground'
      }`}
    >
      {label}
      <span className={shelf === id ? 'opacity-70' : 'opacity-60'}>{count}</span>
    </button>
  );

  return (
    <div className="mx-auto w-full max-w-6xl space-y-[1.5rem] px-4 pb-[6rem] pt-4 sm:px-[1.5rem]">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-heading text-[1.75rem] font-semibold leading-tight tracking-[-0.02em] text-foreground sm:text-3xl">
            Swipe Reader
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Read PDFs, Word, HTML, Markdown and text as they are, then swipe through them or turn
            them into a workbook.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="grid grid-cols-2 gap-1 rounded-full border bg-muted p-1 text-xs"
            role="radiogroup"
            aria-label="Where to keep new files"
          >
            {(
              [
                { id: 'device', label: 'This device', icon: 'DevicePhoneMobileIcon' },
                { id: 'cloud', label: 'Cloud', icon: 'CloudIcon' },
              ] as const
            ).map((o) => (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={storage === o.id}
                onClick={() => setStorage(o.id)}
                className={`flex min-h-[34px] items-center justify-center gap-1 rounded-full px-3 font-medium ${
                  storage === o.id ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground'
                }`}
              >
                <Icon name={o.icon} size={14} />
                {o.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => update({ add: 'paste' })}
            className="flex min-h-[44px] items-center gap-1.5 rounded-full border px-4 text-sm font-medium text-foreground hover:bg-muted"
          >
            <Icon name="ClipboardDocumentListIcon" size={16} />
            Paste
          </button>
          <button
            type="button"
            disabled={!!importing}
            onClick={() => inputRef.current?.click()}
            className="flex min-h-[44px] items-center gap-1.5 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:opacity-60"
          >
            <Icon name="PlusIcon" size={18} />
            Open file
          </button>
          <input
            ref={inputRef}
            type="file"
            aria-label="Open a local document"
            tabIndex={-1}
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onOpenFile(file, storage);
              e.target.value = '';
            }}
          />
        </div>
      </header>

      <p className="-mt-3 text-xs text-muted-foreground">
        {storage === 'device'
          ? 'New files stay on this device and work offline. You can save any of them to the cloud later.'
          : 'New files are read here, kept on this device for offline reading, and saved to your cloud library.'}
      </p>

      {importing && (
        <div className="space-y-2 rounded-2xl border bg-card p-4" role="status">
          <div className="flex items-center gap-2 text-sm text-foreground">
            <Icon name="ArrowPathIcon" size={16} className="animate-spin text-muted-foreground" />
            {importing.label}
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary transition-all"
              style={{ width: `${importing.pct}%` }}
            />
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Reader" className="-mx-1 flex gap-1.5 overflow-x-auto px-1">
          {shelfChip('all', 'All', counts.all)}
          {shelfChip('pdf', SHELF_META.pdf.label, counts.pdf)}
          {shelfChip('html', SHELF_META.html.label, counts.html)}
        </div>
        <div className="ml-auto flex items-center gap-2">
          {all.length > 6 && (
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search"
              aria-label="Search the library"
              className="h-10 w-[10rem] rounded-full border bg-background px-4 text-base text-foreground sm:text-sm"
            />
          )}
          <div
            className="flex rounded-full border bg-muted p-1"
            role="radiogroup"
            aria-label="View"
          >
            {(['grid', 'list'] as const).map((v) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={view === v}
                aria-label={v === 'grid' ? 'Grid' : 'List'}
                onClick={() => setView(v)}
                className={`flex h-8 w-9 items-center justify-center rounded-full ${view === v ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground'}`}
              >
                <Icon name={v === 'grid' ? 'Squares2X2Icon' : 'ListBulletIcon'} size={16} />
              </button>
            ))}
          </div>
        </div>
      </div>
      {shelf !== 'all' && (
        <p className="-mt-3 text-xs text-muted-foreground">{SHELF_META[shelf].formats}</p>
      )}
      {cloudError && (
        <p className="-mt-3 flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400">
          <Icon name="CloudIcon" size={13} />
          The cloud library could not be reached; showing what is on this device.
        </p>
      )}

      {items === null ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="aspect-[3/4] animate-pulse rounded-2xl bg-muted" />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <div className="space-y-2 rounded-2xl border border-dashed p-8 text-center">
          <Icon name="BookOpenIcon" size={28} className="mx-auto text-muted-foreground" />
          <p className="font-medium text-foreground">
            {query ? 'Nothing matches.' : 'Nothing here yet.'}
          </p>
          <p className="text-sm text-muted-foreground">
            Open a {FORMATS_LABEL} file to start your library.
          </p>
        </div>
      ) : (
        groups.map((g) => (
          <section key={g.label} className="space-y-3" aria-label={g.label}>
            <h2 className="text-sm font-semibold text-muted-foreground">{g.label}</h2>
            {view === 'grid' ? (
              <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
                {g.items.map((item) => (
                  <li key={item.id}>
                    <GridItem
                      item={item}
                      onOpen={() => open(item.id)}
                      onRemove={() => remove(item)}
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <ul className="divide-y rounded-2xl border bg-card">
                {g.items.map((item) => (
                  <li key={item.id}>
                    <ListItem
                      item={item}
                      onOpen={() => open(item.id)}
                      onRemove={() => remove(item)}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))
      )}

      <LocalFolder
        libraryNames={libraryNames}
        onOpen={(file) => onOpenFile(file, storage)}
        busy={!!importing}
      />

      <section className="space-y-3" aria-label="Samples">
        <h2 className="text-sm font-semibold text-muted-foreground">Try a sample</h2>
        <div className="flex flex-wrap gap-2">
          {DEMO_PDF_DOCUMENTS.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => open(d.id)}
              className="rounded-full border bg-card px-3 py-2 text-left text-sm text-foreground hover:bg-muted"
            >
              {d.name}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

function Where({ item }: { item: LibraryItem }) {
  if (item.id.startsWith('demo-')) return <span>Sample</span>;
  return (
    <span className="inline-flex items-center gap-1">
      <Icon name={item.inCloud ? 'CloudIcon' : 'DevicePhoneMobileIcon'} size={12} />
      {item.inCloud ? (item.onDevice ? 'Cloud · offline' : 'Cloud') : 'Device'}
    </span>
  );
}

function RemoveButton({ onRemove, name }: { onRemove: () => void; name: string }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onRemove();
      }}
      aria-label={`Remove ${name}`}
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-rose-500"
    >
      <Icon name="TrashIcon" size={15} />
    </button>
  );
}

/** A document's cover (first PDF page, or its opening text as a small page), made on demand for files on this device. */
function useThumb(item: LibraryItem): Thumb | null {
  const [thumb, setThumb] = useState<Thumb | null>(null);
  useEffect(() => {
    if (!item.onDevice) return;
    let cancelled = false;
    getThumb(item.id).then((t) => !cancelled && setThumb(t));
    return () => {
      cancelled = true;
    };
  }, [item.id, item.onDevice]);
  return thumb;
}

function Cover({ item, thumb }: { item: LibraryItem; thumb: Thumb | null }) {
  const meta = FORMAT_META[item.format];
  if (thumb?.kind === 'image') {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- a local data URL, nothing for next/image to optimise
      <img src={thumb.data} alt="" className="h-full w-full object-cover object-top" />
    );
  }
  if (thumb?.kind === 'text') {
    return (
      <span className="block h-full overflow-hidden bg-white px-3 pt-10 text-left text-neutral-800 [mask-image:linear-gradient(to_bottom,#000_70%,transparent)] dark:bg-neutral-900 dark:text-neutral-200">
        {thumb.heading && (
          <span className="mb-1.5 block text-[10px] font-semibold leading-tight">
            {thumb.heading}
          </span>
        )}
        <span className="block whitespace-pre-line break-words text-[8px] leading-[1.45] opacity-80">
          {thumb.text}
        </span>
      </span>
    );
  }
  return (
    <span className={`flex h-full items-center justify-center ${meta.tone}`}>
      <Icon name={meta.icon} size={30} />
    </span>
  );
}

function GridItem({
  item,
  onOpen,
  onRemove,
}: {
  item: LibraryItem;
  onOpen: () => void;
  onRemove: () => void;
}) {
  const meta = FORMAT_META[item.format];
  const thumb = useThumb(item);
  return (
    <div className="group relative flex h-full flex-col">
      <button type="button" onClick={onOpen} className="flex w-full flex-col gap-2 text-left">
        <span className="relative block aspect-[3/4] w-full overflow-hidden rounded-2xl border bg-card shadow-sm transition-shadow group-hover:shadow-md">
          <Cover item={item} thumb={thumb} />
          <span className="absolute left-2 top-2 rounded-full bg-card shadow-sm">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${meta.tone}`}
            >
              <Icon name={meta.icon} size={12} />
              {meta.label}
            </span>
          </span>
          {item.progress !== undefined && (
            <span className="absolute inset-x-0 bottom-0 block h-1 bg-muted">
              <span className="block h-full bg-primary" style={{ width: `${item.progress}%` }} />
            </span>
          )}
        </span>
        <span className="line-clamp-3 break-words text-sm font-semibold leading-snug text-foreground">
          {item.name}
        </span>
        <span className="-mt-1 flex items-center justify-between text-[11px] text-muted-foreground">
          <Where item={item} />
          {item.progress !== undefined && <span>{item.progress}%</span>}
        </span>
      </button>
      <div className="absolute right-1.5 top-1.5 rounded-full bg-card shadow-sm opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100">
        <RemoveButton onRemove={onRemove} name={item.name} />
      </div>
    </div>
  );
}

function ListItem({
  item,
  onOpen,
  onRemove,
}: {
  item: LibraryItem;
  onOpen: () => void;
  onRemove: () => void;
}) {
  const meta = FORMAT_META[item.format];
  return (
    <div className="flex items-center gap-3 px-3 py-2.5">
      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 flex-1 items-center gap-3 text-left"
      >
        <span
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${meta.tone}`}
        >
          <Icon name={meta.icon} size={18} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block break-words text-sm font-medium text-foreground">{item.name}</span>
          <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            <span>{meta.label}</span>
            <Where item={item} />
            {item.totalPages && item.format === 'pdf' ? <span>{item.totalPages} pages</span> : null}
            {item.progress !== undefined && <span>{item.progress}% read</span>}
            <span>{new Date(item.date).toLocaleDateString()}</span>
          </span>
        </span>
      </button>
      <RemoveButton onRemove={onRemove} name={item.name} />
    </div>
  );
}
