import { useLayoutEffect } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { snapshotIdentity, type SnapshotEnvelope, type SnapshotKey, type SnapshotOptions, type SnapshotResult } from './snapshot.js';
import { consumerHistory, replay, type ConsumerSchedule, type Display, type Observation, type TestAction, type TestStep } from './testing.js';

export type TestHook = (options: SnapshotOptions<string>) => SnapshotResult<string>;

type Pending = {
  key: SnapshotKey;
  signal: AbortSignal;
  resolve: (data: unknown) => void;
  reject: (error: Error) => void;
  delivered: boolean;
};

function sample(): Promise<void> {
  return new Promise(resolve => requestAnimationFrame(() => resolve()));
}

function compareKey(expected: SnapshotKey, actual: unknown, position:number): Observation['requestMismatch'] {
  if (!actual || typeof actual!=='object' || Array.isArray(actual)) {
    return {position,field:'key',expected:'complete key',actual:null};
  }
  const fields = Object.keys(expected) as (keyof SnapshotKey)[];
  for (const field of fields) {
    const value = Object.hasOwn(actual,field) ? (actual as Record<string,unknown>)[field] : undefined;
    if (value!==expected[field]) {
      return {position,field,expected:expected[field],actual:typeof value==='string'?value:null};
    }
  }
  if (Reflect.ownKeys(actual).length!==fields.length) {
    return {position,field:'key',expected:'exact fields',actual:'extra fields'};
  }
  return undefined;
}

/** One mounted viewer. The driver deliberately delivers aborted replies. Production React
 * is used for workload timing. Development effect replays have a separate test profile. */
export function createReadDriver(useRead: TestHook, host: HTMLElement) {
  const requests: Pending[] = [];
  let key: SnapshotKey;
  let root: Root | undefined;
  let status: 'online' | 'revoked' | 'offline' = 'online';
  let controls: SnapshotResult<string>;
  let commits: Display[] = [];
  let requestMismatch: Observation['requestMismatch'];
  let selectionMismatch: Observation['selectionMismatch'];
  let deliveredAt: number | undefined;
  const responseMs: number[] = [];

  function inspect(): Display {
    const el = host.querySelector('output');
    if (!el) return {phase:'unmounted', value:null, error:null};
    const phase = el.dataset.phase as Display['phase'];
    return {
      phase,
      value: el.querySelector('[data-value]')?.textContent ?? null,
      error: el.querySelector('[data-error]')?.textContent ?? null,
    };
  }

  function Probe() {
    const read = useRead({
      key: {...key}, online: status !== 'offline', access: status === 'revoked' ? 'revoked' : 'granted',
      load: (selection, signal) => new Promise((resolve, reject) => {
        // The responder echoes the actual request. Check that request independently
        // against the selected intent, before a matching echo can mask a routing bug.
        const sent = Object.freeze({...selection});
        requestMismatch ??= compareKey(key,sent,requests.length+1);
        requests.push({key:sent, signal, resolve, reject, delivered: false});
      }),
      decode: payload => {
        if (typeof payload !== 'string') throw new TypeError('Expected text.');
        return payload;
      },
    });
    useLayoutEffect(() => {
      controls = read;
      const state = inspect();
      commits.push(state);
      if ('key' in read) selectionMismatch ??= compareKey(key,read.key,commits.length);
      if (deliveredAt !== undefined && state.phase === 'ready') {
        responseMs.push(performance.now() - deliveredAt);
        deliveredAt = undefined;
      }
    });
    return <output data-phase={read.phase}>
      {read.value !== null && <span data-value="">{read.value}</span>}
      {read.error !== null && <span data-error="">{read.error}</span>}
    </output>;
  }

  function dispose() {
    root?.unmount();
    root = undefined;
  }

  let recording = false;
  function begin() {
    if (recording) throw new Error('Only one observation may run per viewer.');
    recording = true;
    commits = [];
    selectionMismatch = undefined;
    requestMismatch = undefined;
    deliveredAt = undefined;
  }

  function observation(frames: Display[], waitingFrames: Display[] = []): Observation {
    return { commits: commits.slice(), waitingFrames, frames, current: inspect(), starts: requests.length,
      ...(requestMismatch ? {requestMismatch} : {}), ...(selectionMismatch ? {selectionMismatch} : {}) };
  }

  /** Observe this mounted viewer throughout an operation on another viewer.
   * Starting an ordinary observe event afterwards would lose earlier commits. */
  async function observeDuring(work: () => Promise<unknown>): Promise<Observation> {
    if (!root) throw new Error('Mount the observed viewer first.');
    begin();
    const frames: Display[] = [];
    let frame: number;
    function capture() {
      frames.push(inspect());
      frame = requestAnimationFrame(capture);
    }
    try {
      frame = requestAnimationFrame(capture);
      try {
        await work();
      } finally {
        cancelAnimationFrame(frame);
      }
      // The recurring callback may be ahead of work queued just before completion.
      await sample();
      frames.push(inspect());
      return observation(frames);
    } finally {
      recording = false;
    }
  }

  async function perform(action: TestAction): Promise<Observation> {
    begin();
    try {
      return await apply(action);
    } finally {
      recording = false;
    }
  }

  async function apply(action: TestAction): Promise<Observation> {
    const frames: Display[] = [];
    const waitingFrames: Display[] = [];
    if (action.type === 'reply') {
      const req = requests[action.request - 1];
      if (!req || req.delivered) throw new Error(`Unknown or repeated promise ${action.request}.`);
      req.delivered = true;
      const active = req === requests.at(-1) && !req.signal.aborted;
      const { outcome } = action;
      const start = performance.now();
      if (outcome === 'error') req.reject(new Error(action.text));
      else {
        const echoed = { ...req.key };
        if (outcome === 'wrong-snapshot') echoed.snapshot += '-older';
        if (outcome === 'wrong-contract') echoed.contract += '-unsupported';
        if (action.outcome === 'wrong-key') echoed[action.field] += '-different';
        if (active && outcome === 'ok') deliveredAt = performance.now();
        req.resolve({key: echoed, data: outcome === 'malformed' ? 42 : action.text});
      }
      // The old loading snapshot remains legitimate until this delivery commits.
      // Record any intermediate non-loading output and retain every layout commit.
      do {
        await sample();
        const frame = inspect();
        if (!active || frame.phase !== 'loading') {
          frames.push(frame);
          break;
        }
        waitingFrames.push(frame);
      } while (performance.now() - start < 3000);
      // A promise continuation can register its own animation callback after
      // ours. Keep collecting commits and sample again before advancing.
      if (frames.length) {
        await sample();
        frames.push(inspect());
      }
    } else {
      if (action.type === 'unmount') dispose();
      else if (action.type === 'cancel' || action.type === 'refresh') {
        const invoke = controls[action.type];
        flushSync(invoke);
      } else if (action.type !== 'observe') {
        if (action.type === 'select') {
          snapshotIdentity(action.key);
          key = Object.freeze({...action.key});
          if (!root) status = 'online';
        }
        if (action.type === 'availability') status = action.state;
        root ??= createRoot(host);
        flushSync(() => root!.render(<Probe />));
      }
      await sample();
      frames.push(inspect());
    }
    return observation(frames,waitingFrames);
  }
  return { perform, observeDuring, dispose, responseMs };
}

export async function replayReact(useRead: TestHook, steps: readonly TestStep[]) {
  const host = document.body.appendChild(document.createElement('section'));
  const driver = createReadDriver(useRead, host);
  try {
    const report = await replay(steps, driver.perform);
    return { ...report, responseMs: report.timingAllowed ? driver.responseMs : [] };
  } finally {
    driver.dispose();
    host.remove();
  }
}

export type ConsumerInput<F> = Pick<SnapshotOptions<string>, 'access' | 'online' | 'load'> & {
  filter: F;
  context: Omit<SnapshotKey, 'entity' | 'view' | 'contract'>;
};

export type ConsumerExample<F> = {
  first: {key: SnapshotKey; filter: F};
  away: {key: SnapshotKey; filter: F};
  initial: {body: unknown; text: string};
  updated: {body: unknown; text: string};
  /** A cloneable malformed body, or a synchronous factory for one fresh
   * specimen with a particular prototype or property descriptor. */
  invalid: unknown;
};

/** Exercise a real consumer with its native filters. Only the independently
 * supplied oracle knows the wire identity and expected display. */
export function replayConsumer<F>(
  useConsumer: (input: ConsumerInput<F>) => SnapshotResult<string>, example: ConsumerExample<F>,
  schedule?: ConsumerSchedule,
) {
  const {first, away, initial, updated, invalid} = example;
  const steps = consumerHistory({first:first.key, away:away.key, initial:initial.text, updated:updated.text},schedule);
  const awayId = snapshotIdentity(away.key);
  // Prepare the one invalid delivery before mounting. A fixture construction
  // error must never count as the application's intended rejection.
  const malformed: unknown = typeof invalid === 'function' ? invalid() : structuredClone(invalid);
  if (malformed !== null && typeof malformed === 'object' && 'then' in malformed &&
      typeof malformed.then === 'function') {
    if (malformed instanceof Promise) void malformed.catch(()=>{});
    throw new TypeError('Expected a synchronous invalid body factory.');
  }
  const useApplication: TestHook = options => {
    const {entity, view, contract, ...context} = options.key;
    const filter = snapshotIdentity(options.key) === awayId ? away.filter : first.filter;
    return useConsumer({
      context, filter, access:options.access, online:options.online ?? true,
      async load(key,signal) {
        const response = await options.load(key,signal) as SnapshotEnvelope;
        const token = response.data;
        if (token !== 'initial' && token !== 'updated' && token !== 'invalid') {
          throw new TypeError('Unknown consumer fixture token.');
        }
        const data = token === 'invalid' ? malformed : structuredClone(token === 'initial' ? initial.body : updated.body);
        return {key:response.key, data};
      },
    });
  };
  return replayReact(useApplication,steps);
}
