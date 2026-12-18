'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import Icon from '@/components/ui/AppIcon';
import { apiJson } from '@/lib/http/apiClient';
import styles from './workspace.module.css';

export const endpoint = '/dsa/study-groups/v2';
export const btn =
  styles.control +
  ' inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm text-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50';
export const primary =
  styles.control +
  ' inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-primary px-3 py-2 text-sm font-medium text-primary-foreground focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50';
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
  const titleId = useId();
  useEffect(() => {
    const node = dialog.current;
    const opener = document.activeElement;
    node.showModal();
    return () => {
      node.close();
      if (
        opener instanceof HTMLElement &&
        opener.isConnected &&
        document.activeElement === document.body
      ) {
        opener.focus({ preventScroll: true });
      }
    };
  }, []);
  const dismiss = () => {
    dialog.current?.close();
    close();
  };
  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
      className={styles.sheet}
    >
      <header className={styles.sheetHeader}>
        <button
          type="button"
          onClick={dismiss}
          className={
            styles.control +
            ' focus-ring grid h-[44px] w-[44px] place-items-center rounded-full bg-muted'
          }
          aria-label="Close"
        >
          <Icon name="XMarkIcon" size={18} />
        </button>
        <h2 id={titleId} className={styles.sheetTitle + ' text-base font-semibold'}>
          {title}
        </h2>
      </header>
      <div className={styles.sheetBody}>{children}</div>
    </dialog>
  );
}
