import { useLayoutEffect, useRef, useState } from 'react';
import { snapshotIdentity, type SnapshotKey, type SnapshotRead } from './snapshot.js';

type Remembered<T> = { key: SnapshotKey; observedAt: number; value: T };
export type SearchPreview<T> = Readonly<{
  label: 'Preview · Previous search';
  observedAt: number;
  expiresAt: number;
  value: T;
}>;

function enabled(ms: number | undefined): ms is number {
  return typeof ms === 'number' && Number.isFinite(ms) && ms > 0 && ms <= 2147483647;
}

/** Internal policy. A timestamp from a later clock cannot establish freshness. */
export function searchPreview<T>(
  key: SnapshotKey, cached: Remembered<T>, maxAgeMs: number | undefined, now: number,
): SearchPreview<T> | null {
  if (key.view !== 'search' || !enabled(maxAgeMs)
    || snapshotIdentity(key) !== snapshotIdentity(cached.key)) return null;
  const {observedAt, value} = cached;
  const expiresAt = observedAt + maxAgeMs;
  return now >= observedAt && now < expiresAt
    ? {label:'Preview · Previous search', value, observedAt, expiresAt}
    : null;
}

/** Use next to a single reader for the lifetime of a viewer. Age starts at the
 * committed success. Changing the setting or refreshing never resets that clock. */
export function useSearchPreview<T>(
  read: SnapshotRead<T>, maxAgeMs?: number,
): SearchPreview<T> | null {
  const {key, generation, phase, value} = read;
  const signature = snapshotIdentity(key);
  const canRemember = key.view === 'search' && enabled(maxAgeMs);
  const [cached, remember] = useState<Remembered<T> | null>(null);
  const last = useRef<{signature:string; generation:number; time:number} | undefined>(undefined);

  useLayoutEffect(() => {
    if (phase === 'ready' && key.view === 'search') {
      if (last.current?.signature !== signature || last.current.generation !== generation) {
        last.current = {signature, generation, time: Date.now()};
      }
      if (canRemember) {
        remember({key, value, observedAt:last.current.time});
        return;
      }
    }
    remember(previous => canRemember && phase === 'loading' && previous
      && snapshotIdentity(previous.key) === signature ? previous : null);
    // The immutable key is represented by its entire signature.
  }, [signature, generation, phase, value, canRemember]);

  useLayoutEffect(() => {
    if (!cached || !enabled(maxAgeMs)) return;
    const remaining = cached.observedAt + maxAgeMs - Date.now();
    if (remaining <= 0 || remaining > maxAgeMs) {
      remember(null);
      return;
    }
    const timer = window.setTimeout(() => remember(null), remaining);
    return () => window.clearTimeout(timer);
  }, [cached, maxAgeMs]);

  if (phase !== 'loading' || !cached) return null;
  return searchPreview(key, cached, maxAgeMs, Date.now());
}
