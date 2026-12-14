export type TopicProbe<T> =
  | { kind: 'saved'; value: T }
  | { kind: 'failed'; message: string }
  | { kind: 'generating' }
  | { kind: 'missing' }
  | { kind: 'unavailable' };

export type TopicRecovery<T> =
  | Extract<TopicProbe<T>, { kind: 'saved' | 'failed' | 'missing' }>
  | { kind: 'unconfirmed' }
  | { kind: 'cancelled' };

/** Status checks only. Refreshing or reopening the composer never sends a second generation request. */
export async function recoverTopicOperation<T>(
  probe: () => Promise<TopicProbe<T>>,
  {
    isActive,
    wait,
    maxChecks = 100,
  }: { isActive: () => boolean; wait: () => Promise<void>; maxChecks?: number }
): Promise<TopicRecovery<T>> {
  let seenGenerating = false;
  let consecutiveUnavailable = 0;
  let consecutiveMissing = 0;
  for (let check = 0; check < maxChecks; check += 1) {
    if (!isActive()) return { kind: 'cancelled' };
    const result = await probe();
    if (!isActive()) return { kind: 'cancelled' };
    if (result.kind === 'saved' || result.kind === 'failed') return result;
    if (result.kind === 'generating') seenGenerating = true;
    consecutiveMissing = result.kind === 'missing' ? consecutiveMissing + 1 : 0;
    consecutiveUnavailable = result.kind === 'unavailable' ? consecutiveUnavailable + 1 : 0;
    // A fresh worker can briefly miss a claim another worker just wrote. Once
    // acknowledged, a later miss is not grounds to call the draft unsubmitted.
    if (!seenGenerating && consecutiveMissing >= 2) return { kind: 'missing' };
    if (consecutiveMissing >= 3 || consecutiveUnavailable >= 3) return { kind: 'unconfirmed' };
    if (check + 1 < maxChecks) await wait();
  }
  return { kind: 'unconfirmed' };
}

export function canClearSavedDraft(
  currentOperationId: string | undefined,
  savedOperationId: string
): boolean {
  return currentOperationId === savedOperationId;
}
