'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Icon from '@/components/ui/AppIcon';
import { useAuth } from '@/contexts/AuthContext';
import {
  createCompany,
  deleteCompany,
  listCompanies,
  type VerifyCompany,
} from './verifyService';

export default function VerifyDirectoryView() {
  const { hasPermission, isAdmin: adminRole } = useAuth();
  const isAdmin = adminRole && hasPermission('users:manage');

  const [companies, setCompanies] = useState<VerifyCompany[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  // Admin create company form
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [website, setWebsite] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await listCompanies();
      setCompanies(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load companies');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [isAdmin]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFormError('Company name is required.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const created = await createCompany({
        name: name.trim(),
        slug: slug.trim() || undefined,
        description: description.trim(),
        website: website.trim(),
      });
      setCompanies((prev) => [...prev, created]);
      setName('');
      setSlug('');
      setDescription('');
      setWebsite('');
      setShowCreate(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to create company');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (company: VerifyCompany) => {
    if (!confirm(`Delete "${company.name}" and all its certificates?`)) return;
    try {
      await deleteCompany(company.slug);
      setCompanies((prev) => prev.filter((c) => c.id !== company.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete company');
    }
  };

  const filtered = companies.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.slug.toLowerCase().includes(q) ||
      c.description.toLowerCase().includes(q)
    );
  });

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <Icon name="CheckBadgeIcon" size={24} variant="solid" />
            </span>
            <div>
              <h1 className="font-heading text-2xl font-semibold tracking-tight text-foreground">
                Certificate Verify
              </h1>
              <p className="text-sm text-muted-foreground">
                Select an organization to verify a certificate serial number.
              </p>
            </div>
          </div>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-smooth hover:opacity-90"
          >
            <Icon name={showCreate ? 'XMarkIcon' : 'PlusIcon'} size={18} variant="outline" />
            <span>{showCreate ? 'Cancel' : 'Create Company Profile'}</span>
          </button>
        )}
      </div>

      {isAdmin && showCreate && (
        <form
          onSubmit={handleCreate}
          className="mt-6 rounded-2xl border border-border bg-card p-5 shadow-sm"
        >
          <h2 className="font-heading text-base font-semibold text-foreground">
            New Company Profile
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Creates a verification portal at <code className="text-foreground">/verify/[company-slug]/</code>.
          </p>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1">
                Company Name *
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. HireExpert.pro"
                required
                className="w-full rounded-xl border border-border bg-background px-3.5 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1">
                URL Slug (optional)
              </label>
              <input
                type="text"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="Defaults to company name"
                className="w-full rounded-xl border border-border bg-background px-3.5 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1">
                Website (optional)
              </label>
              <input
                type="url"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://example.com"
                className="w-full rounded-xl border border-border bg-background px-3.5 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1">
                Description (optional)
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Official certificate verification portal"
                className="w-full rounded-xl border border-border bg-background px-3.5 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
          </div>

          {formError && (
            <p className="mt-3 text-sm text-rose-500">{formError}</p>
          )}

          <div className="mt-4 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-smooth hover:opacity-90 disabled:opacity-50"
            >
              {saving ? 'Creating…' : 'Create Company'}
            </button>
          </div>
        </form>
      )}

      {companies.length > 3 && (
        <div className="mt-6">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search companies…"
            className="w-full max-w-sm rounded-xl border border-border bg-card px-3.5 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
          />
        </div>
      )}

      {error && (
        <div className="mt-6 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-500">
          {error}
        </div>
      )}

      {loading ? (
        <div className="mt-10 flex justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary/25 border-t-primary" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
          No companies found.
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {filtered.map((company) => (
            <div
              key={company.id}
              className="group relative flex flex-col justify-between rounded-2xl border border-border bg-card p-5 transition-smooth hover:border-primary/40 hover:shadow-sm"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <Link
                    href={`/verify/${encodeURIComponent(company.slug)}`}
                    className="flex items-center gap-2.5 text-lg font-semibold text-foreground hover:text-primary"
                  >
                    <Icon name="CheckBadgeIcon" size={22} variant="solid" className="text-emerald-500 shrink-0" />
                    <span>{company.name}</span>
                  </Link>

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => handleDelete(company)}
                      title="Delete company"
                      className="rounded-lg p-1.5 text-muted-foreground hover:bg-rose-500/10 hover:text-rose-500"
                    >
                      <Icon name="TrashIcon" size={16} variant="outline" />
                    </button>
                  )}
                </div>

                {company.description && (
                  <p className="mt-2 text-sm text-muted-foreground line-clamp-2">
                    {company.description}
                  </p>
                )}

                <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  <span className="rounded-md bg-muted px-2 py-0.5 font-mono">
                    /verify/{company.slug}
                  </span>
                  {isAdmin && typeof company.certificate_count === 'number' && (
                    <span>{company.certificate_count} serial no{company.certificate_count === 1 ? '' : 's'}.</span>
                  )}
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-border/60 pt-3">
                {company.website ? (
                  <a
                    href={company.website}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-muted-foreground hover:text-foreground truncate max-w-[180px]"
                  >
                    {company.website.replace(/^https?:\/\//, '')}
                  </a>
                ) : (
                  <span />
                )}
                <Link
                  href={`/verify/${encodeURIComponent(company.slug)}`}
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
                >
                  <span>Verify Certificate</span>
                  <Icon name="ArrowRightIcon" size={14} variant="outline" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
