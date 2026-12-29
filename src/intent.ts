import { useEffect, useEffectEvent, useState } from 'react';
import { idle, transition, type Action, type Snapshot } from './read.js';
import type { ReadControls, SnapshotResult } from './snapshot.js';

type Availability = 'active' | 'paused' | 'revoked';
export type ReadPlan<T> = {
  signature: string;
  availability: Availability;
  load: (signal: AbortSignal) => Promise<T>;
};

type Intent<T> = {
  signature: string;
  availability: Availability;
  generation: number;
  cancelled: boolean;
  snapshot: Snapshot<T>;
};
type Delivery<T> = Extract<Action<T>, readonly ['ok' | 'error', string, unknown]>;
type Notice<T> = {generation:number} & ({stop:boolean} | {reply:Delivery<T>});

function begin<T>(
  signature: string, availability: Availability, generation: number, cancelled = false,
): Intent<T> {
  const active = !cancelled && availability === 'active';
  return {
    signature, availability, generation, cancelled,
    snapshot: active ? [String(generation), 'loading', null] : idle,
  };
}

// React can replay a deferred update from its earlier base state. Never put
// deferred controls or promise callbacks in the state queue that owns the
// selection. Only render updates that state, before any new label commits.
function useIntent<T>({signature, availability}: ReadPlan<T>) {
  const [stored, set] = useState(() => begin<T>(signature, availability, 1));
  const [pending, enqueue] = useState<Notice<T> | null>(null);
  let current = stored;
  if (pending) {
    enqueue(null);
    if (pending.generation === stored.generation) {
      if ('stop' in pending) {
        current = begin(stored.signature, stored.availability, stored.generation + 1, pending.stop);
      } else {
        const next = transition(stored.snapshot, pending.reply);
        if (next) current = { ...stored, snapshot: next };
      }
    }
  }
  if (current.signature !== signature || current.availability !== availability) {
    // Cancellation survives a connection change, but never a new selection.
    current = begin(signature, availability, current.generation + 1,
      current.signature === signature && current.cancelled);
  }
  if (current !== stored) set(current);
  const { generation, cancelled, snapshot } = current;
  const mode = availability === 'revoked' ? 'revoked' : cancelled ? 'idle' : availability;
  function send(notice: Notice<T>) {
    // Keep the newest owner. For one owner the first explicit control
    // supersedes a delivery in the same batch, in either arrival order.
    enqueue(previous => !previous || previous.generation < generation ||
      (previous.generation === generation && 'reply' in previous && 'stop' in notice)
      ? notice : previous);
  }
  function replace(stop: boolean) {
    if (availability !== 'revoked') send({ generation, stop });
  }
  function finish(reply: Delivery<T>) {
    send({ generation, reply });
  }
  const controls: ReadControls = { generation, refresh: () => replace(false), cancel: () => replace(true) };
  function display(): SnapshotResult<T> {
    if (mode !== 'active') return { ...controls, phase: mode, value: null, error: null };
    if (snapshot[1] === 'ready') return { ...controls, phase: 'ready', value: snapshot[2], error: null };
    if (snapshot[1] === 'error') return { ...controls, phase: 'error', value: null, error: snapshot[2] };
    return { ...controls, phase: 'loading', value: null, error: null };
  }
  return { owner: snapshot[0], finish, display };
}

function message(reason: unknown): string {
  try {
    const text = reason instanceof Error ? reason.message : String(reason);
    if (typeof text === 'string') return text;
  } catch {
    // A transport may reject with an unprintable object or throwing message getter.
  }
  return 'The read failed. Try again.';
}

/** Both transports settle the same generation-owned state. Changing an inline
 * callback alone must never start another read. */
export function useOwnedRead<T>(
  plan: ReadPlan<T>, execute?: (owner: string, signal: AbortSignal) => Promise<T>,
): SnapshotResult<T> {
  const { owner, finish, display } = useIntent(plan);
  const start = useEffectEvent(async (id: string, signal: AbortSignal) =>
    execute ? execute(id, signal) : plan.load(signal));
  useEffect(() => {
    if (owner === null) return;
    const controller = new AbortController();
    const { signal } = controller;
    void start(owner,signal).then(
      (result) => { if (!signal.aborted) finish(['ok', owner, result]); },
      (error) => { if (!signal.aborted) finish(['error', owner, message(error)]); },
    );
    // Strict Mode can retire an effect and run it again for the same owner.
    return () => controller.abort();
  }, [owner]);
  return display();
}
