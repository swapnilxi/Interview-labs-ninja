'use client';

import { useState } from 'react';
import Icon from '@/components/ui/AppIcon';

/**
 * `/swipe-reader?add=paste`: paste text or Markdown as a new document (a page of its own, not a dialog). Markdown
 * (headings, lists) is recognised and shown rendered in the Read view.
 */
export default function PasteNote({
  onCancel,
  onCreate,
  busy,
}: {
  onCancel: () => void;
  onCreate: (title: string, text: string) => void;
  busy: boolean;
}) {
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  return (
    <div className="mx-auto w-full max-w-2xl space-y-4 px-4 pb-[6rem] pt-4">
      <button
        type="button"
        onClick={onCancel}
        className="flex h-10 items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground"
      >
        <Icon name="ChevronLeftIcon" size={18} />
        Library
      </button>
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Paste a note</h1>
        <p className="text-sm text-muted-foreground">
          Plain text or Markdown. It is kept on this device.
        </p>
      </div>
      <label className="block space-y-1">
        <span className="text-xs font-medium text-muted-foreground">Title</span>
        <input
          value={title}
          maxLength={120}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. System design notes"
          className="w-full rounded-xl border bg-background px-3.5 py-2.5 text-base text-foreground focus:outline-none focus:ring-2 focus:mix-ring-primary/40 sm:text-sm"
        />
      </label>
      <label className="block space-y-1">
        <span className="text-xs font-medium text-muted-foreground">Text</span>
        <textarea
          rows={14}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Paste here…"
          className="w-full resize-y rounded-xl border bg-background px-3.5 py-2.5 text-base text-foreground focus:outline-none focus:ring-2 focus:mix-ring-primary/40 sm:text-sm"
        />
      </label>
      <button
        type="button"
        disabled={!text.trim() || busy}
        onClick={() => onCreate(title.trim() || 'Pasted note', text)}
        className="flex min-h-[44px] items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
      >
        <Icon name="BookOpenIcon" size={16} />
        Save and read
      </button>
    </div>
  );
}
