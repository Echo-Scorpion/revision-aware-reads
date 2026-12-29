import { useSnapshotRead, useRevisionRead, useSearchPreview } from 'revision-aware-reads';
import type { SnapshotOptions, SnapshotKey } from 'revision-aware-reads';
import { useQuerySnapshotRead } from 'revision-aware-reads/query';
import { cachedBom, fixtureKey } from 'revision-aware-reads/testing';
import { replayReact, type TestHook } from 'revision-aware-reads/testing/react';
import { runTrace } from 'revision-aware-reads/trace';

type Shipment = { part: string; quantity: string; cleared: string | null };
const options: SnapshotOptions<Shipment> = {
  key: fixtureKey('supplier-history'),
  access: 'granted',
  load: async (key, signal) => {
    signal.throwIfAborted();
    return { key, data: {part:'0007', quantity:'8.00', cleared:null} };
  },
  decode(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)
      || !['part','quantity','cleared'].every(field=>Object.hasOwn(raw,field))
      || !('part' in raw) || typeof raw.part !== 'string'
      || !('quantity' in raw) || typeof raw.quantity !== 'string' || !('cleared' in raw)
      || !(raw.cleared === null || typeof raw.cleared === 'string')) throw new TypeError();
    return {part:raw.part, quantity:raw.quantity, cleared:raw.cleared};
  },
};

export function useShipment() {
  const read = useSnapshotRead(options);
  const comparison = useQuerySnapshotRead(options);
  if (comparison.phase === 'error') comparison.error.toLowerCase();
  if (read.phase === 'ready') return read.value.quantity;
  // @ts-expect-error an unready reader cannot supply a shipment
  const premature: Shipment = read.value;
  void premature;
  return null;
}

export function useSearch() {
  const read = useSnapshotRead({...options,key: fixtureKey('search')});
  const previous = useSearchPreview(read,10_000);
  return previous?.value.part;
}

export const verify = (read: TestHook) => replayReact(read,cachedBom());
export const legacy = () => useRevisionRead({
  view:'drawing', scope:'west', entity:'0007', revision:'A', load:async () => '',
});
export const assessment = runTrace({actions:[['cancel']]});
// @ts-expect-error snapshot tokens are opaque strings, even beyond Number.MAX_SAFE_INTEGER
const invalid: SnapshotKey = {...fixtureKey(), snapshot:9007199254740993};
// @ts-expect-error untyped access cannot default to granted
const missing: SnapshotOptions<Shipment> = {key:options.key,load:options.load,decode:options.decode};
// @ts-expect-error legacy readers do not silently accept structured results
const bad = () => useRevisionRead({view:'drawing', scope:'west', entity:'0007', revision:'A', load:async () => ({})});
void [invalid,missing,bad];
