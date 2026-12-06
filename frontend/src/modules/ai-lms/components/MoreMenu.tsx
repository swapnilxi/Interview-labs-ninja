'use client';

import React, { useRef, useState } from 'react';
import Icon from '@/components/ui/AppIcon';
import Popover from '@/components/ui/Popover';

export interface MoreMenuItem {
  label: string;
  onSelect: () => void;
  icon?: string;
  disabled?: boolean;
  /** Shown in the destructive colour (the action still asks for confirmation itself). */
  destructive?: boolean;
}

/** A quiet "More" button opening a small action menu (the shared Popover: Escape, outside click, arrow keys and
 *  focus back to the button). Renders nothing when there are no items. */
export default function MoreMenu({
  items,
  label = 'More',
  size = 'sm',
}: {
  items: MoreMenuItem[];
  /** Accessible name, e.g. "More actions for Module 2". */
  label?: string;
  size?: 'sm' | 'md';
}) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement>(null);
  if (items.length === 0) return null;

  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        title="More"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center justify-center rounded-lg border border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground transition-colors ${
          size === 'md' ? 'h-9 w-9' : 'h-8 w-8'
        }`}
      >
        <Icon name="EllipsisHorizontalIcon" size={16} />
      </button>
      <Popover
        open={open}
        anchorRef={anchorRef}
        onClose={() => setOpen(false)}
        label={label}
        className="min-w-[12rem] rounded-xl border border-border bg-card p-1 shadow-lg"
      >
        {items.map((item) => (
          <button
            key={item.label}
            type="button"
            role="menuitem"
            disabled={item.disabled}
            onClick={() => {
              setOpen(false);
              item.onSelect();
            }}
            className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-muted focus:bg-muted focus:outline-none disabled:opacity-50 ${
              item.destructive ? 'text-destructive' : 'text-foreground'
            }`}
          >
            {item.icon && <Icon name={item.icon} size={15} />}
            <span>{item.label}</span>
          </button>
        ))}
      </Popover>
    </>
  );
}
