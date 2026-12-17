'use client';

import React, { useId, useRef, useState } from 'react';
import Icon from '@/components/ui/AppIcon';
import { buildAgentTask, type AgentTaskInput } from '../utils/agentTask';

/** A virtual setup lesson and locally built, editable handoff. Never modifies LMS records or makes AI calls. */
export default function AgentTaskHandoff(props: AgentTaskInput) {
  const dialog = useRef<HTMLDialogElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const heading = useId();
  const spec = buildAgentTask(props);
  const [prompt, setPrompt] = useState('');
  const [status, setStatus] = useState('');
  const open = () => {
    setPrompt(spec.markdown);
    setStatus('');
    dialog.current?.showModal();
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(prompt); setStatus('Copied prompt.'); }
    catch { textarea.current?.select(); setStatus('Select and copy the prompt manually.'); }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([prompt], { type: 'text/markdown;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = spec.filename;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus('Download started.');
  };
  const btnClass = 'inline-flex items-center justify-center gap-1.5 max-w-full px-3 py-2 rounded-lg border border-border bg-card text-foreground text-xs font-semibold hover:bg-muted transition-colors break-all';
  const button = <button ref={trigger} type="button" onClick={open} className={btnClass} title="Open Antigravity implementation prompt"><Icon name="DocumentTextIcon" size={14} /><span>{spec.filename}</span></button>;
  return <>
    {props.setup ? <section className="rounded-xl border border-border bg-card p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0"><span className="text-[11px] font-bold uppercase tracking-wider text-primary">Day 0 · Start here</span><h2 className="text-base font-semibold text-foreground">Project details &amp; scaffold</h2><p className="text-xs text-muted-foreground mt-1">{props.subject?.description || props.lmsClass.description || 'Review the project context and establish the initial workspace.'}</p></div>{button}
    </section> : button}
    <dialog ref={dialog} aria-labelledby={heading} onClose={()=>trigger.current?.focus()} className="w-full sm:max-w-3xl max-h-[95dvh] overflow-y-auto rounded-2xl border border-border bg-card text-foreground p-0 backdrop:bg-black/60 shadow-xl">
      <div className="sticky top-0 z-10 p-4 sm:p-5 border-b border-border bg-card flex items-start justify-between gap-3">
        <div className="min-w-0"><p className="text-xs font-semibold text-primary">Antigravity / coding agent</p><h2 id={heading} className="mt-1 text-lg font-semibold break-all">{spec.filename}</h2></div>
        <button type="button" className={btnClass} onClick={()=>dialog.current?.close()}>Close</button>
      </div>
      <div className="p-4 sm:p-5 space-y-4">
        <p className="text-sm text-muted-foreground">{props.setup ? 'Start with the project details. Scaffold only if no project exists.' : 'Implement this focused lesson in the existing project.'} Review and edit the prompt before sending it to your agent. No AI request is made.</p>
        <label className="block text-xs font-semibold">Markdown prompt
          <textarea ref={textarea} value={prompt} onChange={e=>setPrompt(e.target.value)} spellCheck={false} rows={18} className="mt-2 w-full rounded-lg border border-border bg-background p-3 text-sm font-mono leading-relaxed min-h-64 resize-y" />
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="rounded-lg bg-primary text-primary-foreground px-4 py-2 text-sm font-semibold" onClick={copy}>Copy prompt</button>
          <button type="button" className={btnClass} onClick={download}>Download .md</button>
        </div>
        <p className="text-xs text-muted-foreground" role="status">{status}</p>
      </div>
    </dialog>
  </>;
}
