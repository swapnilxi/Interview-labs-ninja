'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { apiJson } from '@/lib/http/apiClient';
import { countWords } from 'fe-apis/studyGroups/metrics';
import type {
  LearningRequest,
  MemberMetrics,
  Preferences,
  Subject,
  Workspace,
} from 'fe-apis/studyGroups/types';
import {
  btn,
  card,
  endpoint,
  groupAction,
  groupQuery,
  input,
  label,
  primary,
  type Save,
} from './ui';

type Catalog = { labs: Option[]; classes: Option[] };
type Option = { id: string; title: string };
type SourceItem = Option & { topic: string };

export function SubjectForm({
  groupId,
  save,
  manage,
  select,
  close,
}: {
  groupId: string;
  save: Save;
  manage: boolean;
  select: (subjectId: string) => void;
  close: () => void;
}) {
  const [kind, setKind] = useState(manage ? 'custom' : 'subject');
  const [catalog, setCatalog] = useState<Catalog>();
  const [sourceId, setSourceId] = useState('');
  const [resources, setResources] = useState<SourceItem[]>();
  const [chosen, setChosen] = useState<string[]>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const importing = kind === 'lab' || kind === 'lms' || kind === 'plan';

  useEffect(() => {
    if (!importing) return;
    let stale = false;
    apiJson<Catalog>(groupQuery(groupId, { catalog: '1' }))
      .then((data) => {
        if (!stale) setCatalog(data);
      })
      .catch((reason) => {
        if (!stale) setError(reason.message);
      });
    return () => {
      stale = true;
    };
  }, [groupId, importing]);
  useEffect(() => {
    setResources(undefined);
    setChosen(undefined);
    if (!sourceId || !importing) return;
    let stale = false;
    apiJson<{ resources: SourceItem[] }>(
      groupQuery(groupId, { catalog: '1', source: kind, sourceId })
    )
      .then((data) => {
        if (!stale) setResources(data.resources);
      })
      .catch((reason) => {
        if (!stale) setError(reason.message);
      });
    return () => {
      stale = true;
    };
  }, [groupId, kind, importing, sourceId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setBusy(true);
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const result = importing
        ? await save('import', { ...fields, source: kind, sourceId, resourceIds: chosen })
        : kind === 'custom'
          ? await save('create-subject', fields)
          : await save('request', { ...fields, kind });
      if (typeof result.subjectId === 'string') select(result.subjectId);
      close();
    } catch (reason) {
      setError(reason.message);
    } finally {
      setBusy(false);
    }
  }

  function toggle(ids: string[], checked: boolean) {
    const selection = new Set(chosen ?? resources?.map((item) => item.id));
    for (const id of ids) {
      if (checked) selection.add(id);
      else selection.delete(id);
    }
    setChosen([...selection]);
  }

  const topics = [...new Set(resources?.map((item) => item.topic))];
  const sources = (kind === 'lab' ? catalog?.labs : catalog?.classes) ?? [];
  return (
    <form className="space-y-3" onSubmit={submit}>
      <label className={label}>
        How would you like to add a subject?
        <select
          className={input}
          value={kind}
          onChange={(e) => {
            setKind(e.target.value);
            setSourceId(e.target.value === 'plan' ? 'dsa' : '');
            setError('');
          }}
        >
          {manage && (
            <>
              <option value="custom">Create custom subject</option>
              <option value="lab">Import from Labs</option>
              <option value="plan">Import my DSA plan’s shared questions</option>
              <option value="lms">Import from AI LMS</option>
            </>
          )}
          {!manage && <option value="subject">Propose a subject</option>}
          <option value="class">Request a new AI LMS class</option>
        </select>
      </label>
      {importing ? (
        <>
          {kind !== 'plan' && (
            <>
              <label className={label}>
                {kind === 'lab' ? 'Lab' : 'Class'}
                <select
                  className={input}
                  required
                  value={sourceId}
                  onChange={(e) => {
                    setSourceId(e.target.value);
                    setError('');
                  }}
                >
                  <option value="">{catalog ? 'Choose a source' : 'Loading sources…'}</option>
                  {sources.map((source) => (
                    <option key={source.id} value={source.id}>
                      {source.title}
                    </option>
                  ))}
                </select>
              </label>
              {catalog && !sources.length && (
                <p className="text-sm text-muted-foreground">There are no accessible sources.</p>
              )}
            </>
          )}
          {kind === 'plan' && (
            <p className="text-sm text-muted-foreground">
              Choose shared questions from your active DSA plan to add to this group.
            </p>
          )}
          {sourceId && !resources && !error && (
            <p role="status" className="text-sm">
              Loading learning items…
            </p>
          )}
          {resources &&
            (resources.length ? (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm">{chosen?.length ?? resources.length} selected</span>
                  <div className="flex gap-2">
                    <button type="button" className={btn} onClick={() => setChosen(undefined)}>
                      Select all
                    </button>
                    <button type="button" className={btn} onClick={() => setChosen([])}>
                      Clear all
                    </button>
                  </div>
                </div>
                <div className="max-h-52 space-y-2 overflow-y-auto rounded-xl border p-2">
                  {topics.map((topic) => {
                    const items = resources.filter((resource) => resource.topic === topic);
                    return (
                      <details key={topic} className="rounded-lg bg-muted p-2">
                        <summary className="cursor-pointer text-sm font-medium">
                          {topic || 'General'} ({items.length})
                        </summary>
                        <label className="flex min-h-[40px] items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            checked={items.every((item) => !chosen || chosen.includes(item.id))}
                            onChange={(e) =>
                              toggle(
                                items.map((item) => item.id),
                                e.target.checked
                              )
                            }
                          />
                          Select section
                        </label>
                        {items.map((item) => (
                          <label
                            key={item.id}
                            className="flex min-h-[36px] items-center gap-2 text-sm"
                          >
                            <input
                              type="checkbox"
                              checked={!chosen || chosen.includes(item.id)}
                              onChange={(e) => toggle([item.id], e.target.checked)}
                            />
                            {item.title}
                          </label>
                        ))}
                      </details>
                    );
                  })}
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                This source has no learning items yet.
              </p>
            ))}
        </>
      ) : (
        <label className={label}>
          Description
          <textarea
            name="description"
            className={input}
            rows={3}
            required={kind === 'class'}
            maxLength={2000}
          />
        </label>
      )}
      <label className={label}>
        {importing ? 'Tab name (optional)' : 'Title'}
        <input name="title" className={input} required={!importing} maxLength={120} />
      </label>
      {kind === 'class' && (
        <>
          <label className={label}>
            Learning objectives
            <textarea name="objectives" className={input} required maxLength={2000} />
          </label>
          <label className={label}>
            Project context (optional)
            <textarea name="context" className={input} maxLength={2000} />
          </label>
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      )}
      <button
        className={primary}
        disabled={busy || (importing && (!resources?.length || chosen?.length === 0))}
      >
        {importing ? 'Import subject' : kind === 'custom' ? 'Create subject' : 'Submit request'}
      </button>
    </form>
  );
}

export function ReminderForm({
  view,
  member,
  subject,
  save,
  close,
}: {
  view: Workspace;
  member?: MemberMetrics;
  subject?: Subject;
  save: Save;
  close: () => void;
}) {
  const [audience, setAudience] = useState(member ? 'individual' : 'all');
  const [selected, setSelected] = useState<number[]>([]);
  const [mode, setMode] = useState('quick');
  const [message, setMessage] = useState('');
  const [subjectId, setSubjectId] = useState(subject?.id ?? '');
  const [itemId, setItemId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [requestId] = useState(
    () =>
      globalThis.crypto?.randomUUID?.() ??
      `reminder-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );
  const words = countWords(message);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await save('nudge', {
        requestId,
        audience,
        userId: member?.id,
        userIds: selected,
        mode,
        message,
        subjectId,
        itemId,
      });
      close();
    } catch (reason) {
      setError(reason.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="space-y-3">
      {!member && (
        <label className={label}>
          Send to
          <select className={input} value={audience} onChange={(e) => setAudience(e.target.value)}>
            <option value="all">All eligible members</option>
            <option value="selected">Selected members</option>
            <option value="weekly">Members with pending weekly targets</option>
            <option value="assignment">Members with pending assignments</option>
            <option value="opted-in">Members who opted in</option>
          </select>
        </label>
      )}
      {audience === 'selected' && (
        <fieldset className="max-h-40 overflow-y-auto rounded-xl border p-2">
          <legend className="px-1 text-sm">Recipients</legend>
          {view.members
            .filter((row) => row.canNudge)
            .map((row) => (
              <label className="flex min-h-[40px] items-center gap-2 text-sm" key={row.id}>
                <input
                  type="checkbox"
                  checked={selected.includes(row.id)}
                  onChange={(e) =>
                    setSelected(
                      e.target.checked
                        ? [...selected, row.id]
                        : selected.filter((id) => id !== row.id)
                    )
                  }
                />
                {row.name}
              </label>
            ))}
        </fieldset>
      )}
      <label className={label}>
        Reminder
        <select value={mode} onChange={(e) => setMode(e.target.value)} className={input}>
          <option value="quick">Quick nudge</option>
          <option value="personal">Personal nudge</option>
        </select>
      </label>
      {mode === 'personal' && (
        <label className={label}>
          Message
          <textarea
            rows={4}
            maxLength={2000}
            className={input}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            aria-describedby="word-count"
            required
          />
          <span
            id="word-count"
            aria-live="polite"
            className={'block text-xs ' + (words > 79 ? 'text-error' : 'text-muted-foreground')}
          >
            {words} / 79 words
          </span>
        </label>
      )}
      <label className={label}>
        Subject context
        <select
          className={input}
          value={subjectId}
          onChange={(e) => {
            setSubjectId(e.target.value);
            setItemId('');
          }}
        >
          <option value="">Whole group</option>
          {view.subjects
            .filter((s) => !s.archived)
            .map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
        </select>
      </label>
      {subjectId && subjectId === subject?.id && view.items.length > 0 && (
        <label className={label}>
          Learning item (optional)
          <select className={input} value={itemId} onChange={(e) => setItemId(e.target.value)}>
            <option value="">Whole subject</option>
            {view.items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </select>
        </label>
      )}
      {error && (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      )}
      <button
        className={primary}
        disabled={
          busy ||
          (mode === 'personal' && (words === 0 || words >= 80)) ||
          (audience === 'selected' && !selected.length) ||
          (audience === 'assignment' && !subjectId)
        }
      >
        Send reminder
      </button>
    </form>
  );
}

export function PreferencesForm({
  preferences,
  save,
  close,
}: {
  preferences: Preferences;
  save: Save;
  close: () => void;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="space-y-3"
      onSubmit={async (event) => {
        event.preventDefault();
        const values = new FormData(event.currentTarget);
        setError('');
        setBusy(true);
        try {
          await save('preferences', {
            ...Object.fromEntries(values),
            muted: values.has('muted'),
            optedIn: values.has('optedIn'),
          });
          close();
        } catch (reason) {
          setError(reason.message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="flex min-h-[44px] items-center gap-2 text-sm">
        <input type="checkbox" name="muted" defaultChecked={preferences.muted} />
        Mute reminders for this group
      </label>
      <label className="flex min-h-[44px] items-center gap-2 text-sm">
        <input type="checkbox" name="optedIn" defaultChecked={preferences.optedIn} />
        Opt in to accountability reminders
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className={label}>
          Quiet hours start
          <input
            className={input}
            type="time"
            name="quietStart"
            defaultValue={preferences.quietStart}
          />
        </label>
        <label className={label}>
          Quiet hours end
          <input
            className={input}
            type="time"
            name="quietEnd"
            defaultValue={preferences.quietEnd}
          />
        </label>
      </div>
      <label className={label}>
        Time zone
        <input
          className={input}
          name="timezone"
          maxLength={80}
          required
          defaultValue={preferences.timezone}
        />
      </label>
      <p className="text-xs text-muted-foreground">
        During quiet hours, reminders go to your notification centre silently.
      </p>
      {error && (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      )}
      <button className={primary} disabled={busy}>
        Save preferences
      </button>
    </form>
  );
}

export function RequestRows({
  requests,
  save,
  canReview,
  me,
}: {
  requests: LearningRequest[];
  save: Save;
  canReview: (request: LearningRequest) => boolean;
  me?: number;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function perform(action: string, fields: Record<string, unknown>) {
    setBusy(true);
    setError('');
    try {
      await save(action, fields);
    } catch (reason) {
      setError(reason.message);
    } finally {
      setBusy(false);
    }
  }
  if (!requests.length)
    return <p className="text-sm text-muted-foreground">No requests to show.</p>;
  return (
    <div className="space-y-3">
      {error && (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      )}
      {requests.map((request) => (
        <article key={request.id} className="space-y-2 rounded-xl border p-3">
          <div className="flex flex-wrap justify-between gap-2">
            <h3 className="break-words font-medium">{request.title}</h3>
            <span className="text-sm text-muted-foreground">
              {request.status === 'changes' ? 'Changes requested' : request.status}
            </span>
          </div>
          <p className="text-sm text-muted-foreground">
            {request.groupName} · {request.kind} request
          </p>
          {[request.description, request.objectives, request.context, request.response]
            .filter(Boolean)
            .map((part, index) => (
              <p key={index} className="whitespace-pre-wrap break-words text-sm">
                {part}
              </p>
            ))}
          {canReview(request) && request.status === 'pending' && (
            <form
              className="space-y-2"
              onSubmit={(event) => {
                event.preventDefault();
                const data = new FormData(
                  event.currentTarget,
                  (event.nativeEvent as SubmitEvent).submitter
                );
                void perform('review', {
                  requestId: request.id,
                  status: data.get('status'),
                  response: data.get('response'),
                });
              }}
            >
              <label className={label}>
                Review note
                <textarea className={input} name="response" maxLength={1000} />
              </label>
              <div className="flex flex-wrap gap-2">
                <button className={primary} disabled={busy} name="status" value="approved">
                  Approve
                </button>
                <button className={btn} disabled={busy} name="status" value="changes">
                  Request changes
                </button>
                <button className={btn} disabled={busy} name="status" value="rejected">
                  Reject
                </button>
              </div>
            </form>
          )}
          {request.status === 'changes' && request.userId === me && (
            <form
              className="space-y-2"
              onSubmit={(event) => {
                event.preventDefault();
                void perform('revise-request', {
                  ...Object.fromEntries(new FormData(event.currentTarget)),
                  requestId: request.id,
                  kind: request.kind,
                  subjectId: request.subjectId,
                });
              }}
            >
              <label className={label}>
                Title
                <input
                  className={input}
                  name="title"
                  maxLength={120}
                  defaultValue={request.title}
                  required
                />
              </label>
              <label className={label}>
                Description
                <textarea
                  className={input}
                  name="description"
                  maxLength={2000}
                  defaultValue={request.description}
                  required={request.kind === 'class'}
                />
              </label>
              {request.kind === 'class' && (
                <>
                  <label className={label}>
                    Objectives
                    <textarea
                      className={input}
                      name="objectives"
                      maxLength={2000}
                      defaultValue={request.objectives}
                      required
                    />
                  </label>
                  <label className={label}>
                    Project context
                    <textarea
                      className={input}
                      name="context"
                      maxLength={2000}
                      defaultValue={request.context}
                    />
                  </label>
                </>
              )}
              {request.kind === 'resource' && (
                <label className={label}>
                  Link
                  <input
                    className={input}
                    name="context"
                    maxLength={1000}
                    defaultValue={request.context}
                  />
                </label>
              )}
              <button className={primary} disabled={busy}>
                Resubmit request
              </button>
            </form>
          )}
          {canReview(request) && request.kind === 'class' && request.status === 'approved' && (
            <form
              className="space-y-2"
              onSubmit={(event) => {
                event.preventDefault();
                void perform('review', {
                  requestId: request.id,
                  status: 'linked',
                  classId: new FormData(event.currentTarget).get('classId'),
                });
              }}
            >
              <Link className="text-sm text-primary underline" href="/ai-lms">
                Create or open the class in AI LMS
              </Link>
              <label className={label}>
                Class ID or URL slug
                <input className={input} name="classId" required maxLength={200} />
              </label>
              <button className={primary} disabled={busy}>
                Link class
              </button>
            </form>
          )}
        </article>
      ))}
    </div>
  );
}

export function ClassReview() {
  const [requests, setRequests] = useState<LearningRequest[]>();
  const [error, setError] = useState('');
  async function refresh() {
    try {
      setRequests(
        (await apiJson<{ requests: LearningRequest[] }>(endpoint + '?review=classes')).requests
      );
    } catch (reason) {
      setError(reason.message);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  return (
    <section className={card + ' space-y-3'}>
      <h2 className="font-semibold">AI LMS class requests</h2>
      {error ? (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      ) : requests ? (
        <RequestRows
          requests={requests}
          canReview={() => true}
          save={async (action, fields) => {
            const result = await groupAction(action, fields);
            await refresh();
            return result;
          }}
        />
      ) : (
        <p role="status">Loading requests…</p>
      )}
    </section>
  );
}
