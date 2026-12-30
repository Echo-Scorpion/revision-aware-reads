/** Tokens are opaque. Never coerce revision labels or large source offsets to Number. */
export type SnapshotKey = Readonly<{
  view: string;
  workspace: string;
  plant: string;
  entity: string;
  revision: string;
  source: string;
  snapshot: string;
  contract: string;
  accessEpoch: string;
}>;

export type SnapshotEnvelope = Readonly<{ key: SnapshotKey; data: unknown }>;

export type SnapshotOptions<T> = {
  key: SnapshotKey;
  access: 'granted' | 'revoked';
  online?: boolean;
  load: (key: SnapshotKey, signal: AbortSignal) => Promise<unknown>;
  /** Return validated, immutable data. Throw for an unsupported representation. */
  decode: (payload: unknown) => T;
};

export type ReadControls = {
  /** Monotonic for this mount only. Never use it as a resource or cache identifier. */
  generation: number;
  refresh: () => void;
  cancel: () => void;
};

export type SnapshotResult<T> = ReadControls & (
  | { phase: 'loading' | 'idle' | 'paused' | 'revoked'; value: null; error: null }
  | { phase: 'ready'; value: T; error: null }
  | { phase: 'error'; value: null; error: string }
);

/** The selection belongs to this result, including while a replacement is loading. */
export type SnapshotRead<T> = SnapshotResult<T> & { readonly key: SnapshotKey };

const fields = [
  'view', 'workspace', 'plant', 'entity', 'revision',
  'source', 'snapshot', 'contract', 'accessEpoch',
] as const satisfies readonly (keyof SnapshotKey)[];

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Read one required field from an open record. Only an explicit nullable
 * field accepts null. The caller still interprets and validates the text. */
export function readTextField(body: unknown, name: string): string;
export function readTextField(body: unknown, name: string, mode: 'nullable'): string | null;
export function readTextField(body: unknown, name: string, mode?: 'nullable'): string | null {
  if (!record(body) || typeof name !== 'string' || !Object.hasOwn(body, name)) {
    throw new TypeError('Expected a required response field.');
  }
  const value = body[name];
  if (typeof value === 'string' || (mode === 'nullable' && value === null)) return value;
  throw new TypeError('Unexpected response field type.');
}

function complete(key: unknown): key is SnapshotKey {
  return record(key) && Reflect.ownKeys(key).length === fields.length
    && fields.every(k => Object.hasOwn(key, k) && typeof key[k] === 'string');
}

/** A fixed tuple avoids delimiter collisions and object property-order dependencies. */
export function snapshotIdentity(key: SnapshotKey): string {
  if (!complete(key)) {
    throw new TypeError('Expected a complete snapshot key with string fields.');
  }
  return JSON.stringify(fields.map((k) => key[k]));
}

function matchesEcho(reply: unknown, expected: string) {
  try {
    const key = record(reply) && Object.hasOwn(reply,'key') ? reply.key : null;
    return complete(key) && snapshotIdentity(key) === expected;
  } catch {
    // A malformed service object can fail even while reading its metadata.
    return false;
  }
}

export function verifySnapshot<T>(
  requested: SnapshotKey, reply: unknown, decode: (data: unknown) => T,
): T {
  if (!matchesEcho(reply, snapshotIdentity(requested))) {
    throw new Error('The response does not match the requested snapshot. Refresh the selection.');
  }
  try {
    if (!record(reply) || !Object.hasOwn(reply, 'data')) throw new TypeError();
    const result = decode(reply.data);
    if (result === undefined) throw new TypeError();
    if (result !== null && (typeof result === 'object' || typeof result === 'function')
        && 'then' in result && typeof result.then === 'function') {
      // Promise resolution would silently unwrap this and change the advertised result type.
      // Consume an accidentally rejected native promise without invoking a custom thenable.
      if (result instanceof Promise) void result.catch(() => {});
      throw new TypeError();
    }
    return result;
  } catch {
    // Never leak an untrusted response body through a validator diagnostic.
    throw new Error('The response is incompatible with this reader. Check the data contract.');
  }
}

export function snapshotPlan<T>({ key, access, online = true, load, decode }: SnapshotOptions<T>) {
  const requested = Object.freeze({ ...key });
  return {
    key: requested,
    signature: snapshotIdentity(requested),
    availability: access !== 'granted' ? 'revoked' as const : online ? 'active' as const : 'paused' as const,
    async load(signal: AbortSignal) {
      const response = await load(requested, signal);
      signal.throwIfAborted();
      return verifySnapshot(requested, response, decode);
    },
  };
}
