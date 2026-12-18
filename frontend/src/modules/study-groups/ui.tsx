'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import Icon from '@/components/ui/AppIcon';
import { apiJson } from '@/lib/http/apiClient';

export const endpoint = '/dsa/study-groups/v2';
export const btn =
  'inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm text-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50';
export const primary =
  'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-primary px-3 py-2 text-sm font-medium text-primary-foreground focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50';
export const input =
  'mt-1 min-h-[44px] w-full min-w-0 rounded-xl border bg-background px-3 py-2 text-sm text-foreground';
export const card = 'min-w-0 rounded-2xl border bg-card p-4 sm:p-5';
export const label = 'block min-w-0 text-sm font-medium';

export type Save = (
  action: string,
  fields: Record<string, unknown>
) => Promise<Record<string, unknown>>;

export function groupQuery(groupId: string, options: Record<string, string> = {}) {
  return endpoint + '?' + new URLSearchParams({ group: groupId, ...options });
}

export function groupAction(action: string, fields: Record<string, unknown>) {
  return apiJson<Record<string, unknown>>(endpoint, {
    method: 'POST',
    body: JSON.stringify({ action, ...fields }),
  });
}

export function Sheet({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => {
      node.close();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      className="fixed bottom-0 top-auto m-0 max-h-[85dvh] w-full max-w-none overflow-y-auto rounded-t-3xl border bg-card p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-foreground shadow-2xl backdrop:bg-black/55 sm:inset-0 sm:m-auto sm:max-w-xl sm:rounded-3xl"
    >
      <header className="mb-4 flex items-center justify-between gap-3">
        <h2 className="break-words text-lg font-semibold">{title}</h2>
        <button type="button" onClick={close} className={btn} aria-label="Close">
          <Icon name="XMarkIcon" size={18} />
        </button>
      </header>
      {children}
    </dialog>
  );
}
