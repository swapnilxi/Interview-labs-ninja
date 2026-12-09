'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Icon from '@/components/ui/AppIcon';
import Modal from '@/components/ui/Modal';
import type { ProfileSummary } from '@/lib/services/dsaWeekPlanService';
import { confirmDialog } from '@/lib/ui/confirm';
import { toast } from '@/lib/ui/toast';
import type { WeekPlanApi } from './useWeekPlan';
import { MAX_PROFILES } from './weekPlan';
import PlanNameDialog, { type PlanNameDialogProps } from './plan/PlanNameDialog';

type DialogState =
  { mode: 'create'; source: string; name: string } | { mode: 'rename'; id: number; name: string };

const LIMIT_MESSAGE = `You can keep up to ${MAX_PROFILES} plans. Delete one to make room.`;
const count = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;
const errorText = (e: unknown, fallback: string) =>
  e instanceof Error && e.message ? e.message : fallback;
const touchButton = 'todo-btn min-h-[44px] px-3';

export default function PlanProfileMenu({
  weekPlan,

  suspended = false,
  className = '',
  showNewButton = false,
}: {
  weekPlan: WeekPlanApi;
  compact?: boolean;
  suspended?: boolean;
  className?: string;
  showNewButton?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState('');
  const titleId = useId();
  const wpRef = useRef(weekPlan);
  wpRef.current = weekPlan;
  const { activeProfile, profiles, profilesLoaded, profilesError, switching, loaded } = weekPlan;
  const planName = activeProfile?.name ?? 'Suggested plan';
  const locked = pending || switching;
  const atLimit = profilesLoaded && profiles.length >= MAX_PROFILES;

  // The disappearing sticky toolbar should not close a dialog on resize/scroll; it only hides its launcher.
  useEffect(() => {
    if (open) void wpRef.current.refreshProfiles();
  }, [open]);

  function create(source = 'blank', name = '') {
    if (locked || !loaded) return;
    if (atLimit) {
      setProblem(LIMIT_MESSAGE);
      setOpen(true);
      return;
    }
    setProblem('');
    setDialog({ mode: 'create', source, name });
  }

  const nameTaken = (name: string, exceptId?: number) =>
    wpRef.current.profiles.some(
      (p) => p.id !== exceptId && p.name.trim().toLowerCase() === name.trim().toLowerCase()
    )
      ? `You already have a plan named “${name.trim()}”.`
      : null;

  async function openPlan(id: number | null) {
    setPending(true);
    setProblem('');
    try {
      const wp = wpRef.current;
      const ok = id === null ? await wp.useSuggested() : await wp.switchProfile(id);
      if (ok) setOpen(false);
      else
        setProblem(
          'Could not open that plan. Your current plan is unchanged. Refresh the list or try again.'
        );
    } finally {
      setPending(false);
    }
  }

  async function remove(profile: ProfileSummary) {
    setPending(true);
    setProblem('');
    try {
      const accepted = await confirmDialog({
        title: `Delete “${profile.name}”?`,
        message:
          'This permanently removes this plan and its week layout. Your solved questions and other plans stay unchanged.',
        note: profile.id === activeProfile?.id ? 'You’ll return to the suggested plan.' : undefined,
        confirmLabel: 'Delete plan',
        tone: 'danger',
      });
      if (!accepted) return;
      await wpRef.current.deleteProfile(profile.id);
      toast.success(`Deleted ${profile.name}`);
    } catch (e) {
      setProblem(errorText(e, 'Could not delete the plan. Try again.'));
    } finally {
      setPending(false);
    }
  }

  let form: Omit<PlanNameDialogProps, 'isOpen' | 'onClose'> | undefined;
  if (dialog?.mode === 'create') {
    const sourceOptions = [
      { value: 'blank', label: 'Blank plan' },
      { value: 'suggested', label: 'Suggested plan' },
      ...profiles.map((profile) => ({
        value: String(profile.id),
        label: profile.id === activeProfile?.id ? `${profile.name} (current)` : profile.name,
      })),
    ];
    // Keep an explicit selected source if it vanished while the modal was open; do not silently copy another plan.
    if (!sourceOptions.some(({ value }) => value === dialog.source)) {
      sourceOptions.push({ value: dialog.source, label: 'Previously selected plan (unavailable)' });
    }
    form = {
      title: 'New plan',
      description: profilesError
        ? 'The saved plan list couldn’t load. Start blank, or refresh the list in Manage plans first.'
        : undefined,
      initialName: dialog.name,
      submitLabel: 'Create plan',
      busyLabel: 'Creating…',
      initialSource: dialog.source,
      sourceOptions,
      validate: (name) => (atLimit ? LIMIT_MESSAGE : nameTaken(name)),
      onSubmit: async (name, _switchTo, source) => {
        const base = source === 'blank' || source === 'suggested' ? source : Number(source);
        if (typeof base === 'number' && !wpRef.current.profiles.some((p) => p.id === base)) {
          throw new Error('The starting plan is no longer available. Choose a different one.');
        }
        const saved = await wpRef.current.saveAsProfile(name, { source: base, activate: true });
        toast.success(`Created ${saved.name}`);
        setOpen(false);
      },
    };
  } else if (dialog?.mode === 'rename') {
    const { id, name: oldName } = dialog;
    form = {
      title: 'Rename plan',
      initialName: oldName,
      submitLabel: 'Save name',
      busyLabel: 'Saving…',
      validate: (name) => nameTaken(name, id),
      onSubmit: async (name) => {
        if (name === oldName) return;
        try {
          await wpRef.current.renameProfile(id, name);
          toast.success(`Renamed to ${name}`);
        } catch (e) {
          void wpRef.current.refreshProfiles();
          throw e;
        }
      },
    };
  }

  return (
    <>
      {showNewButton && (
        <button
          type="button"
          disabled={locked || !loaded || !!weekPlan.loadError}
          onClick={() => create()}
          className={`${touchButton} todo-btn-primary whitespace-nowrap`}
        >
          <Icon name="PlusIcon" size={16} />
          New plan
        </button>
      )}
      <button
        type="button"
        disabled={suspended}
        onClick={() => {
          setProblem('');
          setOpen(true);
        }}
        aria-haspopup="dialog"
        title={`Current plan: ${planName}`}
        className={`${touchButton} todo-btn-secondary whitespace-nowrap ${className}`}
      >
        <Icon name="BookmarkIcon" size={16} />
        <span>Manage plans</span>
      </button>

      <Modal
        isOpen={open && !dialog}
        onClose={() => {
          if (!locked) setOpen(false);
        }}
        labelledBy={titleId}
        closeOnEscape={!locked}
        closeOnBackdrop={!locked}
        className="dsa-type flex max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-xl border bg-card shadow-lg"
      >
        <div className="flex items-start justify-between gap-2 border-b px-4 py-3 sm:px-5">
          <div>
            <h2 id={titleId} className="text-lg font-semibold text-foreground">
              Manage plans
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Open a plan or manage it without switching.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            disabled={locked}
            aria-label="Close"
            className={`${touchButton} todo-btn-ghost`}
          >
            <Icon name="XMarkIcon" size={18} />
          </button>
        </div>

        <div
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 sm:px-5"
          aria-busy={locked}
        >
          {(problem || profilesError) && (
            <div className="my-3 rounded-lg border px-3 py-2">
              <p role="alert" className="text-sm text-error">
                {problem || 'Could not refresh your saved plans.'}
              </p>
              <button
                type="button"
                disabled={locked}
                onClick={() => {
                  setProblem('');
                  void weekPlan.refreshProfiles();
                }}
                className={`${touchButton} todo-btn-quiet`}
              >
                Refresh plans
              </button>
            </div>
          )}
          {!profilesLoaded && !profilesError && (
            <p role="status" className="py-4 text-sm text-muted-foreground">
              Loading your plans…
            </p>
          )}
          {profilesLoaded && profiles.length === 0 && !profilesError && (
            <p className="py-4 text-sm text-muted-foreground">
              No saved plans yet. Start blank or use the suggested plan as a starting point.
            </p>
          )}
          <ul className="divide-y">
            {profiles.map((profile) => {
              const current = activeProfile?.id === profile.id;
              return (
                <li key={profile.id} className="py-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="break-words text-sm font-semibold text-foreground">
                        {profile.name}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {count(profile.weeks, 'week')} · {count(profile.planned, 'question')}
                      </p>
                    </div>
                    {current ? (
                      <span className="shrink-0 rounded-full lab-tint px-2.5 py-1 text-xs font-semibold lab-ink">
                        Current
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={locked}
                        onClick={() => void openPlan(profile.id)}
                        aria-label={`Open ${profile.name}`}
                        className={`${touchButton} todo-btn-secondary shrink-0`}
                      >
                        Open
                      </button>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      disabled={locked}
                      onClick={() =>
                        setDialog({ mode: 'rename', id: profile.id, name: profile.name })
                      }
                      aria-label={`Rename ${profile.name}`}
                      className={`${touchButton} todo-btn-quiet`}
                    >
                      Rename
                    </button>
                    <button
                      type="button"
                      disabled={locked || atLimit}
                      onClick={() =>
                        create(String(profile.id), weekPlan.nextProfileName(`${profile.name} copy`))
                      }
                      aria-label={`Use ${profile.name} as starting point`}
                      className={`${touchButton} todo-btn-quiet`}
                    >
                      Use as starting point
                    </button>
                    <button
                      type="button"
                      disabled={locked}
                      onClick={() => void remove(profile)}
                      aria-label={`Delete ${profile.name}`}
                      className={`${touchButton} todo-btn-quiet text-error`}
                    >
                      Delete
                    </button>
                  </div>
                </li>
              );
            })}
            <li className="flex items-center justify-between gap-2 py-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">Suggested plan</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  A ready-made weekly layout from DSA Lab.
                </p>
              </div>
              {activeProfile ? (
                <button
                  type="button"
                  disabled={locked}
                  onClick={() => void openPlan(null)}
                  aria-label="Open Suggested plan"
                  className={`${touchButton} todo-btn-secondary shrink-0`}
                >
                  Open
                </button>
              ) : (
                <span className="shrink-0 rounded-full lab-tint px-2.5 py-1 text-xs font-semibold lab-ink">
                  {loaded && !weekPlan.loadError ? 'Current' : 'Preview'}
                </span>
              )}
            </li>
          </ul>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 sm:px-5">
          <span className="text-xs text-muted-foreground">
            {atLimit
              ? LIMIT_MESSAGE
              : profilesLoaded
                ? `${profiles.length} of ${MAX_PROFILES} saved`
                : ''}
          </span>
          <button
            type="button"
            disabled={locked || atLimit || !loaded}
            onClick={() => create()}
            className={`${touchButton} todo-btn-primary ml-auto`}
          >
            <Icon name="PlusIcon" size={16} />
            New plan
          </button>
        </div>
      </Modal>

      {form && <PlanNameDialog isOpen onClose={() => setDialog(null)} {...form} />}
    </>
  );
}
