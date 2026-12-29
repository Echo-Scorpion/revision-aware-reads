import { useEffect, useRef, useState } from 'react';
import { connectReadInvalidation } from '../src/use-revision-read.js';
import type { ReplyFormat } from './catalog.js';

export const initialConditions = {
  reader: 'effect' as 'effect' | 'query',
  workspace: 'studio',
  online: true,
  granted: true,
  epoch: 1,
  snapshot: 41,
  format: 'current' as ReplyFormat,
  linked: false,
};

type Conditions = typeof initialConditions;

export function useTabLink(enabled: boolean) {
  const recheck = useRef<(() => void) | null>(null);
  const [connection,setConnection] = useState<ReturnType<typeof connectReadInvalidation>>();
  useEffect(() => {
    if (!enabled) {
      setConnection(undefined);
      return;
    }
    const channel = connectReadInvalidation('fictional-read-desk', () => recheck.current?.());
    setConnection(channel);
    return channel.close;
  }, [enabled]);
  return {recheck, connection};
}

type Props = {
  state: Conditions;
  update: (patch: Partial<Conditions>) => void;
  connection: ReturnType<typeof useTabLink>['connection'];
  locked: boolean;
};

export function ReadConditions({state,update,connection,locked}: Props) {
  const {reader,workspace,online,granted,epoch,snapshot,format,linked} = state;
  return (
    <details className="conditions panel">
      <summary>
        <span>Read conditions</span>
        <span>
          {workspace === 'studio' ? 'Studio' : 'Lab'} · {reader === 'query' ? 'TanStack Query' : 'React effect'}
          {!granted ? ' · Access revoked' : !online ? ' · Offline' : ` · Snapshot ${snapshot}`}
        </span>
      </summary>
      <fieldset disabled={locked}>
        <legend>Selection and response</legend>
        <div className="row">
          <label>Workspace
            <select value={workspace} onChange={e => update({workspace:e.target.value})}>
              <option value="studio">Studio</option>
              <option value="lab">Lab</option>
            </select>
          </label>
          <label>Reader
            <select value={reader} onChange={e => update({reader:e.target.value as Conditions['reader']})}>
              <option value="effect">React effect</option>
              <option value="query">TanStack Query</option>
            </select>
          </label>
          <label>Reply format
            <select value={format} onChange={e => update({format:e.target.value as ReplyFormat})}>
              <option value="current">Current</option>
              <option value="old">Older snapshot</option>
              <option value="invalid">Invalid data</option>
              <option value="unsupported">Unsupported API</option>
            </select>
          </label>
          <button className="outline" disabled={!granted} onClick={() => update({snapshot:snapshot+1})}>
            Advance snapshot
          </button>
        </div>
        <p>Advance the source without changing the revision. Reply format applies to the next request.</p>
      </fieldset>
      <fieldset disabled={locked}>
        <legend>Availability and other tabs</legend>
        <div className="row">
          <button className="outline" onClick={() => update({online:!online})}>
            {online ? 'Go offline' : 'Reconnect'}
          </button>
          <button className="outline" onClick={() => update({granted:!granted,epoch:epoch+1})}>
            {granted ? 'Revoke access' : 'Restore access'}
          </button>
          <label className="switch">
            <input type="checkbox" checked={linked} onChange={e => update({linked:e.target.checked})} />
            <span aria-hidden="true" />Link tabs
          </label>
          {linked && connection?.supported && (
            <button className="outline" onClick={connection.notify}>Ask other tabs to recheck</button>
          )}
        </div>
        <p>{linked && connection && !connection.supported
          ? 'This browser context does not support linked tabs.'
          : 'Link two tabs on the same local server. Each tab requests its own data when asked to recheck.'}</p>
      </fieldset>
    </details>
  );
}
