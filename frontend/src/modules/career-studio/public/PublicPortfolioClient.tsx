'use client';

/** Public, unauthenticated shared-portfolio page (/p/[slug]). */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { portfolioService } from '@/lib/services/portfolioService';
import { downloadBlob } from '../shared/exportUtils';
import type { PublicPortfolio } from '../shared/types';
import PortfolioWidgetsView from '../portfolio/PortfolioWidgetsView';

export default function PublicPortfolioClient({ slug, version }: { slug: string; version?: number }) {
  const router = useRouter();
  const [data, setData] = useState<PublicPortfolio | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [quote, setQuote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const submitTestimonial = async () => {
    setSubmitError(null);
    if (!name.trim() || !quote.trim()) { setSubmitError('Both fields are required.'); return; }
    setSubmitting(true);
    try {
      await portfolioService.submitTestimonial(slug, name.trim(), quote.trim());
      setSubmitted(true);
      setName('');
      setQuote('');
    } catch (e: any) {
      setSubmitError(e?.message || 'Could not submit — try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const download = async () => {
    setDownloading(true);
    setDownloadError(null);
    try {
      downloadBlob(await portfolioService.downloadPublic(slug), `${(data?.title || 'portfolio').toLowerCase().replace(/\s+/g, '-')}.pdf`);
    } catch (e: any) {
      setDownloadError(e?.message || 'PDF unavailable. Use Print to save this page.');
    } finally {
      setDownloading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const d = version ? await portfolioService.getPublicVersion(slug, version) : await portfolioService.getPublic(slug);
        if (!cancelled) {
          setData(d);
          setState('ready');
          if (d.title) document.title = `${d.title} — Portfolio`;
        }
      } catch (e: any) {
        if (!cancelled) {
          // A version that does not exist falls back to the current page (which shows its own "not found" if the slug is wrong too).
          if (version != null) {
            router.replace(`/p/${encodeURIComponent(slug)}`);
            return;
          }
          setMessage(e?.message || 'This portfolio could not be found.');
          setState('error');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [slug, version, router]);

  if (state === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-neutral-100">
        <span className="w-6 h-6 border-2 border-neutral-300 border-t-neutral-600 rounded-full animate-spin" />
      </div>
    );
  }

  if (state === 'error' || !data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-neutral-100 p-6">
        <div className="bg-white rounded-xl shadow-sm ring-1 ring-black/5 p-8 text-center max-w-sm">
          <div className="text-4xl mb-2">🔍</div>
          <h1 className="text-lg font-semibold text-neutral-800 mb-1">Portfolio not found</h1>
          <p className="text-sm text-neutral-500">{message}</p>
        </div>
      </div>
    );
  }

  const is3D = data.theme?.template === 'modern3d' || data.theme?.template === 'visionary';

  const actionBtnClass = is3D
    ? 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900/80 border border-white/15 backdrop-blur-md text-xs font-medium text-slate-200 hover:bg-slate-800/90 hover:text-white transition-colors disabled:opacity-50'
    : 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white shadow-sm ring-1 ring-black/5 text-xs font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50';

  const cardClass = is3D
    ? 'bg-slate-900/70 rounded-xl border border-white/10 backdrop-blur-md p-4'
    : 'bg-white rounded-xl shadow-sm ring-1 ring-black/5 p-4';

  const inputClass = is3D
    ? 'w-full text-sm rounded-lg border border-white/15 bg-slate-950/60 text-slate-100 placeholder:text-slate-500 px-3 py-2 focus:outline-none focus:border-white/30'
    : 'w-full text-sm rounded-lg border border-neutral-200 px-3 py-2';

  return (
    <div className={`min-h-screen flex flex-col ${is3D ? 'bg-[#050816] text-slate-200' : 'bg-neutral-100'}`}>
      {version != null && (
        <div
          className={
            is3D
              ? 'bg-amber-950/60 text-amber-200 text-xs text-center py-1.5 border-b border-amber-500/20'
              : 'bg-amber-50 text-amber-800 text-xs text-center py-1.5 border-b border-amber-200'
          }
        >
          Viewing a past version (v{version}) — this may not be the current portfolio.{' '}
          <Link href={`/p/${encodeURIComponent(slug)}`} className="font-medium underline">View the current version</Link>
        </div>
      )}
      <div className={`flex justify-end gap-2 px-4 pt-3 print:hidden ${is3D ? 'pb-3' : ''}`}>
        <button onClick={() => window.print()} className={actionBtnClass}>
          Print
        </button>
        <button
          onClick={download}
          disabled={downloading}
          title="Downloads a static print-safe PDF"
          className={actionBtnClass}
        >
          {downloading ? 'Preparing…' : 'Download PDF'}
        </button>
      </div>
      {downloadError && <p role="alert" className="px-4 pb-2 text-right text-xs text-red-500 print:hidden">{downloadError} Use Print to save this page.</p>}
      <PortfolioWidgetsView widgets={data.widgets} theme={data.theme} emptyText="This portfolio is empty." />

      {version == null && (
        <div className={`max-w-2xl w-full mx-auto px-4 pb-10 ${is3D ? 'pt-8' : ''}`}>
          {!!data.approved_testimonials?.length && (
            <div className="mb-6">
              <h2 className={`text-sm font-semibold mb-3 ${is3D ? 'text-slate-200' : 'text-neutral-700'}`}>Recommendations</h2>
              <div className="space-y-3">
                {data.approved_testimonials.map((t) => (
                  <div key={t.id} className={cardClass}>
                    <p className={`text-sm leading-relaxed ${is3D ? 'text-slate-300' : 'text-neutral-700'}`}>&ldquo;{t.quote}&rdquo;</p>
                    <p className={`text-xs mt-2 ${is3D ? 'text-slate-400' : 'text-neutral-400'}`}>— {t.name}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className={`${cardClass} print:hidden`}>
            {submitted ? (
              <p className={`text-sm ${is3D ? 'text-slate-300' : 'text-neutral-600'}`}>Thanks — your recommendation was submitted and is awaiting review.</p>
            ) : showForm ? (
              <div className="space-y-2">
                <p className={`text-sm font-medium ${is3D ? 'text-slate-200' : 'text-neutral-700'}`}>Leave a recommendation</p>
                {submitError && <p className={`text-xs ${is3D ? 'text-red-400' : 'text-red-600'}`}>{submitError}</p>}
                <label htmlFor="recommendation-name" className="block text-xs">Your name</label>
                <input id="recommendation-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" maxLength={80} className={inputClass} />
                <label htmlFor="recommendation-quote" className="block text-xs">Recommendation</label>
                <textarea id="recommendation-quote" value={quote} onChange={(e) => setQuote(e.target.value)} placeholder="Write a short recommendation…" maxLength={1000} rows={4} className={`${inputClass} resize-y`} />
                <div className="flex items-center gap-2">
                  <button
                    onClick={submitTestimonial}
                    disabled={submitting}
                    className={
                      is3D
                        ? 'px-3 py-1.5 rounded-lg bg-white text-slate-950 text-xs font-medium hover:bg-slate-200 disabled:opacity-50'
                        : 'px-3 py-1.5 rounded-lg bg-neutral-800 text-white text-xs font-medium hover:bg-neutral-700 disabled:opacity-50'
                    }
                  >
                    {submitting ? 'Submitting…' : 'Submit'}
                  </button>
                  <button
                    onClick={() => setShowForm(false)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium ${is3D ? 'text-slate-400 hover:text-slate-200' : 'text-neutral-500 hover:text-neutral-700'}`}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button
                onClick={() => setShowForm(true)}
                className={`text-xs font-medium ${is3D ? 'text-slate-300 hover:text-white' : 'text-neutral-600 hover:text-neutral-800'}`}
              >
                + Leave a recommendation
              </button>
            )}
          </div>
        </div>
      )}

      <p className={`text-center text-[11px] py-4 ${is3D ? 'text-slate-500' : 'text-neutral-400'}`}>Built with Career Studio</p>
    </div>
  );
}
