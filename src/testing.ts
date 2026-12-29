import type { SnapshotKey } from './snapshot.js';
export { adversarialHistory, cachedBom, consumerHistory, fixtureKey, mismatchedReply } from './histories.js';
export type { ConsumerAnswers, ConsumerSchedule, TestAction, TestStep } from './histories.js';

/** Framework-independent, JSON-safe contract. A driver normalizes its public display into this shape. */
export type Display = Readonly<{
  phase: 'idle' | 'loading' | 'ready' | 'error' | 'revoked' | 'paused' | 'unmounted';
  value: string | null;
  error: string | null;
}>;

export type Checkpoint<A> = Readonly<{
  event: string;
  action: A;
  expected: Display;
  /** Cumulative loader starts across this history, including before a remount. */
  starts: number;
  /** False only when an event can legitimately leave the display untouched. */
  requireCommit?: boolean;
}>;

type KeyDifference = {
  position: number;
  field: keyof SnapshotKey | 'key';
  expected: string;
  actual: string | null;
};

export type Observation = {
  commits: readonly Display[];
  /** While a current delivery is being scheduled only a clean pending display is allowed. */
  waitingFrames?: readonly Display[];
  frames: readonly Display[];
  current: Display;
  starts: number;
  /** First request whose actual selection differed from the test input, if checked.
   * Position is the one-based request number over the whole history. */
  requestMismatch?: KeyDifference;
  /** A returned selection can be wrong even when every request is correct.
   * Position counts commits within this event, starting at one. */
  selectionMismatch?: KeyDifference;
};

type Finding = {
  step: number;
  event: string;
  source: 'commit' | 'frame' | 'current' | 'transport';
  position: number;
  field: keyof Display | 'count' | 'starts' | keyof SnapshotKey | 'key';
  expected: string | number | null;
  actual: string | number | null;
};

export type ReplayReport = {
  checked: number;
  commits: number;
  frames: number;
  starts: number;
} & ({ timingAllowed: false; difference: Finding } | { timingAllowed: true; difference: null });

function valid(state: Display): boolean {
  if (state.phase === 'ready') return typeof state.value === 'string' && state.error === null;
  if (state.phase === 'error') return state.value === null && typeof state.error === 'string';
  return ['idle', 'loading', 'revoked', 'paused', 'unmounted'].includes(state.phase)
    && state.value === null && state.error === null;
}

/** Stop at the first discrepancy. A timing decision requires complete observations. */
export async function replay<A>(
  steps: readonly Checkpoint<A>[],
  perform: (action: A, index: number) => Observation | Promise<Observation>,
): Promise<ReplayReport> {
  if (!steps.length) throw new TypeError('Cannot replay an empty history.');
  let starts = 0;
  let commits = 0;
  let frames = 0;
  for (const [index, step] of steps.entries()) {
    const { event, expected } = step;
    const checked = index + 1;
    if (!event || !valid(expected) || !Number.isSafeInteger(step.starts) || step.starts < starts) {
      throw new TypeError(`Invalid expectation at step ${checked}.`);
    }
    const observed = await perform(step.action, index);
    starts = observed.starts;
    commits += observed.commits.length;
    const waiting = observed.waitingFrames ?? [];
    frames += waiting.length + observed.frames.length;
    function fail(
      source: Finding['source'], position: number, field: Finding['field'],
      wanted: Finding['expected'], actual: Finding['actual'],
    ): ReplayReport {
      return {
        checked, commits, frames, starts, timingAllowed: false,
        difference: { step: checked, event, source, position, field, expected: wanted, actual },
      };
    }
    const previous = steps[index - 1];
    const unchanged = previous?.starts === step.starts
      && previous.expected.phase === expected.phase
      && previous.expected.value === expected.value && previous.expected.error === expected.error;
    const optionalCommit = step.requireCommit === false && (unchanged ||
      (expected.phase === 'unmounted' && (previous?.starts ?? 0) === step.starts));
    const settling = previous?.expected.phase === 'loading' && previous.starts === step.starts
      && (expected.phase === 'ready' || expected.phase === 'error');
    const selection = observed.selectionMismatch;
    if (selection && (!Number.isSafeInteger(selection.position) || selection.position < 1
        || selection.position > observed.commits.length)) {
      throw new TypeError(`Invalid selection mismatch at step ${checked}.`);
    }
    for (const [source, observations, wanted, offset, optional] of [
      ['commit', observed.commits, expected, 0, optionalCommit],
      ['frame', waiting, settling ? previous.expected : expected, 0, true],
      ['frame', observed.frames, expected, waiting.length, false],
      ['current', [observed.current], expected, 0, false],
    ] as const) {
      if (!observations.length && !optional) {
        return fail(source, offset + 1, 'count', 1, 0);
      }
      for (const [n, state] of observations.entries()) {
        if (source === 'commit' && selection?.position === n+1) {
          return fail(source, selection.position, selection.field, selection.expected, selection.actual);
        }
        for (const field of ['phase', 'value', 'error'] as const) {
          if (state[field] !== wanted[field]) {
            return fail(source, offset + n + 1, field, wanted[field], state[field]);
          }
        }
      }
    }
    const wrong = observed.requestMismatch;
    if (wrong) return fail('transport', wrong.position, wrong.field, wrong.expected, wrong.actual);
    if (starts !== step.starts) return fail('transport', 1, 'starts', step.starts, starts);
  }
  return { checked: steps.length, starts, frames, commits, timingAllowed: true, difference: null };
}
