/** Closed v1 object. Run this on the unmodified payload before any projection. */
export function decodeBalance(raw: unknown): string {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)
    || Reflect.ownKeys(raw).length !== 2
    || !Object.hasOwn(raw,'on_hand') || !('on_hand' in raw) || typeof raw.on_hand !== 'string'
    || !Object.hasOwn(raw,'held') || !('held' in raw) || typeof raw.held !== 'number'
    || !Number.isSafeInteger(raw.held) || raw.held < 0) throw new TypeError();
  return raw.on_hand;
}
