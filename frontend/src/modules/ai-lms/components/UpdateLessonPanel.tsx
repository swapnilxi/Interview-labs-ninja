'use client';
import React, { useEffect, useState } from 'react';
import { lmsService } from '../services/lmsService';
import type { LmsLesson } from '../types';
export interface LessonRevision { instruction:string;generated_html:string;summary:string }
type Version={version:number;title:string;model:string;created_at:string};
type Full=Version&{generated_html:string;summary:string};
interface Props {lesson:LmsLesson;revision:LessonRevision|null;onRevisionChange:(revision:LessonRevision|null)=>void;onApplied:(updated:LmsLesson)=>void}
export default function UpdateLessonPanel({lesson}:Props){
  const [versions,setVersions]=useState<Version[]>([]);
  const [selected,setSelected]=useState<Full|null>(null);
  const [instruction,setInstruction]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(true);
  useEffect(()=>{let active=true;setLoading(true);setSelected(null);setVersions([]);setError('');
    lmsService.listLessonRevisions(lesson.id).then(v=>{if(active)setVersions(v)}).catch(e=>{if(active)setError(e.message)}).finally(()=>{if(active)setLoading(false)});
    return ()=>{active=false};
  },[lesson.id]);
  async function generate(mode:'update'|'regenerate'){
    setBusy(true);setError('');
    try{const row=await lmsService.reviseLesson(lesson.id,instruction.trim(),mode,mode==='update'?(selected?.version??1):1);
      setSelected(row);setVersions(old=>[row,...old.filter(v=>v.version!==row.version)]);setInstruction('');
    }catch(e){setError(e instanceof Error?e.message:'Could not save version');}
    finally{setBusy(false)}
  }
  async function select(version:number){
    if(version===1){setSelected(null);return}
    setBusy(true);setError('');
    try{setSelected(await lmsService.getLessonRevision(lesson.id,version))}
    catch(e){setError(e instanceof Error?e.message:'Could not load version')}
    finally{setBusy(false)}
  }
  return <div className="space-y-4">
    <section className="rounded-2xl border border-border bg-card p-4 space-y-3">
      <h3 className="text-base font-semibold">Customize lesson</h3>
      <p className="text-sm text-muted-foreground">Version 1 is shared with everyone. Regenerate or update the selected version using your selected AI model in Config; each result is saved automatically as a private version, even for admins.</p>
      <label className="block text-sm">Your instructions<textarea value={instruction} onChange={e=>setInstruction(e.target.value)} rows={3} maxLength={4000} placeholder="Make the lesson more practical or explain in simpler terms" className="mt-2 w-full rounded-lg border border-border bg-background p-3 text-sm"/></label>
      <div className="flex flex-wrap gap-2"><button disabled={busy||loading} onClick={()=>void generate('regenerate')} className="rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground disabled:opacity-50">{busy?'Please wait…':'Regenerate privately'}</button>
      <button disabled={busy||loading||instruction.trim().length<3} onClick={()=>void generate('update')} className="rounded-lg border border-border px-4 py-2 text-sm disabled:opacity-50">Update private version</button></div>
      {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
      <label className="block text-sm">Lesson version<select disabled={busy||loading} value={selected?.version??1} onChange={e=>void select(Number(e.target.value))} className="mt-2 w-full rounded-lg border border-border bg-background p-3 text-sm">
        {versions.map(v=><option key={v.version} value={v.version}>Version {v.version} · Private · {v.model}</option>)}<option value={1}>Version 1 · Shared original</option>
      </select></label>
      {loading&&<p role="status" className="text-xs text-muted-foreground">Loading versions…</p>}
      {selected&&<p className="text-xs text-muted-foreground">Version {selected.version} · Saved {selected.created_at} · Only visible to you</p>}
    </section>
    <iframe title={selected?'Private lesson version '+selected.version:'Shared lesson version 1'} srcDoc={selected?.generated_html??lesson.generated_html} sandbox="allow-scripts" className="w-full min-h-[75vh] rounded-2xl border border-border bg-card"/>
  </div>;
}
