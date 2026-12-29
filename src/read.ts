export type Action<T = string> =
  | readonly ['read', id: string, view: string, scope: string, entity: string, revision: string]
  | readonly ['ok', id: string, value: T]
  | readonly ['error', id: string, message: string]
  | readonly ['finally', id: string]
  | readonly ['cancel' | 'unmount'];

export type Snapshot<T = string> =
  | readonly [null, 'idle' | 'unmounted', null]
  | readonly [string, 'loading', null]
  | readonly [string, 'ready', T]
  | readonly [string, 'error', string];

export const idle = Object.freeze([null, 'idle', null] as const);

// A fresh id is allocated per read, even for identical logical keys.
// Undefined distinguishes a rejected callback from an accepted no-op.
export function transition<T = string>(state: Snapshot<T>, action: Action<T>): Snapshot<T> | undefined {
  const [owner, phase] = state;
  switch (action[0]) {
    case 'read':
      return [action[1], 'loading', null];
    case 'cancel':
      return idle;
    case 'unmount':
      return [null, 'unmounted', null];
    case 'finally':
      return action[1] === owner ? state : undefined;
    case 'ok':
    case 'error':
      if (action[1] !== owner || phase !== 'loading') return undefined;
      return action[0] === 'ok' ? [owner, 'ready', action[2]] : [owner, 'error', action[2]];
  }
}

const lengths = new Map([
  ['read', 6],
  ['ok', 3],
  ['error', 3],
  ['finally', 2],
  ['cancel', 1],
  ['unmount', 1],
]);

function isAction(row: unknown): row is Action {
  return (
    Array.isArray(row) &&
    row.length === lengths.get(row[0]) &&
    row.every((item) => typeof item === 'string')
  );
}

export function runTrace(packet: unknown) {
  if (
    typeof packet !== 'object' ||
    !packet ||
    !('actions' in packet) ||
    !Array.isArray(packet.actions)
  ) {
    throw new TypeError('Expected an actions array in input.json');
  }
  let state: Snapshot = idle;
  const history: Snapshot[] = [];
  const ignored: number[] = [];
  const issued = new Set<string>();

  for (const [index, row] of packet.actions.entries()) {
    const step = index + 1;
    if (!isAction(row))
      throw new TypeError(`Invalid action ${step}. Check name, length and string fields.`);
    if (state[1] === 'unmounted' && ['read', 'cancel', 'unmount'].includes(row[0])) {
      throw new Error(`Unexpected action ${step}. Only callbacks can follow unmount.`);
    }
    if (row[0] === 'read') {
      if (issued.has(row[1])) throw new Error(`Duplicate request id at action ${step}`);
      issued.add(row[1]);
    }
    const next: Snapshot | undefined = transition(state, row);
    if (next === undefined) ignored.push(step);
    else state = next;
    history.push(state);
  }
  return { history, ignored };
}
