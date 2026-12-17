'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import Icon from '@/components/ui/AppIcon';
import EditCertificateDialog from './EditCertificateDialog';
import { useAuth } from '@/contexts/AuthContext';
import {
  addCertificates,
  checkCertificate,
  deleteCertificate,
  getCompany,
  listCertificates,
  updateCertificate,
  updateCompany,
  type VerifyCertificate,
  type VerifyCheckResult,
  type VerifyCompany,
} from './verifyService';

export default function VerifyCompanyView({ companySlug }: { companySlug: string }) {
  const { hasPermission, isAdmin: adminRole, loading: authLoading } = useAuth();
  const isAdmin = !authLoading && adminRole && hasPermission('users:manage');
  const searchParams = useSearchParams();

  const [company, setCompany] = useState<VerifyCompany | null>(null);
  const [loadingCompany, setLoadingCompany] = useState(true);
  const [companyError, setCompanyError] = useState<string | null>(null);

  // Public verification state (visible to everyone)
  const [serialInput, setSerialInput] = useState('');
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [result, setResult] = useState<VerifyCheckResult | null>(null);

  // Admin-only state
  const [certificates, setCertificates] = useState<VerifyCertificate[]>([]);
  const [loadingCerts, setLoadingCerts] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);
  const [adminNotice, setAdminNotice] = useState<string | null>(null);
  const [certFilter, setCertFilter] = useState('');
  const [editingCert, setEditingCert] = useState<VerifyCertificate | null>(null);
  const [editNotice, setEditNotice] = useState('');

  // Admin add serial number form
  const [addMode, setAddMode] = useState<'single' | 'bulk'>('single');
  const [newSerial, setNewSerial] = useState('');
  const [bulkSerials, setBulkSerials] = useState('');
  const [newHolder, setNewHolder] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newIssuedAt, setNewIssuedAt] = useState('');
  const [adding, setAdding] = useState(false);

  // Admin edit company profile
  const [editingCompany, setEditingCompany] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editWebsite, setEditWebsite] = useState('');
  const [savingCompany, setSavingCompany] = useState(false);

  const runVerify = async (sno: string) => {
    const clean = sno.trim();
    if (!clean) {
      setCheckError('Please enter a certificate serial number.');
      setResult(null);
      return;
    }
    setChecking(true);
    setCheckError(null);
    setResult(null);
    try {
      const res = await checkCertificate(companySlug, clean);
      setResult(res);
    } catch (err) {
      setCheckError(err instanceof Error ? err.message : 'Verification failed.');
      setResult(null);
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    let active = true;
    setLoadingCompany(true);
    setCompanyError(null);
    getCompany(companySlug)
      .then((c) => {
        if (!active) return;
        setCompany(c);
        setEditName(c.name);
        setEditDesc(c.description);
        setEditWebsite(c.website);

        const initialSno = searchParams.get('sno') || searchParams.get('serial_no') || '';
        if (initialSno.trim()) {
          setSerialInput(initialSno.trim());
          runVerify(initialSno.trim());
        }
      })
      .catch((err) => {
        if (!active) return;
        setCompanyError(err instanceof Error ? err.message : 'Company not found.');
      })
      .finally(() => {
        if (active) setLoadingCompany(false);
      });

    return () => {
      active = false;
    };
  }, [companySlug]);

  // Only load the full serial number list when the user is an admin
  useEffect(() => {
    if (authLoading || !isAdmin || !company) {
      setCertificates([]);
      setEditingCert(null);
      setEditNotice('');
      return;
    }
    let active = true;
    setLoadingCerts(true);
    setAdminError(null);
    listCertificates(company.slug)
      .then((data) => {
        if (!active) return;
        setCertificates(data.certificates);
      })
      .catch((err) => {
        if (!active) return;
        setAdminError(err instanceof Error ? err.message : 'Failed to load certificates.');
      })
      .finally(() => {
        if (active) setLoadingCerts(false);
      });
    return () => {
      active = false;
    };
  }, [authLoading, isAdmin, company?.slug]);

  const handleVerifySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runVerify(serialInput);
  };

  const handleAddCertificates = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!company) return;
    setAdding(true);
    setAdminError(null);
    setAdminNotice(null);
    try {
      const payload =
        addMode === 'single'
          ? {
              serial_no: newSerial.trim(),
              holder_name: newHolder.trim(),
              title: newTitle.trim(),
              issued_at: newIssuedAt.trim(),
            }
          : {
              serial_nos: bulkSerials,
              holder_name: newHolder.trim(),
              title: newTitle.trim(),
              issued_at: newIssuedAt.trim(),
            };
      const res = await addCertificates(company.slug, payload);
      setCertificates(res.certificates);
      setNewSerial('');
      setBulkSerials('');
      setNewHolder('');
      setNewTitle('');
      setNewIssuedAt('');
      setAdminNotice(
        `Added ${res.added} serial number${res.added === 1 ? '' : 's'}` +
          (res.skipped > 0 ? ` (${res.skipped} duplicate${res.skipped === 1 ? '' : 's'} skipped)` : '') +
          '.'
      );
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Failed to add serial number(s).');
    } finally {
      setAdding(false);
    }
  };

  const handleToggleStatus = async (cert: VerifyCertificate) => {
    if (!company) return;
    const nextStatus = cert.status === 'valid' ? 'revoked' : 'valid';
    try {
      const updated = await updateCertificate(company.slug, cert.id, { status: nextStatus });
      setCertificates((prev) => prev.map((c) => (c.id === cert.id ? updated : c)));
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Failed to update certificate status.');
    }
  };

  const handleDeleteCert = async (cert: VerifyCertificate) => {
    if (!company) return;
    if (!confirm(`Delete serial number "${cert.serial_no}"?`)) return;
    try {
      await deleteCertificate(company.slug, cert.id);
      setCertificates((prev) => prev.filter((c) => c.id !== cert.id));
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Failed to delete certificate.');
    }
  };

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!company) return;
    setSavingCompany(true);
    setAdminError(null);
    try {
      const updated = await updateCompany(company.slug, {
        name: editName.trim(),
        description: editDesc.trim(),
        website: editWebsite.trim(),
      });
      setCompany(updated);
      setEditingCompany(false);
      setAdminNotice('Company profile updated.');
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Failed to update company profile.');
    } finally {
      setSavingCompany(false);
    }
  };

  if (loadingCompany) {
    return (
      <main className="mx-auto flex min-h-[60vh] max-w-3xl items-center justify-center px-4">
        <div className="h-9 w-9 animate-spin rounded-full border-4 border-primary/25 border-t-primary" />
      </main>
    );
  }

  if (companyError || !company) {
    return (
      <main className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="rounded-2xl border border-border bg-card p-8">
          <Icon name="ExclamationTriangleIcon" size={32} className="mx-auto text-amber-500" />
          <h1 className="mt-3 font-heading text-xl font-semibold text-foreground">
            Company Not Found
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {companyError || `No verification portal exists for "${companySlug}".`}
          </p>
          <Link
            href="/verify"
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
          >
            <Icon name="ArrowLeftIcon" size={16} />
            <span>Back to Certificate Verify</span>
          </Link>
        </div>
      </main>
    );
  }

  const filteredCerts = certificates.filter((c) => {
    const q = certFilter.trim().toLowerCase();
    if (!q) return true;
    return (
      c.serial_no.toLowerCase().includes(q) ||
      c.holder_name.toLowerCase().includes(q) ||
      c.title.toLowerCase().includes(q)
    );
  });

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      {isAdmin && <div className="mb-6 flex items-center justify-between">
        <Link
          href="/verify"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <Icon name="ArrowLeftIcon" size={15} />
          <span>All Companies</span>
        </Link>

        {isAdmin && (
          <button
            type="button"
            onClick={() => setEditingCompany((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
          >
            <Icon name="PencilSquareIcon" size={14} />
            <span>{editingCompany ? 'Close Edit' : 'Edit Profile'}</span>
          </button>
        )}
      </div>}

      {/* Public Verify Card — Users ONLY see this verify box */}
      <section className="rounded-2xl border border-border bg-card p-6 sm:p-8 shadow-sm">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <Icon name="CheckBadgeIcon" size={26} variant="solid" />
            </span>
            <div>
              <h1 className="font-heading text-2xl font-semibold tracking-tight text-foreground">
                {company.name}
              </h1>
              <p className="text-xs text-muted-foreground">Certificate Verification</p>
            </div>
          </div>

          {company.website && (
            <a
              href={company.website}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
            >
              <span>{company.website.replace(/^https?:\/\//, '')}</span>
              <Icon name="ArrowTopRightOnSquareIcon" size={13} />
            </a>
          )}
        </div>

        {company.description && (
          <p className="mt-3 text-sm text-muted-foreground">{company.description}</p>
        )}

        <form onSubmit={handleVerifySubmit} className="mt-6">
          <label htmlFor="serial-no-input" className="block text-sm font-medium text-foreground mb-2">
            Enter Certificate / Serial Number
          </label>
          <div className="flex flex-col gap-3 sm:flex-row">
            <input
              id="serial-no-input"
              type="text"
              value={serialInput}
              onChange={(e) => setSerialInput(e.target.value)}
              placeholder="e.g. HE-2026-0001"
              className="flex-1 rounded-xl border border-border bg-background px-4 py-3 text-sm font-mono text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
            <button
              type="submit"
              disabled={checking}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition-smooth hover:opacity-90 disabled:opacity-50"
            >
              <Icon name="MagnifyingGlassIcon" size={18} />
              <span>{checking ? 'Checking…' : 'Verify'}</span>
            </button>
          </div>
        </form>

        {checkError && (
          <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-500">
            {checkError}
          </div>
        )}

        {result && (
          <div
            role="status"
            className={`mt-6 rounded-xl border p-5 ${
              result.valid
                ? 'border-emerald-500/30 bg-emerald-500/10'
                : result.found
                ? 'border-amber-500/30 bg-amber-500/10'
                : 'border-rose-500/30 bg-rose-500/10'
            }`}
          >
            {result.valid && result.certificate ? (
              <div className="flex items-start gap-3">
                <Icon name="CheckBadgeIcon" size={26} variant="solid" className="text-emerald-500 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <h2 className="text-base font-semibold text-emerald-700 dark:text-emerald-300">
                    Valid Certificate
                  </h2>
                  <p className="mt-0.5 text-sm text-foreground">
                    Serial No. <span className="font-mono font-semibold">{result.certificate.serial_no}</span> is
                    verified by <span className="font-semibold">{result.company.name}</span>.
                  </p>
                </div>
              </div>
            ) : result.found && result.certificate ? (
              <div className="flex items-start gap-3">
                <Icon name="ExclamationTriangleIcon" size={24} className="text-amber-500 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-base font-semibold text-amber-700 dark:text-amber-300">
                    Certificate Revoked
                  </h2>
                  <p className="mt-0.5 text-sm text-foreground">
                    Serial No. <span className="font-mono font-semibold">{result.certificate.serial_no}</span> was
                    found in {result.company.name}&apos;s records, but its status is currently{' '}
                    <span className="font-semibold">revoked</span>.
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-3">
                <Icon name="XCircleIcon" size={24} className="text-rose-500 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-base font-semibold text-rose-700 dark:text-rose-300">
                    Certificate Not Found
                  </h2>
                  <p className="mt-0.5 text-sm text-foreground">
                    No certificate with that serial number exists in{' '}
                    <span className="font-semibold">{result.company.name}</span>&apos;s database.
                  </p>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Admin-only Edit Profile */}
      {isAdmin && editingCompany && (
        <form
          onSubmit={handleSaveCompany}
          className="mt-6 rounded-2xl border border-border bg-card p-6 shadow-sm"
        >
          <h2 className="font-heading text-base font-semibold text-foreground">Edit Company Profile</h2>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1">Company Name</label>
              <input
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                required
                className="w-full rounded-xl border border-border bg-background px-3.5 py-2 text-sm text-foreground"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1">Website</label>
              <input
                type="url"
                value={editWebsite}
                onChange={(e) => setEditWebsite(e.target.value)}
                className="w-full rounded-xl border border-border bg-background px-3.5 py-2 text-sm text-foreground"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-muted-foreground mb-1">Description</label>
              <input
                type="text"
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                className="w-full rounded-xl border border-border bg-background px-3.5 py-2 text-sm text-foreground"
              />
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingCompany(false)}
              className="rounded-xl border border-border px-4 py-2 text-sm text-foreground"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingCompany}
              className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
            >
              {savingCompany ? 'Saving…' : 'Save Changes'}
            </button>
          </div>
        </form>
      )}

      {/* Admin-only Serial Number Management & Full List */}
      {isAdmin && (
        <section className="mt-8 space-y-6">
          <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-heading text-lg font-semibold text-foreground">
                  Admin: Add Serial Numbers
                </h2>
                <p className="text-xs text-muted-foreground">
                  Only admins can view all serial numbers and add or revoke certificates.
                </p>
              </div>
              <div className="inline-flex rounded-xl border border-border bg-background p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setAddMode('single')}
                  className={`rounded-lg px-3 py-1.5 font-medium ${
                    addMode === 'single' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
                  }`}
                >
                  Single
                </button>
                <button
                  type="button"
                  onClick={() => setAddMode('bulk')}
                  className={`rounded-lg px-3 py-1.5 font-medium ${
                    addMode === 'bulk' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
                  }`}
                >
                  Bulk
                </button>
              </div>
            </div>

            <form onSubmit={handleAddCertificates} className="mt-4 space-y-4">
              {addMode === 'single' ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1">
                      Serial No. *
                    </label>
                    <input
                      type="text"
                      value={newSerial}
                      onChange={(e) => setNewSerial(e.target.value)}
                      placeholder="e.g. HE-2026-0001"
                      required
                      className="w-full rounded-xl border border-border bg-background px-3.5 py-2 text-sm font-mono text-foreground"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1">
                      Recipient Name (optional)
                    </label>
                    <input
                      type="text"
                      value={newHolder}
                      onChange={(e) => setNewHolder(e.target.value)}
                      placeholder="e.g. Jane Doe"
                      className="w-full rounded-xl border border-border bg-background px-3.5 py-2 text-sm text-foreground"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1">
                      Certificate Title (optional)
                    </label>
                    <input
                      type="text"
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      placeholder="e.g. Full-Stack Engineering"
                      className="w-full rounded-xl border border-border bg-background px-3.5 py-2 text-sm text-foreground"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1">
                      Issued Date (optional)
                    </label>
                    <input
                      type="date"
                      value={newIssuedAt}
                      onChange={(e) => setNewIssuedAt(e.target.value)}
                      className="w-full rounded-xl border border-border bg-background px-3.5 py-2 text-sm text-foreground"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1">
                      Serial Numbers * (comma or newline separated)
                    </label>
                    <textarea
                      rows={4}
                      value={bulkSerials}
                      onChange={(e) => setBulkSerials(e.target.value)}
                      placeholder={"HE-2026-0001\nHE-2026-0002\nHE-2026-0003"}
                      required
                      className="w-full rounded-xl border border-border bg-background px-3.5 py-2 text-sm font-mono text-foreground"
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <input
                      type="text"
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      placeholder="Shared Certificate Title (optional)"
                      className="w-full rounded-xl border border-border bg-background px-3.5 py-2 text-sm text-foreground"
                    />
                    <input
                      type="date"
                      value={newIssuedAt}
                      onChange={(e) => setNewIssuedAt(e.target.value)}
                      className="w-full rounded-xl border border-border bg-background px-3.5 py-2 text-sm text-foreground"
                    />
                  </div>
                </div>
              )}

              {adminError && <p className="text-sm text-rose-500">{adminError}</p>}
              {adminNotice && <p className="text-sm text-emerald-500">{adminNotice}</p>}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={adding}
                  className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                >
                  <Icon name="PlusIcon" size={16} />
                  <span>{adding ? 'Saving…' : addMode === 'single' ? 'Add Serial No.' : 'Add Serial Nos.'}</span>
                </button>
              </div>
            </form>
          </div>

          <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="font-heading text-lg font-semibold text-foreground">
                All Serial Numbers ({certificates.length})
              </h2>
              <input
                type="search"
                value={certFilter}
                onChange={(e) => setCertFilter(e.target.value)}
                placeholder="Filter by serial no., name, title…"
                className="w-full sm:w-64 rounded-xl border border-border bg-background px-3.5 py-2 text-sm text-foreground"
              />
            </div>

            {editNotice && <p role="status" className="mt-3 text-sm text-emerald-600 dark:text-emerald-400">{editNotice}</p>}
            {loadingCerts ? (
              <div className="py-8 flex justify-center">
                <div className="h-7 w-7 animate-spin rounded-full border-4 border-primary/25 border-t-primary" />
              </div>
            ) : filteredCerts.length === 0 ? (
              <p className="mt-4 text-sm text-muted-foreground">
                No serial numbers recorded yet for {company.name}.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs text-muted-foreground">
                      <th className="py-2 pr-4 font-medium">Serial No.</th>
                      <th className="py-2 pr-4 font-medium">Recipient</th>
                      <th className="py-2 pr-4 font-medium">Title</th>
                      <th className="py-2 pr-4 font-medium">Issued</th>
                      <th className="py-2 pr-4 font-medium">Status</th>
                      <th className="py-2 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {filteredCerts.map((cert) => (
                      <tr key={cert.id} className="hover:bg-muted/30">
                        <td className="py-2.5 pr-4 font-mono font-medium text-foreground">{cert.serial_no}</td>
                        <td className="py-2.5 pr-4 text-muted-foreground">{cert.holder_name || '—'}</td>
                        <td className="py-2.5 pr-4 text-muted-foreground">{cert.title || '—'}</td>
                        <td className="py-2.5 pr-4 text-muted-foreground">{cert.issued_at || '—'}</td>
                        <td className="py-2.5 pr-4">
                          <span
                            className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                              cert.status === 'valid'
                                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {cert.status}
                          </span>
                        </td>
                        <td className="py-2.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            aria-label={`Edit certificate ${cert.serial_no}`}
                            onClick={() => { setEditNotice(''); setEditingCert(cert); }}
                            className="mr-2 inline-flex min-h-11 items-center gap-1 rounded-lg border border-border px-3 text-xs font-medium text-foreground hover:bg-muted"
                          >
                            <Icon name="PencilSquareIcon" size={14} />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(cert)}
                            className="mr-2 rounded-lg border border-border px-2.5 py-1 text-xs text-foreground hover:bg-muted"
                          >
                            {cert.status === 'valid' ? 'Revoke' : 'Restore'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCert(cert)}
                            title="Delete"
                            className="rounded-lg p-1.5 text-muted-foreground hover:bg-rose-500/10 hover:text-rose-500 align-middle"
                          >
                            <Icon name="TrashIcon" size={15} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}
      {isAdmin && editingCert && (
        <EditCertificateDialog
          key={editingCert.id}
          certificate={editingCert}
          onClose={() => setEditingCert(null)}
          onSave={async (changes) => {
            const updated = await updateCertificate(company.slug, editingCert.id, changes);
            setCertificates((previous) => previous.map((c) => c.id === updated.id ? updated : c));
            setCertFilter('');
            setResult(null);
            setEditNotice('Certificate updated.');
            setEditingCert(null);
          }}
        />
      )}
    </main>
  );
}
