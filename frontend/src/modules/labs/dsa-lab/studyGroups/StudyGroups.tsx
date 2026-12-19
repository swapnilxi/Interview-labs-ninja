'use client';

import Link from 'next/link';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { apiJson } from '@/lib/http/apiClient';
import { onAuthChange } from '@/lib/auth/tokenStore';
import { initialsFor } from '@/lib/ui/initials';
import { invalidateLabProgress } from '@/modules/labs/common/useLabProgress';
import Icon from '@/components/ui/AppIcon';
import GroupWorkspace from '@/modules/study-groups/GroupWorkspace';
import GroupDirectory, { type GroupCard, type GroupStatus } from '@/modules/study-groups/GroupDirectory';
import { Sheet } from '@/modules/study-groups/ui';
import { ClassReview } from '@/modules/study-groups/Forms';
import { Bell } from '@/modules/study-groups/Dashboard';
import StudyGroupProgress, { Progress, type WeeklyActivity } from './StudyGroupProgress';

type Person={id:number;name:string};
type Group={id:string;name:string;description:string;hostId:number;hostName:string};
type Question={id:string;name:string;brief:string;category:string;difficulty:string;addedBy:number|null;doneBy:number[]};
type Detail={group:Group;status:GroupStatus;canManage:boolean;pending:Person[];members:Person[];questions:Question[];shareable:{id:string;name:string}[];myPlanIds:string[];me:number;weeklyActivity?:WeeklyActivity};
const API='/dsa/study-groups';
const dsaBase='/dsa-lab/study-groups';
const btn='inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors hover:mix-bg-foreground/[0.06] disabled:opacity-50';
const primary=btn+' bg-primary text-primary-foreground hover:mix-bg-primary/90';
const input='min-h-[44px] w-full rounded-lg border bg-card px-3 py-2 text-sm text-foreground';
const card='lab-edge rounded-2xl bg-card p-4';
const link=(id:string, base=dsaBase)=>base+'?group='+encodeURIComponent(id);
const filters=[['all','All questions'],['allDone','Done by all'],['anyDone','Done by anyone'],['undone','Still undone'],['noneDone','Done by no one'],['mine','My questions'],['myAdded','My added questions'],['myDone','Done by me'],['myTodo','Not done by me'],['person','Done by name']];
const MEMBER_ADDED_PATTERN = 'member-added';
function PersonMark({ person, isMe, accountName }: { person: Person; isMe: boolean; accountName?: string }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border py-0.5 pl-0.5 pr-2 text-xs">
      <span aria-hidden="true" className="inline-flex h-[1.5rem] w-[1.5rem] shrink-0 items-center justify-center rounded-full mix-bg-primary/15 font-semibold text-primary">
        {initialsFor(accountName || person.name)}
      </span>
      <span className="break-all">{person.name}{isMe && <span className="text-muted-foreground"> (you)</span>}</span>
    </span>
  );
}
export default function StudyGroups(){
  const router=useRouter(), params=useSearchParams(), groupId=params.get('group')||'';
  const base = usePathname();
  const [review, setReview] = useState(params.get('review') === 'classes');
  const { user } = useAuth();
  const [cards,setCards]=useState<GroupCard[]>([]),[detail,setDetail]=useState<Detail|null>(null);
  const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[note,setNote]=useState('');
  const [create,setCreate]=useState(false),[name,setName]=useState(''),[description,setDescription]=useState('');
  const [search,setSearch]=useState(''),[filter,setFilter]=useState('all'),[person,setPerson]=useState(''),[pattern,setPattern]=useState('');
  const [add,setAdd]=useState(false),[topicId,setTopicId]=useState(''),[question,setQuestion]=useState(''),[brief,setBrief]=useState('');
  const [difficulty, setDifficulty] = useState('');
  const requestId=useRef(0), mutation=useRef(false);
  const refresh=useCallback(async (silent=false)=>{
    const id=++requestId.current;
    if(!silent){setLoading(true);setError('');}
    try {
      if(groupId) {const data=await apiJson<Detail>(API+'?group='+encodeURIComponent(groupId),{cache:'no-store'});if(id===requestId.current)setDetail(data);}
      else {const data=await apiJson<{groups:GroupCard[]}>(API,{cache:'no-store'});if(id===requestId.current)setCards(data.groups);}
    } catch(e) {if(id===requestId.current){setError(e instanceof Error?e.message:'Could not load study groups');setDetail(null);setCards([]);}}
    finally {if(id===requestId.current)setLoading(false);}
  },[groupId]);
  useEffect(()=>{
    setDetail(null);setSearch('');setFilter('all');setPerson('');setPattern('');setDifficulty('');setNote('');setAdd(false);
    void refresh();
    const timer=window.setInterval(()=>{if(!mutation.current&&document.visibilityState==='visible')void refresh(true);},15000);
    const onFocus=()=>{if(!mutation.current)void refresh(true);};
    window.addEventListener('focus',onFocus);
    const off=onAuthChange(()=>{++requestId.current;setCards([]);setDetail(null);void refresh();});
    return ()=>{++requestId.current;window.clearInterval(timer);window.removeEventListener('focus',onFocus);off();};
  },[refresh]);
  const activityDate = detail?.weeklyActivity?.today;
  useEffect(() => {
    if (!activityDate) return;
    const nextMidnight = Date.parse(activityDate + 'T00:00:00+05:30') + 86_400_000;
    const delay = nextMidnight - Date.now();
    if (delay <= 0) return;
    const timer = window.setTimeout(() => { if (!mutation.current) void refresh(true); }, delay);
    return () => window.clearTimeout(timer);
  },[activityDate,refresh]);
  async function act(action:string,payload:Record<string,unknown>={}){
    if(mutation.current)return false;
    mutation.current=true;setBusy(true);setError('');setNote('');++requestId.current;
    try{
      const result=await apiJson<{id:string}>(API,{method:'POST',body:JSON.stringify({action,groupId,...payload})});
      if(action==='create'){setCreate(false);setName('');setDescription('');router.push(link(result.id,base));}
      else {if(action==='complete')invalidateLabProgress('dsa');await refresh(true);setNote(action==='join'?'Join request sent. Wait for host or admin approval.':'Saved');}
      return true;
    }catch(e){setError(e instanceof Error?e.message:'Could not save change');return false;}
    finally{mutation.current=false;setBusy(false);}
  }
  async function copyInvite(){try{await navigator.clipboard.writeText(window.location.origin+link(groupId));setNote('Invitation link copied');}catch{setNote('Copy this invitation URL from your address bar.');}}
  const shown=useMemo(()=>{
    if(!detail)return [];
    const q=search.trim().toLowerCase(), total=detail.members.length;
    return detail.questions.filter(item=>{
      if(q&&!(item.name+' '+item.category).toLowerCase().includes(q))return false;
      if (difficulty && item.difficulty !== difficulty) return false;
      if (pattern === MEMBER_ADDED_PATTERN) {
        if (item.addedBy === null || item.addedBy === detail.me) return false;
      } else if (pattern && pattern !== 'category:' + item.category) {
        return false;
      }
      const n=item.doneBy.length, mine=item.doneBy.includes(detail.me);
      switch(filter){
        case 'allDone':return total>0&&n===total;
        case 'anyDone':return n>0;
        case 'undone':return n<total;
        case 'noneDone':return n===0;
        case 'mine':return detail.myPlanIds.includes(item.id);
        case 'myAdded':return item.addedBy===detail.me;
        case 'myDone':return mine;
        case 'myTodo':return !mine;
        case 'person':return !!person&&item.doneBy.includes(Number(person));
        default:return true;
      }
    });
  },[detail,search,filter,pattern,person,difficulty]);
  const renderQuestions=(items:Question[], remind?: (id:number)=>void, canRemind?: (id:number)=>boolean)=>items.length?<div className="grid gap-3 lg:grid-cols-2">{items.map(q=>{
    const mine=q.doneBy.includes(detail!.me), owner=detail!.members.find(m=>m.id===q.addedBy);
    return <article key={q.id} id={'group-item-'+q.id} className={card+' flex flex-col gap-3'}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><div className="mb-1 flex flex-wrap gap-2 text-xs text-muted-foreground"><span>{q.category}</span><span>·</span><span>{q.difficulty}</span></div>
        {q.addedBy===null||q.addedBy===detail!.me?<Link href={'/dsa-lab?topic='+encodeURIComponent(q.id)} className="font-medium hover:underline">{q.name}</Link>:<p className="font-medium">{q.name}</p>}
        {owner&&<p className="mt-1 text-xs text-muted-foreground">Added by {owner.name}</p>}
        {q.addedBy!==null&&q.brief&&<p className="mt-2 whitespace-pre-wrap break-words text-sm text-muted-foreground">{q.brief}</p>}</div>
        <button type="button" title={mine?'Mark undone':'Mark done'} aria-label={(mine?'Mark undone: ':'Mark done: ')+q.name} aria-pressed={mine} disabled={busy} onClick={()=>void act('complete',{topicId:q.id,completed:!mine})} className={'flex h-10 w-10 shrink-0 items-center justify-center rounded-full border '+(mine?'bg-primary text-primary-foreground':'text-muted-foreground')}><Icon name="CheckIcon" size={18}/></button>
      </div>
      <div className="flex items-center justify-between text-xs text-muted-foreground"><span>{q.doneBy.length} of {detail!.members.length} done</span>{q.doneBy.length===detail!.members.length&&<span className="text-success">Done by all</span>}</div>
      <Progress done={q.doneBy.length} total={detail!.members.length}/>
      <div className="flex flex-wrap gap-1.5">
        {detail!.members.filter(m=>q.doneBy.includes(m.id)).map(m=>(
          <span className="inline-flex items-center gap-1" key={m.id}><PersonMark
            person={m}
            isMe={m.id===detail!.me}
            accountName={user && user.id===m.id ? user.display_name || user.email : undefined}
          />{remind && canRemind?.(m.id) && <Bell name={m.name} onClick={()=>remind(m.id)}/>}</span>
        ))}
        {!q.doneBy.length&&<span className="text-xs text-muted-foreground">Not completed yet</span>}
      </div>
      {q.addedBy!==null&&(q.addedBy===detail!.me||detail!.canManage)&&<button type="button" disabled={busy} onClick={()=>{if(window.confirm('Remove this question from the group? It will remain in the owner’s Lab.'))void act('unshare',{topicId:q.id});}} className="self-start text-xs text-muted-foreground hover:underline">Remove from group</button>}
    </article>;
  })}</div>:<div className={card+' text-sm text-muted-foreground'}>No matching questions.</div>;
  const labQuestions=shown.filter(q=>q.addedBy===null),memberQuestions=shown.filter(q=>q.addedBy!==null);
  const patterns = Array.from(new Set(detail?.questions
    .filter(q => q.addedBy === null || q.category !== 'User Added')
    .map(q => q.category))).sort();
  return <main className="dsa-type lab-page min-h-screen bg-background pb-[6rem] pt-[var(--chrome-top)] text-foreground"><div className="mx-auto max-w-[1200px] space-y-5 px-4 py-[1.5rem] md:px-8">
    {(groupId || base === dsaBase) && (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link className="inline-flex min-h-[44px] items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground"
          href={groupId ? base : '/dsa-lab'}>
          <Icon name="ChevronLeftIcon" size={16} />{groupId ? 'Study groups' : 'DSA Lab'}
        </Link>
        {groupId && <button className={btn} onClick={() => void refresh()} disabled={loading || busy}>
          <Icon name="ArrowPathIcon" size={16} />Refresh
        </button>}
      </div>
    )}
    {error && !create && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-error p-3 text-sm text-error">
      {error}{!groupId && <button className={btn} onClick={() => void refresh()}>Retry</button>}
    </div>}
    {note && <p role="status" className="text-sm text-muted-foreground">{note}</p>}
    {loading ? <div role="status" className={card}>Loading study groups…</div> : !groupId ? <>
      <GroupDirectory cards={cards} groupUrl={(id) => link(id, base)} createGroup={() => {
        setError('');
        setCreate(true);
      }} />
      {create && <Sheet title="Create group" close={() => setCreate(false)}>
        <form className="space-y-4" onSubmit={(event: FormEvent) => {
          event.preventDefault();
          void act('create', { name, description });
        }}>
          <label className="block text-sm font-medium">Group name
            <input className={input + ' mt-1'} value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required />
          </label>
          <label className="block text-sm font-medium">Description <span className="font-normal text-muted-foreground">(optional)</span>
            <textarea className={input + ' mt-1 py-2'} rows={3} value={description} onChange={(event) => setDescription(event.target.value)} maxLength={400} />
          </label>
          <p className="text-sm text-muted-foreground">Approved members can see your display name and learning progress. New members require approval.</p>
          {error && <p role="alert" className="text-sm text-error">{error}</p>}
          <button className={primary} disabled={busy || !name.trim()}>{busy ? 'Creating group…' : 'Create group'}</button>
        </form>
      </Sheet>}
      {user && ['instructor', 'admin', 'superadmin'].includes(user.role) && <div className="mx-auto max-w-3xl">
        <button className={btn} onClick={() => setReview((value) => !value)} aria-expanded={review}>Review AI LMS class requests</button>
      </div>}
      {review && user && ['instructor','admin','superadmin'].includes(user.role) && <ClassReview/>}</>:detail?<><header className="space-y-4 rounded-2xl border border-[color:var(--color-separator)] bg-card p-4 sm:p-5"><div className="flex items-start justify-between gap-3"><div className="min-w-0 flex-1"><h1 className="break-words font-heading text-[1.75rem] font-semibold leading-tight tracking-tight">{detail.group.name}</h1><p className="mt-1 text-sm text-muted-foreground">Hosted by {detail.group.hostName}</p><p className="mt-2 break-words text-sm">{detail.group.description}</p></div>{detail.status==='approved'&&<button className={btn + ' shrink-0'} aria-label="Invite link" title="Invite link" onClick={()=>void copyInvite()}><Icon name="LinkIcon" size={18}/><span className="hidden sm:inline">Invite link</span></button>}</div>
      {detail.status==='approved'?null:<div className="space-y-3"><p className="text-sm text-muted-foreground">{detail.status==='pending'?'Your request is waiting for approval.':detail.status==='declined'?'Your request was not approved.':'Join to share your learning progress with approved members. Your request needs host or admin approval.'}</p>{detail.status==='none'&&<button className={primary} disabled={busy} onClick={()=>void act('join')}>Request to join</button>}</div>}</header>
      {detail.canManage&&detail.pending.length>0&&<section className={card+' space-y-3'}><h2 className="font-semibold">Join requests ({detail.pending.length})</h2>{detail.pending.map(p=><div key={p.id} className="flex flex-wrap items-center justify-between gap-2 border-b pb-2"><span>{p.name}</span><div className="flex gap-2"><button className={btn} disabled={busy} onClick={()=>void act('decline',{userId:p.id})}>Decline</button><button className={primary} disabled={busy} onClick={()=>void act('approve',{userId:p.id})}>Approve</button></div></div>)}</section>}
      {(detail.status==='approved'||detail.canManage)&&<GroupWorkspace key={groupId} groupId={groupId} role={user?.role} updateMembership={act} legacy={(remind,canRemind)=>detail.status==='approved'&&<>
      <section className={card+' space-y-3'}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Member progress</h2>
          {detail.group.hostId!==detail.me&&<button className={btn} disabled={busy} onClick={()=>{if(window.confirm('Leave this group and stop sharing your progress?'))void act('leave');}}>Leave group</button>}
        </div>
        <StudyGroupProgress
          activity={detail.weeklyActivity}
          members={detail.members}
          questions={detail.questions}
          me={detail.me}
          host={detail.group.hostId}
          removeDisabled={busy}
          onNudge={remind}
          canNudge={canRemind}
          onRemove={detail.canManage ? userId => {
            if (window.confirm('Remove this member from the group?')) void act('remove', { userId });
          } : undefined}
        />
      </section>
      <section className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">Questions</h2><button className={primary} onClick={()=>setAdd(v=>!v)}><Icon name="PlusIcon" size={16}/>Add question</button></div>
      {add&&<div className={card+' space-y-3'}><h3 className="font-semibold">Share a member question</h3><p className="text-xs text-muted-foreground">Share only questions you want other members to see. Shared title, difficulty and brief will be visible.</p><form className="flex flex-wrap items-end gap-2" onSubmit={async e=>{e.preventDefault();if(await act('share',{topicId})){setTopicId('');setAdd(false);}}}><label className="flex-1 min-w-[180px] text-sm">From my private Lab questions<select className={input+' mt-1'} value={topicId} onChange={e=>setTopicId(e.target.value)}><option value="">Select a question</option>{detail.shareable.map(q=><option key={q.id} value={q.id}>{q.name}</option>)}</select></label><button className={btn} disabled={busy||!topicId}>Share</button></form><form className="space-y-2 border-t pt-3" onSubmit={async e=>{e.preventDefault();if(await act('add',{name:question,brief})){setQuestion('');setBrief('');setAdd(false);}}}><label className="block text-sm">New question title<input className={input+' mt-1'} value={question} onChange={e=>setQuestion(e.target.value)} maxLength={200} required/></label><label className="block text-sm">Question details<textarea className={input+' mt-1'} value={brief} onChange={e=>setBrief(e.target.value)} maxLength={2000}/></label><button className={primary} disabled={busy||!question.trim()}>Add to group and my Lab</button></form></div>}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <input className={input} aria-label="Search questions" placeholder="Search questions" value={search} onChange={e=>setSearch(e.target.value)}/>
        <select aria-label="Filter questions" className={input} value={filter} onChange={e=>setFilter(e.target.value)}>{filters.map(([id,label])=><option value={id} key={id}>{label}</option>)}</select>
        <select aria-label="Filter by pattern" className={input} value={pattern} onChange={e=>setPattern(e.target.value)}>
          <option value="">All patterns</option>
          <option value={MEMBER_ADDED_PATTERN}>Member-added questions</option>
          {patterns.map(category => <option key={category} value={'category:' + category}>{category}</option>)}
        </select>
        <select aria-label="Filter by difficulty" className={input} value={difficulty} onChange={e => setDifficulty(e.target.value)}>
          <option value="">All difficulties</option>
          {[...new Set(detail.questions.map(q => q.difficulty).filter(Boolean))].sort().map(level => (
            <option key={level} value={level}>{level}</option>
          ))}
        </select>
        {filter==='person'&&<select aria-label="Member name" className={input} value={person} onChange={e=>setPerson(e.target.value)}><option value="">Select member</option>{detail.members.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select>}
      </div>
      {pattern !== MEMBER_ADDED_PATTERN && (
        <>
          <div className="flex items-center justify-between"><h3 className="font-semibold">From DSA Lab</h3><span className="text-xs text-muted-foreground">{labQuestions.length} questions</span></div>
          {renderQuestions(labQuestions,remind,canRemind)}
        </>
      )}
      <div className="flex items-center justify-between pt-3"><h3 className="font-semibold">Member questions</h3><span className="text-xs text-muted-foreground">{memberQuestions.length} questions</span></div>{renderQuestions(memberQuestions,remind,canRemind)}
      </section></>}/>}</>:<p className="text-sm text-muted-foreground">Study group unavailable.</p>}
  </div></main>;
}
