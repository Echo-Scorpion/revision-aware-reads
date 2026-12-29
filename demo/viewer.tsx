import { useLayoutEffect, type RefObject } from 'react';
import {
  useSnapshotRead, useSearchPreview,
  type SnapshotKey, type SnapshotOptions, type SnapshotRead,
} from '../src/use-revision-read.js';
import { useQuerySnapshotRead } from '../src/query.js';
import { filters, type Part, type DeskData, type Receipt } from './catalog.js';
import { Drawing } from './drawing.js';
import { Icon } from './icons.js';

export const numberOf = (n: number) => String(n).padStart(2, '0');
export const plant = (scope: string) => scope === 'west' ? 'West plant' : 'East plant';
export const subject = (key: SnapshotKey) => {
  if (key.view === 'drawing') return `Revision ${key.revision}`;
  if (key.view === 'search') return `Search “${key.entity}”`;
  const {supplier,part,days} = filters(key);
  return `${supplier} · Part ${part} · ${days} days`;
};

function Matches({rows}: {rows: readonly Part[]}) {
  return (
    <div className="matches">
      <strong>{rows.length} {rows.length === 1 ? 'match' : 'matches'}</strong>
      <ul>
        {rows.map(row => <li key={row.code}><span>{row.code}</span>{row.name}</li>)}
      </ul>
      {!rows.length && <p>Try “rail” or a part number.</p>}
    </div>
  );
}

const day = (date: string) => new Date(date).toLocaleDateString('en-GB', {
  day:'numeric', month:'short', timeZone:'UTC',
});

function History({rows, selection}: {rows: readonly Receipt[]; selection: SnapshotKey}) {
  const {supplier,part} = filters(selection);
  return (
    <div className="receipts">
      <table>
        <caption>
          <strong>{supplier} · Part {part}</strong>
          <span>As of 28 Dec 2026 · Snapshot {selection.snapshot}</span>
        </caption>
        <thead><tr><th scope="col">Received</th><th scope="col">Quantity</th><th scope="col">Cleared</th></tr></thead>
        <tbody>
          {rows.map((row,i) => <tr key={i}>
            <td><time dateTime={row.receivedOn}>{day(row.receivedOn)}</time></td>
            <td>{row.quantity}</td>
            <td>{row.clearedOn === null ? <strong>Pending</strong>
              : <time dateTime={row.clearedOn}>{day(row.clearedOn)}</time>}</td>
          </tr>)}
        </tbody>
      </table>
      {!rows.length && <p>No receipts in this window.</p>}
      <p>Quantities are in pieces. Received items can still be awaiting clearance.</p>
    </div>
  );
}

function Result({data,selection}: {data: DeskData; selection: SnapshotKey}) {
  return (
    <>
      {data.kind === 'drawing' && (
        <div className="sheet">
          <Drawing revision={selection.revision} />
          <div className="sheet-tag">
            <span>Part {selection.entity}</span>
            <strong>Guide rail</strong>
          </div>
          <span className="sheet-version">Rev {selection.revision}</span>
          <div className="bill">BOM quantity {data.quantity} · Snapshot {selection.snapshot}</div>
        </div>
      )}
      {data.kind === 'search' && <Matches rows={data.matches} />}
      {data.kind === 'supplier-history' && <History rows={data.receipts} selection={selection} />}
      <div className="source" role="status">
        <Icon name="tick" />
        Showing request {numberOf(data.request)} · {plant(selection.plant)}
      </div>
    </>
  );
}

type Shared = {
  locked: boolean;
  preview: boolean;
  selectRevision: (rev: string) => void;
  recheck: RefObject<(() => void) | null>;
};

function Display({read, locked, preview, selectRevision, recheck}: Shared & {read: SnapshotRead<DeskData>}) {
  const {key, phase, refresh, cancel} = read;
  const previous = useSearchPreview(read, preview ? 30_000 : undefined);
  const enabled = !locked && phase !== 'revoked' && phase !== 'paused';
  useLayoutEffect(() => {
    recheck.current = enabled && phase !== 'idle' ? refresh : null;
    return () => { recheck.current = null; };
  }, [enabled, phase, refresh, recheck]);

  const message = phase === 'error' ? read.error || 'The request failed. Try again.'
    : phase === 'revoked' ? 'Access revoked. Restore access to request fresh data.'
    : phase === 'paused' ? 'Offline. The read will resume on reconnect.'
    : phase === 'idle' ? 'Read cancelled.' : 'Waiting for a reply…';
  return (
    <>
      <div className="tools">
        {key.view === 'drawing' ? (
          <div className="revisions" role="group" aria-label="Revision">
            <span>Revision</span>
            {['A', 'B'].map(rev => (
              <button type="button" key={rev} disabled={locked || phase === 'revoked'}
                aria-label={`Revision ${rev}`} aria-pressed={key.revision === rev}
                onClick={() => selectRevision(rev)}>
                {rev}
              </button>
            ))}
          </div>
        ) : <span className="context">{phase === 'revoked' ? '' : plant(key.plant)}</span>}
        <button type="button" className="plain" disabled={!enabled} onClick={refresh}>
          <Icon name="refresh" />{phase === 'error' ? 'Retry' : 'Refresh'}
        </button>
      </div>
      <div className="viewer" data-phase={phase}>
        {read.phase === 'ready' ? (
          <Result data={read.value} selection={key} />
        ) : (
          <>
            {previous?.value.kind === 'search' && (
              <div className="preview" role="region" aria-label="Search preview">
                <strong>{previous.label}</strong>
                <p>Checked at {new Date(previous.observedAt).toLocaleTimeString()}. Updating results…</p>
                <Matches rows={previous.value.matches} />
              </div>
            )}
            <div className={`empty ${phase}`} role="status">
              <Icon name={phase === 'error' || phase === 'revoked' ? 'warn' : 'clock'} size={32} />
              {message}
              {(phase === 'loading' || phase === 'paused') && !locked && (
                <button className="outline" onClick={cancel}>Cancel read</button>
              )}
            </div>
            <div className="source">{phase !== 'revoked' && `${subject(key)} · ${plant(key.plant)}`}</div>
          </>
        )}
      </div>
    </>
  );
}

type Props = Shared & { options: SnapshotOptions<DeskData> };

export function EffectViewer({options,...rest}: Props) {
  const read = useSnapshotRead(options);
  return <Display {...rest} read={read} />;
}

export function QueryViewer({options,...rest}: Props) {
  const read = useQuerySnapshotRead(options);
  return <Display {...rest} read={read} />;
}
