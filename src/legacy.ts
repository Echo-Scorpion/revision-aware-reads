import type { ReadPlan } from './intent.js';
import type { SnapshotResult } from './snapshot.js';

/** The original string-only contract. */
export type Selection = Readonly<{
  view: string;
  scope: string;
  entity: string;
  revision: string;
}>;

export type ReadOptions = Selection & {
  load: (key: Selection, signal: AbortSignal) => Promise<string>;
};

export type ReadResult = {
  phase: 'loading' | 'idle' | 'ready' | 'error';
  value: string | null;
  refresh: () => void;
  cancel: () => void;
};

export function legacyPlan({ view, scope, entity, revision, load }: ReadOptions): ReadPlan<string> {
  const key = { view, scope, entity, revision };
  return {
    signature: JSON.stringify([view, scope, entity, revision]),
    availability: 'active',
    load: (signal) => load(key, signal),
  };
}

export function legacyResult({phase, value, error, refresh, cancel}: SnapshotResult<string>): ReadResult {
  return {
    phase: phase === 'revoked' || phase === 'paused' ? 'idle' : phase,
    value: phase === 'error' ? error : value,
    refresh, cancel,
  };
}
