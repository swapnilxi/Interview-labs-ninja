'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Header from '@/components/common/Header';
import Icon from '@/components/ui/AppIcon';
import { getToken } from '@/lib/auth/tokenStore';
import { useAuth } from '@/contexts/AuthContext';

const endpoint = '/api/labs-context';
async function request(path: string, init: RequestInit = {}) {
  const response = await fetch(endpoint + path, { ...init, cache: 'no-store',
    headers: { Authorization: 'Bearer ' + (getToken() ?? ''), 'Content-Type': 'application/json' } });
  const result = await response.json();
  if (!response.ok) throw new Error(result.detail || result.error || 'Unable to connect');
  return result;
}

function ConnectInner() {
  const params = useSearchParams();
  const { user } = useAuth();
  const authorizing = params.has('client_id');
  const [connections, setConnections] = useState<number | null>(null);
  const [url, setUrl] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  useEffect(() => {
    if (!authorizing) request('/connections').then(result => {
      setConnections(result.connections); setUrl(result.resource);
    }).catch(err => setError(err.message));
  }, [authorizing]);

  async function approve() {
    setError(''); setPending(true);
    try {
      const payload = Object.fromEntries(params.entries());
      const result = await request('/consent', { method: 'POST', body: JSON.stringify({ ...payload, approve: true }) });
      if (!result.redirect) throw new Error('No redirect was returned');
      window.location.assign(result.redirect);
    } catch (err) { setError(err instanceof Error ? err.message : 'Authorization failed'); setPending(false); }
  }
  async function revoke() {
    setError(''); setPending(true);
    try {
      await request('/connections', { method: 'DELETE' }); setConnections(0); setConfirmRevoke(false);
    } catch (err) { setError(err instanceof Error ? err.message : 'Revocation failed'); }
    finally { setPending(false); }
  }

  return <>
    <Header />
    <main className="min-h-screen bg-background pt-[84px] pb-[5rem] px-4 text-foreground">
      <div className="mx-auto max-w-[42rem] space-y-5">
        <Link href="/ai-todo" className="todo-btn todo-btn-quiet"><Icon name="ChevronLeftIcon" size={16} /> To-do</Link>
        <h1 className="font-heading text-2xl font-semibold">{authorizing ? 'Authorize AI access' : 'AI access'}</h1>
        <section className="space-y-4 rounded-2xl border mix-border-foreground/10 bg-card p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted"><Icon name="LinkIcon" size={22}/></span>
            <div className="min-w-0">
              <h2 className="text-lg font-semibold">Labs Ninja context</h2>
              <p className="text-sm text-muted-foreground">Read-only access to your account’s current workspace.</p>
              {authorizing && user && <p className="mt-2 break-all text-sm text-foreground">Signed in as {user.email}</p>}
            </div>
          </div>
          <ul className="space-y-2 text-sm">
            {['Tasks, subtasks, notes and completion criteria', 'Quick Daily, dailies, routine descriptions and ticks', 'Projects, goals, schedules, reports and history', 'Daily plans and distraction inbox'].map(t =>
              <li key={t} className="flex items-start gap-2"><Icon name="CheckIcon" size={16} className="shrink-0 text-primary"/>{t}</li>)}
          </ul>
          <p className="text-xs text-muted-foreground">No editing, deleting or running schedules. No account passwords, API keys or attachment contents are shared. Connected clients receive the data they request; revoke access whenever you want.</p>
          {authorizing ? (
            cancelled ? <p role="status">Authorization cancelled. You can close this page.</p> :
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={pending} onClick={() => void approve()} className="todo-btn todo-btn-primary">{pending ? 'Authorizing…' : 'Allow read-only access'}</button>
              <button type="button" disabled={pending} onClick={() => setCancelled(true)} className="todo-btn todo-btn-quiet">Cancel</button>
            </div>
          ) : (
            <div className="space-y-3">
              <p role="status" className="text-sm">{connections === null ? 'Checking connections…' : `${connections} active connection${connections === 1 ? '' : 's'}`}</p>
              {url && <div>
                <label htmlFor="mcp-url" className="mb-1 block text-xs text-muted-foreground">MCP server URL</label>
                <div className="flex gap-2">
                  <input id="mcp-url" className="todo-input min-w-0 flex-1 px-3 py-2 text-sm" value={url} readOnly />
                  <button type="button" className="todo-btn todo-btn-secondary" onClick={async () => {
                    try { await navigator.clipboard.writeText(url); setCopied(true); } catch { setError('Select and copy the URL manually.'); }
                  }}>{copied ? 'Copied' : 'Copy'}</button>
                </div>
              </div>}
              <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
                <li>On ChatGPT web, open Plugins and choose Add custom MCP server.</li>
                <li>Paste the URL, select OAuth and name it Labs Ninja.</li>
                <li>Connect, sign in here and approve access.</li>
              </ol>
              <a className="todo-btn todo-btn-secondary" href="https://chatgpt.com/plugins" target="_blank" rel="noreferrer">Open ChatGPT Plugins <Icon name="ArrowTopRightOnSquareIcon" size={15}/></a>
              {connections !== null && connections > 0 && (confirmRevoke ? (
                <div className="flex flex-wrap items-center gap-2"><span className="text-sm">Disconnect every external assistant?</span>
                  <button type="button" disabled={pending} onClick={() => void revoke()} className="todo-btn todo-btn-secondary text-error">Revoke all</button>
                  <button type="button" disabled={pending} onClick={() => setConfirmRevoke(false)} className="todo-btn todo-btn-quiet">Cancel</button></div>
              ) : <button type="button" onClick={() => setConfirmRevoke(true)} className="todo-btn todo-btn-quiet text-error">Manage / revoke connections</button>)}
            </div>
          )}
          {error && <p role="alert" className="text-sm text-error">{error}</p>}
        </section>
      </div>
    </main>
  </>;
}
export default function ConnectPage() {
  return <Suspense fallback={null}><ConnectInner /></Suspense>;
}
