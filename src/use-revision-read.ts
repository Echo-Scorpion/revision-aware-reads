import { useOwnedRead } from './intent.js';
import { legacyPlan, legacyResult, type ReadOptions, type ReadResult } from './legacy.js';
import { snapshotPlan, type SnapshotOptions, type SnapshotRead } from './snapshot.js';

export type { Selection, ReadOptions, ReadResult } from './legacy.js';
export { readTextField, snapshotIdentity, verifySnapshot } from './snapshot.js';
export type { SnapshotKey, SnapshotEnvelope, SnapshotOptions, SnapshotResult, SnapshotRead } from './snapshot.js';
export { useSearchPreview, type SearchPreview } from './preview.js';
export { connectReadInvalidation } from './invalidation.js';

export function useRevisionRead(options: ReadOptions): ReadResult {
  return legacyResult(useOwnedRead(legacyPlan(options)));
}

export function useSnapshotRead<T>(options: SnapshotOptions<T>): SnapshotRead<T> {
  const plan = snapshotPlan(options);
  return { ...useOwnedRead(plan), key: plan.key };
}
