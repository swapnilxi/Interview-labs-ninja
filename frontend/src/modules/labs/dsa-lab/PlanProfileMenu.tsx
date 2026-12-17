'use client';

import { forwardRef, useEffect, useId, useImperativeHandle, useRef, useState } from 'react';
import Icon from '@/components/ui/AppIcon';
import Modal from '@/components/ui/Modal';
import Popover from '@/components/ui/Popover';
import type { ProfileSummary } from '@/lib/services/dsaWeekPlanService';
import { confirmDialog } from '@/lib/ui/confirm';
import { toast } from '@/lib/ui/toast';
import type { WeekPlanApi } from './useWeekPlan';
import { MAX_PROFILES } from './weekPlan';
import { menuItemClass, menuPopoverClass, menuSeparatorClass } from './ui';
import PlanNameDialog, { type PlanNameDialogProps } from './plan/PlanNameDialog';

type DialogState =
  { mode: 'create'; source: string; name: string } | { mode: 'rename'; id: number; name: string };

const LIMIT_MESSAGE = `You can keep up to ${MAX_PROFILES} plans. Delete one to make room.`;
const count = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;
const errorText = (e: unknown, fallback: string) =>
  e instanceof Error && e.message ? e.message : fallback;
const touchButton = 'todo-btn min-h-[44px] px-3';

/** Opens the menu's dialogs from a control the page draws itself (My Plan's title and its More menu). */
export interface PlanProfileMenuHandle {
  openPlans: () => void;
  newPlan: () => void;
}

const PlanProfileMenu = forwardRef<
  PlanProfileMenuHandle,
  {
    weekPlan: WeekPlanApi;
    compact?: boolean;
    suspended?: boolean;
    className?: string;
    showNewButton?: boolean;
    /** Draw no buttons: the page opens the dialogs through the ref. */
    hideTrigger?: boolean;
  }
>(function PlanProfileMenu(
  { weekPlan, suspended = false, className = '', showNewButton = false, hideTrigger = false },
  ref
) {
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState('');
  const [rowMenu, setRowMenu] = useState<number | null>(null);
  const rowMenuAnchor = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const wpRef = useRef(weekPlan);
  wpRef.current = weekPlan;
  const { activeProfile, profiles, profilesLoaded, profilesError, switching, loaded } = weekPlan;
  const planName = activeProfile?.name ?? 'Suggested plan';
  const locked = pending || switching;
  const atLimit = profilesLoaded && profiles.length >= MAX_PROFILES;
  const rowMenuProfile = rowMenu === null ? undefined : profiles.find((p) => p.id === rowMenu);

  // The disappearing sticky toolbar should not close a dialog on resize/scroll; it only hides its launcher.
  useEffect(() => {
    if (open) void wpRef.current.refreshProfiles();
  }, [open]);

  useImperativeHandle(ref, () => ({
    openPlans: () => {
      setProblem('');
      setOpen(true);
    },
    newPlan: () => create(),
  }));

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
        ? 'The saved plan list couldn’t load. Start blank, or refresh the list in Your plans first.'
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
      {showNewButton && !hideTrigger && (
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
      {!hideTrigger && (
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
          <span>Your plans</span>
        </button>
      )}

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
              Your plans
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Tap a plan to open it. Your progress is shared by all of them.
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
          <ul className="-mx-2 py-2">
            {profiles.map((profile) => {
              const current = activeProfile?.id === profile.id;
              return (
                <li key={profile.id} className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={locked || current}
                    onClick={() => void openPlan(profile.id)}
                    aria-current={current ? 'true' : undefined}
                    aria-label={current ? `${profile.name} (current plan)` : `Open ${profile.name}`}
                    className="todo-focus flex min-h-[56px] min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors enabled:hover:mix-bg-foreground/[0.04] disabled:cursor-default"
                  >
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center lab-ink">
                      {current && <Icon name="CheckIcon" size={18} />}
                    </span>
                    <span className="min-w-0">
                      <span className="block break-words text-[0.9375rem] font-medium text-foreground">
                        {profile.name}
                      </span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        {count(profile.weeks, 'week')} · {count(profile.planned, 'question')}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={locked}
                    aria-haspopup="menu"
                    aria-label={`More actions for ${profile.name}`}
                    onClick={(e) => {
                      rowMenuAnchor.current = e.currentTarget;
                      setRowMenu((m) => (m === profile.id ? null : profile.id));
                    }}
                    className="todo-btn todo-btn-quiet h-11 w-11 shrink-0 rounded-full px-0"
                  >
                    <Icon name="EllipsisHorizontalIcon" size={18} />
                  </button>
                </li>
              );
            })}
            <li className="flex items-center gap-1">
              <button
                type="button"
                disabled={locked || !activeProfile}
                onClick={() => void openPlan(null)}
                aria-current={!activeProfile ? 'true' : undefined}
                aria-label={activeProfile ? 'Open Suggested plan' : 'Suggested plan (current plan)'}
                className="todo-focus flex min-h-[56px] min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors enabled:hover:mix-bg-foreground/[0.04] disabled:cursor-default"
              >
                <span className="flex h-5 w-5 shrink-0 items-center justify-center lab-ink">
                  {!activeProfile && <Icon name="CheckIcon" size={18} />}
                </span>
                <span className="min-w-0">
                  <span className="block text-[0.9375rem] font-medium text-foreground">
                    Suggested plan
                    {!activeProfile && (!loaded || weekPlan.loadError) && (
                      <span className="ml-2 text-xs font-normal text-muted-foreground">
                        Preview
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    A ready-made weekly layout from DSA Lab
                  </span>
                </span>
              </button>
              <span className="h-11 w-11 shrink-0" aria-hidden="true" />
            </li>
          </ul>
          <Popover
            open={rowMenuProfile !== undefined}
            anchorRef={rowMenuAnchor}
            onClose={() => setRowMenu(null)}
            role="menu"
            label="Plan actions"
            className={`${menuPopoverClass} min-w-[12rem]`}
          >
            {rowMenuProfile && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setRowMenu(null);
                    setDialog({ mode: 'rename', id: rowMenuProfile.id, name: rowMenuProfile.name });
                  }}
                  className={`${menuItemClass} items-center text-foreground`}
                >
                  <Icon name="PencilIcon" size={16} className="text-muted-foreground" />
                  Rename
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={atLimit}
                  onClick={() => {
                    setRowMenu(null);
                    create(
                      String(rowMenuProfile.id),
                      weekPlan.nextProfileName(`${rowMenuProfile.name} copy`)
                    );
                  }}
                  className={`${menuItemClass} items-center text-foreground`}
                >
                  <Icon name="DocumentDuplicateIcon" size={16} className="text-muted-foreground" />
                  Duplicate
                </button>
                <div role="separator" className={menuSeparatorClass} />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setRowMenu(null);
                    void remove(rowMenuProfile);
                  }}
                  className={`${menuItemClass} items-center text-error`}
                >
                  <Icon name="TrashIcon" size={16} />
                  Delete
                </button>
              </>
            )}
          </Popover>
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
});

export default PlanProfileMenu;
