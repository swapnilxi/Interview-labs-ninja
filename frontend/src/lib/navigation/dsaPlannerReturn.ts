export const DSA_PLANNER_STEP_PARAM = 'plannerStep';
export const DSA_PLANNER_RETURN_PARAM = 'returnToPlanner';

const steps = ['timeline', 'you', 'patterns', 'style', 'review'] as const;
export type DsaPlannerStep = (typeof steps)[number];

export function dsaPlannerStep(value: string | null): DsaPlannerStep | null {
  return steps.find((step) => step === value) ?? null;
}

/** The destination is always the first-party DSA planner, not an arbitrary return URL. */
export function safeDsaPlannerReturn(value: string | null): string | null {
  if (!value?.startsWith('/dsa-lab?')) return null;
  const url = new URL(value, 'https://example.invalid');
  const view = url.searchParams.get('view');
  const step = dsaPlannerStep(url.searchParams.get(DSA_PLANNER_STEP_PARAM));
  if (!step || (view !== 'week' && view !== 'myplan')) return null;
  const params = new URLSearchParams({ view, [DSA_PLANNER_STEP_PARAM]: step });
  if (url.searchParams.get('organize') === '1') params.set('organize', '1');
  return `/dsa-lab?${params}`;
}
