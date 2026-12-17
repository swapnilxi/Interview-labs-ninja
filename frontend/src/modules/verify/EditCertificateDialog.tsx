'use client';

import { useId, useState } from 'react';
import Modal from '@/components/ui/Modal';
import type { VerifyCertificate } from './verifyService';

type Fields = Pick<
  VerifyCertificate,
  'serial_no' | 'holder_name' | 'title' | 'issued_at' | 'status'
>;
const inputClass =
  'min-h-11 w-full rounded-xl border border-border bg-background px-3.5 py-2 text-sm text-foreground';

export default function EditCertificateDialog({
  certificate,
  onClose,
  onSave,
}: {
  certificate: VerifyCertificate;
  onClose: () => void;
  onSave: (changes: Fields) => Promise<void>;
}) {
  const titleId = useId();
  const statusLabelId = useId();
  const [fields, setFields] = useState<Fields>(() => ({
    serial_no: certificate.serial_no,
    holder_name: certificate.holder_name,
    title: certificate.title,
    issued_at: certificate.issued_at,
    status: certificate.status,
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const serialChanged =
    fields.serial_no.trim().toLowerCase() !== certificate.serial_no.toLowerCase();
  const setField = <K extends keyof Fields>(key: K, value: Fields[K]) =>
    setFields((previous) => ({ ...previous, [key]: value }));

  return (
    <Modal
      isOpen
      onClose={() => {
        if (!saving) onClose();
      }}
      labelledBy={titleId}
      className="w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-xl sm:p-6"
    >
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (saving || !fields.serial_no.trim()) return;
          setSaving(true);
          setError(null);
          try {
            await onSave({
              serial_no: fields.serial_no.trim(),
              holder_name: fields.holder_name.trim(),
              title: fields.title.trim(),
              issued_at: fields.issued_at.trim(),
              status: fields.status,
            });
          } catch (err) {
            setError(
              err instanceof Error ? err.message : 'Could not save this certificate. Try again.'
            );
            setSaving(false);
          }
        }}
        className="space-y-4"
      >
        <div>
          <h2 id={titleId} className="font-heading text-lg font-semibold text-foreground">
            Edit certificate
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Only admins can see and edit these details.
          </p>
        </div>
        <fieldset disabled={saving} className="grid min-w-0 gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm font-medium sm:col-span-2">
            <span>Serial number</span>
            <input
              required
              className={inputClass + ' font-mono'}
              value={fields.serial_no}
              onChange={(event) => setField('serial_no', event.target.value)}
            />
          </label>
          {serialChanged && (
            <p className="text-sm text-muted-foreground sm:col-span-2">
              Existing links and printed certificates with the old number will no longer verify.
            </p>
          )}
          <label className="space-y-1 text-sm font-medium">
            <span>Recipient name</span>
            <input
              className={inputClass}
              value={fields.holder_name}
              onChange={(event) => setField('holder_name', event.target.value)}
            />
          </label>
          <label className="space-y-1 text-sm font-medium">
            <span>Certificate title</span>
            <input
              className={inputClass}
              value={fields.title}
              onChange={(event) => setField('title', event.target.value)}
            />
          </label>
          <label className="space-y-1 text-sm font-medium">
            <span>Issued date</span>
            <input
              type="date"
              className={inputClass}
              value={fields.issued_at}
              onChange={(event) => setField('issued_at', event.target.value)}
            />
          </label>
          <label className="space-y-1 text-sm font-medium">
            <span id={statusLabelId}>Status</span>
            <select
              aria-labelledby={statusLabelId}
              className={inputClass}
              value={fields.status}
              onChange={(event) =>
                setField('status', event.target.value === 'revoked' ? 'revoked' : 'valid')
              }
            >
              <option value="valid">Valid</option>
              <option value="revoked">Revoked</option>
            </select>
          </label>
        </fieldset>
        {error && (
          <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="min-h-11 rounded-xl border border-border px-4 text-sm text-foreground disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || !fields.serial_no.trim()}
            className="min-h-11 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
