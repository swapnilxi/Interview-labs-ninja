'use client';

import { useState } from 'react';
import Link from 'next/link';
import { progressPercent, streaks } from 'fe-apis/studyGroups/metrics';
import type { MemberMetrics, Subject, Workspace } from 'fe-apis/studyGroups/types';
import { Bell } from './Dashboard';
import { btn, card, input, label, primary, Sheet, type Save } from './ui';

const kinds = [
  ['topic', 'Topic or subtopic'],
  ['question', 'Practice question'],
  ['objective', 'Learning objective'],
  ['resource', 'Shared resource'],
  ['assignment', 'Assignment'],
  ['plan', 'Study plan'],
  ['challenge', 'Weekly challenge'],
  ['note', 'Shared note'],
  ['doubt', 'Doubt or question'],
];

export function SubjectTargets({
  view,
  subject,
  save,
  includeStats = true,
}: {
  view: Workspace;
  subject: Subject;
  save: Save;
  includeStats?: boolean;
}) {
  const own = view.members
    .find((row) => row.id === view.me)
    ?.subjects.find((row) => row.subjectId === subject.id);
  const days = own?.days ?? {};
  const streak = streaks(Object.keys(days), view.today);
  const weekTotal = view.week.reduce((sum, date) => sum + (days[date] ?? 0), 0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <section className={card + ' space-y-3'}>
      {includeStats && (
        <>
          <h2 className="font-semibold">Your progress</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              [own?.total ? progressPercent([own]) + '%' : '—', 'Complete'],
              [(own?.total ?? 0) - (own?.completed ?? 0), 'Pending'],
              [streak.current + ' days', 'Current streak'],
              [streak.longest + ' days', 'Longest streak'],
            ].map(([value, title]) => (
              <div key={title}>
                <p className="text-xl font-semibold tabular-nums">{value}</p>
                <p className="text-xs text-muted-foreground">{title}</p>
              </div>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">
            {days[view.today] ?? 0} completed today · {weekTotal} this week
          </p>
          {own?.target > 0 && (
            <p className="text-sm">
              {weekTotal} of {own.target} toward your weekly target
            </p>
          )}
        </>
      )}
      <details>
        <summary className="cursor-pointer text-sm font-medium">Weekly learning targets</summary>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          {(
            [
              ...(view.isMember ? [['personal', 'My target', own?.target ?? 0]] : []),
              ...(view.canManage ? [['group', 'Group default', subject.weeklyTarget]] : []),
            ] as [string, string, number][]
          ).map(([scope, title, value]) => (
            <form
              key={scope}
              className="flex items-end gap-2"
              onSubmit={async (event) => {
                event.preventDefault();
                setBusy(true);
                setError('');
                const target = Number(new FormData(event.currentTarget).get('target'));
                try {
                  await save('target', { subjectId: subject.id, scope, target });
                } catch (reason) {
                  setError(reason.message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <label className={label + ' flex-1'}>
                {title}
                <input
                  name="target"
                  className={input}
                  type="number"
                  min={0}
                  max={1000}
                  defaultValue={value}
                  required
                />
              </label>
              <button className={btn} disabled={busy}>
                Save
              </button>
            </form>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Targets count completed items each week. Set 0 to turn a target off.
        </p>
        {error && (
          <p role="alert" className="text-sm text-error">
            {error}
          </p>
        )}
      </details>
    </section>
  );
}

export default function SubjectWorkspace({
  view,
  subject,
  itemId,
  selectItem,
  save,
  onNudge,
}: {
  view: Workspace;
  subject: Subject;
  itemId: string;
  selectItem: (id?: string) => void;
  save: Save;
  onNudge: (member: MemberMetrics) => void;
}) {
  const [filter, setFilter] = useState('all');
  const [topic, setTopic] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [memberId, setMemberId] = useState('');
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<'item' | 'proposal'>();
  const [kind, setKind] = useState('topic');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const activeItem = view.items.find((item) => item.id === itemId);
  const shown = view.items.filter((item) => {
    if (
      (topic && item.topic !== topic) ||
      (difficulty && item.difficulty !== difficulty) ||
      (search &&
        ![item.title, item.topic].some((value) =>
          value.toLowerCase().includes(search.trim().toLowerCase())
        ))
    )
      return false;
    const done = item.doneBy.includes(view.me);
    switch (filter) {
      case 'mine':
        return done;
      case 'pending':
        return !done;
      case 'everyone':
        return item.eligibleCount > 0 && item.doneBy.length === item.eligibleCount;
      case 'anyone':
        return item.doneBy.length > 0;
      case 'member':
        return item.doneBy.includes(Number(memberId));
      case 'added':
        return item.addedBy !== null;
      case 'deadlines':
        return Boolean(item.dueOn && item.dueOn >= view.today);
      default:
        return true;
    }
  });

  async function run(action: string, fields: Record<string, unknown>) {
    setBusy(true);
    setError('');
    try {
      await save(action, { subjectId: subject.id, ...fields });
      return true;
    } catch (reason) {
      setError(reason.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="break-words text-xl font-semibold">{subject.title}</h2>
          {subject.description && (
            <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted-foreground">
              {subject.description}
            </p>
          )}
        </div>
        {(view.isMember || view.canManage) && (
          <button
            className={btn}
            onClick={() => {
              setKind('topic');
              setError('');
              setForm('item');
            }}
          >
            Add learning item
          </button>
        )}
        {view.isMember && (
          <button
            className={btn}
            onClick={() => {
              setError('');
              setForm('proposal');
            }}
          >
            Propose resource
          </button>
        )}
      </div>
      <SubjectTargets view={view} subject={subject} save={save} />
      {error && !form && (
        <p role="alert" className="rounded-xl border border-error p-3 text-sm text-error">
          {error}
        </p>
      )}
      <details className={card}>
        <summary className="cursor-pointer font-medium">Find learning items</summary>
        <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <label className={label}>
            Search
            <input className={input} value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          <label className={label}>
            Completion
            <select className={input} value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="all">All items</option>
              <option value="mine">Completed by me</option>
              <option value="pending">Pending for me</option>
              <option value="everyone">Completed by everyone</option>
              <option value="anyone">Completed by anyone</option>
              <option value="member">Completed by selected member</option>
              <option value="added">Member-added content</option>
              <option value="deadlines">Upcoming deadlines</option>
            </select>
          </label>
          {filter === 'member' && (
            <label className={label}>
              Member
              <select
                className={input}
                value={memberId}
                onChange={(e) => setMemberId(e.target.value)}
              >
                <option value="">Choose a member</option>
                {view.members.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className={label}>
            Topic
            <select className={input} value={topic} onChange={(e) => setTopic(e.target.value)}>
              <option value="">All topics</option>
              {[...new Set(view.items.map((item) => item.topic).filter(Boolean))]
                .sort()
                .map((value) => (
                  <option key={value}>{value}</option>
                ))}
            </select>
          </label>
          <label className={label}>
            Difficulty
            <select
              className={input}
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
            >
              <option value="">All levels</option>
              {[...new Set(view.items.map((item) => item.difficulty).filter(Boolean))]
                .sort()
                .map((value) => (
                  <option key={value}>{value}</option>
                ))}
            </select>
          </label>
        </div>
      </details>
      {!shown.length && (
        <p className={card + ' text-muted-foreground'}>
          {view.items.length
            ? 'No items match these filters.'
            : 'This subject has no learning items yet.'}
        </p>
      )}
      <div className="grid gap-3 lg:grid-cols-2">
        {shown.map((item) => {
          const done = item.doneBy.includes(view.me);
          return (
            <article
              key={item.id}
              className={card + ' space-y-3'}
              aria-current={item.id === itemId ? 'true' : undefined}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs capitalize text-muted-foreground">
                    {[item.kind, item.topic, item.difficulty].filter(Boolean).join(' · ')}
                  </p>
                  <h3 className="break-words text-base font-semibold">
                    {item.href ? (
                      <Link href={item.href} className="hover:underline">
                        {item.title}
                      </Link>
                    ) : (
                      item.title
                    )}
                  </h3>
                </div>
                {view.isMember && (item.assignedTo === null || item.assignedTo === view.me) && (
                  <button
                    aria-pressed={done}
                    type="button"
                    disabled={busy}
                    className={done ? primary : btn}
                    onClick={() => void run('complete', { itemId: item.id, completed: !done })}
                  >
                    {done ? 'Completed' : 'Mark complete'}
                  </button>
                )}
              </div>
              {item.description && (
                <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">
                  {item.description}
                </p>
              )}
              {item.dueOn && (
                <p className="text-sm">
                  Due <time dateTime={item.dueOn}>{item.dueOn}</time>
                </p>
              )}
              {item.assignedTo !== null && (
                <p className="text-sm">
                  Assigned to{' '}
                  {view.members.find((member) => member.id === item.assignedTo)?.name ?? 'a member'}
                </p>
              )}
              <details className="text-sm">
                <summary className="cursor-pointer text-muted-foreground">
                  {item.doneBy.length} of {item.eligibleCount} completed
                </summary>
                <div className="mt-2 flex flex-wrap gap-2">
                  {view.members
                    .filter((member) => item.doneBy.includes(member.id))
                    .map((member) => (
                      <span
                        key={member.id}
                        className="flex items-center gap-1 rounded-lg bg-muted px-2"
                      >
                        {member.name}
                        {view.isMember && member.canNudge && (
                          <Bell name={member.name} onClick={() => onNudge(member)} />
                        )}
                      </span>
                    ))}
                </div>
              </details>
              <button className={btn} onClick={() => selectItem(item.id)}>
                Discussion
              </button>
            </article>
          );
        })}
      </div>
      {activeItem && (
        <Sheet title={activeItem.title} close={() => selectItem()}>
          <div className="space-y-3">
            {activeItem.href && (
              <Link href={activeItem.href} className="text-sm text-primary underline">
                Open learning item
              </Link>
            )}
            {activeItem.description && (
              <p className="whitespace-pre-wrap break-words text-sm">{activeItem.description}</p>
            )}
            <h3 className="font-semibold">Discussion</h3>
            {!view.discussion.length && (
              <p className="text-sm text-muted-foreground">
                Start with a question, a note or what helped you understand this item.
              </p>
            )}
            {view.discussion.map((comment) => (
              <div key={comment.id} className="rounded-xl border p-3">
                <p className="text-xs text-muted-foreground">{comment.name || 'Member'}</p>
                <p className="whitespace-pre-wrap break-words text-sm">{comment.body}</p>
                {(view.canManage || comment.userId === view.me) && (
                  <button
                    className={btn + ' mt-2'}
                    disabled={busy}
                    onClick={() => void run('remove-comment', { itemId, commentId: comment.id })}
                  >
                    Remove comment
                  </button>
                )}
              </div>
            ))}
            {error && (
              <p role="alert" className="text-sm text-error">
                {error}
              </p>
            )}
            {view.isMember && (
              <form
                className="space-y-2"
                onSubmit={async (event) => {
                  event.preventDefault();
                  const node = event.currentTarget;
                  if (await run('comment', { itemId, message: new FormData(node).get('message') }))
                    node.reset();
                }}
              >
                <label className={label}>
                  Add to discussion
                  <textarea className={input} name="message" required maxLength={2000} />
                </label>
                <button className={primary} disabled={busy}>
                  Post message
                </button>
              </form>
            )}
          </div>
        </Sheet>
      )}
      {form && (
        <Sheet
          title={form === 'proposal' ? 'Propose resource' : 'Add learning item'}
          close={() => setForm(undefined)}
        >
          <form
            className="space-y-3"
            onSubmit={async (event) => {
              event.preventDefault();
              const fields = Object.fromEntries(new FormData(event.currentTarget));
              const success =
                form === 'proposal'
                  ? await run('request', { ...fields, kind: 'resource', context: fields.href })
                  : await run('add-item', {
                      ...fields,
                      kind,
                      assignedTo: fields.assignedTo ? Number(fields.assignedTo) : null,
                    });
              if (success) setForm(undefined);
            }}
          >
            {form === 'item' && (
              <label className={label}>
                Type
                <select className={input} value={kind} onChange={(e) => setKind(e.target.value)}>
                  {kinds
                    .filter(([id]) => view.canManage || !['assignment', 'challenge'].includes(id))
                    .map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                </select>
              </label>
            )}
            <label className={label}>
              Title
              <input
                className={input}
                name="title"
                required
                maxLength={form === 'proposal' ? 120 : 200}
              />
            </label>
            <label className={label}>
              Details
              <textarea
                className={input}
                name="description"
                rows={4}
                maxLength={form === 'proposal' ? 2000 : 5000}
              />
            </label>
            <label className={label}>
              Link (optional)
              <input className={input} name="href" maxLength={1000} />
            </label>
            {form === 'item' && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <label className={label}>
                    Topic or parent topic
                    <input className={input} name="topic" maxLength={120} />
                  </label>
                  <label className={label}>
                    Difficulty
                    <select className={input} name="difficulty">
                      <option value="">Unspecified</option>
                      <option>Easy</option>
                      <option>Medium</option>
                      <option>Hard</option>
                    </select>
                  </label>
                </div>
                <label className={label}>
                  Target date (optional)
                  <input className={input} name="dueOn" type="date" />
                </label>
                {view.canManage && (kind === 'assignment' || kind === 'challenge') && (
                  <label className={label}>
                    Assigned to
                    <select className={input} name="assignedTo">
                      <option value="">Everyone eligible</option>
                      {view.members
                        .filter((row) => row.subjects.some((s) => s.subjectId === subject.id))
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
              </>
            )}
            {error && (
              <p role="alert" className="text-sm text-error">
                {error}
              </p>
            )}
            <button className={primary} disabled={busy}>
              {form === 'item' ? 'Add to subject' : 'Submit proposal'}
            </button>
          </form>
        </Sheet>
      )}
    </section>
  );
}
