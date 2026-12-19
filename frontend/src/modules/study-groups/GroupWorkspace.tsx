'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import Icon from '@/components/ui/AppIcon';
import { apiJson } from '@/lib/http/apiClient';
import { invalidateLabProgress } from '@/modules/labs/common/useLabProgress';
import type { MemberMetrics, Workspace } from 'fe-apis/studyGroups/types';
import Dashboard from './Dashboard';
import styles from './workspace.module.css';
import { PreferencesForm, ReminderForm, RequestRows, SubjectForm } from './Forms';
import SubjectWorkspace, { SubjectTargets } from './SubjectWorkspace';
import { btn, card, groupAction, groupQuery, input, label, primary, Sheet, type Save } from './ui';

type Panel = 'subject' | 'manage' | 'reminder' | 'preferences';

export default function GroupWorkspace({
  groupId,
  role,
  legacy,
  updateMembership,
}: {
  groupId: string;
  role?: string;
  updateMembership: (
    action: 'leave' | 'remove',
    fields?: Record<string, unknown>
  ) => Promise<boolean>;
  legacy: (remind?: (id: number) => void, canRemind?: (id: number) => boolean) => ReactNode;
}) {
  const router = useRouter(),
    pathname = usePathname(),
    params = useSearchParams();
  const subjectId = params.get('subject') ?? '';
  const itemId = params.get('item') ?? '';
  const [view, setView] = useState<Workspace>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [panel, setPanel] = useState<Panel>();
  const [recipient, setRecipient] = useState<MemberMetrics>();
  const [manageError, setManageError] = useState('');
  const [organizing, setOrganizing] = useState(false);
  const ticket = useRef(0);
  const subjectStrip = useRef<HTMLDivElement>(null);
  const currentSubject = useRef<HTMLButtonElement>(null);

  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      const version = ++ticket.current;
      try {
        const data = await apiJson<Workspace>(
          groupQuery(groupId, { subject: subjectId, item: itemId }),
          { cache: 'no-store', signal }
        );
        if (!signal?.aborted && version === ticket.current) {
          setView(data);
          setError('');
        }
      } catch (reason) {
        if (!signal?.aborted && version === ticket.current) setError(reason.message);
      }
    },
    [groupId, subjectId, itemId]
  );

  useEffect(() => {
    const request = new AbortController();
    void refresh(request.signal);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && !panel) void refresh(request.signal);
    }, 30_000);
    return () => {
      request.abort();
      window.clearInterval(timer);
    };
  }, [refresh, panel]);

  const ready = Boolean(view);
  useEffect(() => {
    if (!ready || !itemId || !subjectId.startsWith('dsa-')) return;
    document.getElementById('group-item-' + itemId)?.scrollIntoView({ block: 'center' });
  }, [ready, subjectId, itemId]);

  function select(subject?: string, item?: string) {
    const query = new URLSearchParams({ group: groupId });
    if (subject) query.set('subject', subject);
    if (item) query.set('item', item);
    router.push(pathname + '?' + query, { scroll: false });
  }

  const save: Save = async (action, fields) => {
    setNotice('');
    const result = await groupAction(action, { groupId, ...fields });
    if (action === 'complete') {
      const changed = view?.subjects.find((row) => row.id === fields.subjectId);
      if (changed?.source === 'lab')
        invalidateLabProgress(changed.sourceId as Parameters<typeof invalidateLabProgress>[0]);
    }
    await refresh();
    setNotice(
      action === 'nudge'
        ? `Reminder sent to ${result.sent} ${result.sent === 1 ? 'member' : 'members'}.`
        : action === 'request'
          ? 'Request submitted.'
          : 'Saved.'
    );
    return result;
  };

  const subjects = (view?.subjects ?? []).filter((subject) => !subject.archived);
  const subject =
    subjects.find((tab) => tab.id === subjectId) ??
    (!subjectId ? (subjects.find((tab) => tab.source === 'legacy') ?? subjects[0]) : undefined);
  const selectedId = subject?.id;

  useEffect(() => {
    const strip = subjectStrip.current;
    const button = currentSubject.current;
    if (!strip || !button) return;
    const viewport = strip.getBoundingClientRect();
    const current = button.getBoundingClientRect();
    if (current.left < viewport.left) strip.scrollBy({ left: current.left - viewport.left });
    else if (current.right > viewport.right)
      strip.scrollBy({ left: current.right - viewport.right });
  }, [selectedId]);

  if (!view && error)
    return (
      <>
        {error !== 'Not Found' && (
          <div
            role="alert"
            className={card + ' flex flex-wrap items-center justify-between gap-2 text-sm'}
          >
            <p>{error}</p>
            <button className={btn} onClick={() => void refresh()}>
              Retry loading subjects
            </button>
          </div>
        )}
        {legacy()}
      </>
    );
  if (!view)
    return (
      <div
        role="status"
        aria-label="Loading subjects"
        className={card + ' space-y-3 motion-safe:animate-pulse'}
      >
        <div className="h-[1.5rem] w-40 rounded bg-muted" />
        <div className="h-10 rounded-xl bg-muted" />
      </div>
    );

  const dashboard = !subject;
  const openReminder = (member?: MemberMetrics) => {
    setRecipient(member);
    setPanel('reminder');
  };
  const close = () => setPanel(undefined);
  const legacyReminder = (id: number) => {
    const member = view.members.find((row) => row.id === id && row.canNudge);
    if (member) openReminder(member);
  };
  async function organize(fields: Record<string, unknown>) {
    setOrganizing(true);
    setManageError('');
    try {
      await save('organize', fields);
    } catch (reason) {
      setManageError(reason.message);
    } finally {
      setOrganizing(false);
    }
  }

  return (
    <>
      <div className="space-y-3">
        <div className="space-y-2">
          <nav aria-label="Group subjects" className={styles.navigation}>
            <div ref={subjectStrip} className={styles.subjects}>
              {subjects.map((tab) => (
                <button
                  key={tab.id}
                  ref={tab.id === selectedId ? currentSubject : undefined}
                  type="button"
                  title={tab.title}
                  onClick={() => select(tab.id)}
                  aria-current={tab.id === selectedId ? 'page' : undefined}
                  className={styles.destination}
                >
                  <span className="truncate">{tab.title}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              aria-current={dashboard ? 'page' : undefined}
              aria-label="Group Dashboard"
              title="Group dashboard"
              onClick={() => select('dashboard')}
              className={styles.destination + ' ' + styles.overview}
            >
              <Icon name="ChartBarIcon" size={18} />
              <span>Dashboard</span>
            </button>
          </nav>
          <div className="flex flex-wrap gap-2">
            <button className={primary} onClick={() => setPanel('subject')}>
              <Icon name="PlusIcon" size={16} />
              {view.canManage ? 'Add Subject' : 'Request learning'}
            </button>
            {view.canManage && (
              <button
                className={btn}
                aria-label="Manage subjects"
                onClick={() => {
                  setManageError('');
                  setPanel('manage');
                }}
              >
                <span className="sm:hidden">Manage</span>
                <span className="hidden sm:inline">Manage subjects</span>
              </button>
            )}
            {view.isMember && (
              <button
                title="Reminder preferences"
                aria-label="Reminder preferences"
                className={btn}
                onClick={() => setPanel('preferences')}
              >
                <Icon name="Cog6ToothIcon" size={18} />
              </button>
            )}
          </div>
        </div>
        {notice && (
          <p role="status" className="text-sm text-muted-foreground">
            {notice}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-error">
            {error}
          </p>
        )}
        {subjectId && subjectId !== 'dashboard' && !subject && (
          <p className="text-sm text-muted-foreground">This subject is archived or unavailable.</p>
        )}
      </div>
      {dashboard ? (
        <Dashboard
          view={view}
          onNudge={openReminder}
          onLeave={() => updateMembership('leave')}
          onRemove={async (userId) => {
            const removed = await updateMembership('remove', { userId });
            if (removed) await refresh();
            return removed;
          }}
        />
      ) : subject.source === 'legacy' ? (
        <>
          <SubjectTargets key={subject.id} view={view} subject={subject} save={save} />
          {view.isMember &&
            legacy(legacyReminder, (id) =>
              view.members.some((row) => row.id === id && row.canNudge)
            )}
        </>
      ) : (
        <SubjectWorkspace
          key={subject.id}
          view={view}
          subject={subject}
          itemId={itemId}
          selectItem={(item) => select(subject.id, item)}
          save={save}
          onNudge={openReminder}
        />
      )}
      {(view.requests.length > 0 || view.canManage) && (
        <details className={card} open={params.get('requests') === '1' || undefined}>
          <summary className="cursor-pointer font-medium">
            Learning requests ({view.requests.length})
          </summary>
          <div className="mt-3">
            <RequestRows
              requests={view.requests}
              save={save}
              me={view.me}
              canReview={(request) =>
                request.kind === 'class'
                  ? ['instructor', 'admin', 'superadmin'].includes(role ?? '')
                  : view.canManage
              }
            />
          </div>
        </details>
      )}
      {panel === 'subject' && (
        <Sheet title={view.canManage ? 'Add subject' : 'Request learning'} close={close}>
          <SubjectForm
            groupId={groupId}
            manage={view.canManage}
            save={save}
            select={select}
            close={close}
          />
        </Sheet>
      )}
      {panel === 'reminder' && (
        <Sheet title={recipient ? `Remind ${recipient.name}` : 'Group reminder'} close={close}>
          <ReminderForm
            view={view}
            member={recipient}
            subject={subject}
            save={save}
            close={close}
          />
        </Sheet>
      )}
      {panel === 'preferences' && (
        <Sheet title="Reminder preferences" close={close}>
          <PreferencesForm preferences={view.preferences} save={save} close={close} />
        </Sheet>
      )}
      {panel === 'manage' && (
        <Sheet title="Manage subjects" close={close}>
          <div className="space-y-3">
            {manageError && (
              <p role="alert" className="text-sm text-error">
                {manageError}
              </p>
            )}
            {!view.subjects.length && (
              <p className="text-sm text-muted-foreground">Add a subject to organize it here.</p>
            )}
            {view.subjects.map((tab) => (
              <div key={tab.id} className="space-y-2 rounded-xl border p-3">
                <form
                  className="flex items-end gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void organize({
                      subjectId: tab.id,
                      title: new FormData(event.currentTarget).get('title'),
                    });
                  }}
                >
                  <label className={label + ' flex-1'}>
                    Tab name
                    <input
                      name="title"
                      className={input}
                      defaultValue={tab.title}
                      required
                      maxLength={120}
                    />
                  </label>
                  <button className={btn} disabled={organizing}>
                    Rename
                  </button>
                </form>
                <div className="flex flex-wrap gap-2">
                  {!tab.archived && (
                    <>
                      <button
                        className={btn}
                        disabled={organizing}
                        onClick={() => void organize({ subjectId: tab.id, direction: -1 })}
                      >
                        Move earlier
                      </button>
                      <button
                        className={btn}
                        disabled={organizing}
                        onClick={() => void organize({ subjectId: tab.id, direction: 1 })}
                      >
                        Move later
                      </button>
                    </>
                  )}
                  <button
                    className={btn}
                    disabled={organizing}
                    onClick={() => void organize({ subjectId: tab.id, archived: !tab.archived })}
                  >
                    {tab.archived ? 'Restore' : 'Archive'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </Sheet>
      )}
    </>
  );
}
