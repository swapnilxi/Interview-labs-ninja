export const MY_PLAN_VIEW = 'myplan';

const LEGACY_MY_PLAN_VIEW = 'week';

export const DSA_MY_PLAN_HREF = `/dsa-lab?view=${MY_PLAN_VIEW}`;

export function isMyPlanView(view: string | null): boolean {
  return view === MY_PLAN_VIEW || view === LEGACY_MY_PLAN_VIEW;
}

/** Canonicalize old bookmarks without removing a valid organizer or touching topic and other query params. */
export function myPlanUrlCorrection(
  view: string | null,
  organize: string | null
): { view?: typeof MY_PLAN_VIEW; organize?: null } | null {
  const legacy = view === LEGACY_MY_PLAN_VIEW;
  const invalidOrganizer = organize !== null && (organize !== '1' || !isMyPlanView(view));
  if (!legacy && !invalidOrganizer) return null;
  return {
    ...(legacy ? { view: MY_PLAN_VIEW } : {}),
    ...(invalidOrganizer ? { organize: null } : {}),
  };
}
