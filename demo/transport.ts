import { useEffect, useRef, useState } from 'react';
import type { SnapshotKey } from '../src/use-revision-read.js';
import { sampleReply, type ReplyFormat } from './catalog.js';

type Response = 'returned' | 'failed' | 'late success' | 'late error' | 'rejected';

export type Entry = {
  number: number;
  key: SnapshotKey;
  signal: AbortSignal;
  deliver: (ok: boolean) => void;
  response?: Response;
};

export function useTransport(manual: boolean, format: ReplyFormat, accessEpoch: string) {
  const [rows, setRows] = useState<Entry[]>([]);
  const counter = useRef(0);

  function load(key: SnapshotKey, signal: AbortSignal) {
    // The simulated service takes its snapshot before a possible change of view.
    // It deliberately ignores abort when delivering the captured response.
    return new Promise<unknown>((resolve, reject) => {
      const number = ++counter.current;
      const reply = sampleReply(key,number,format);
      let done = false;
      function deliver(ok: boolean) {
        if (done) return;
        done = true;
        const response: Response = signal.aborted
          ? ok ? 'late success' : 'late error'
          : !ok ? 'failed' : format === 'current' ? 'returned' : 'rejected';
        setRows(previous => previous.map(row => row.number === number ? {...row,response} : row));
        if (ok) resolve(reply);
        else reject(new Error('The plant did not respond. Try again.'));
      }
      setRows(previous => [
        ...previous.filter((row,i) => !row.response || i >= previous.length-99),
        {number,key,signal,deliver},
      ]);
    });
  }

  useEffect(() => {
    const retired = rows.filter(row => row.key.accessEpoch !== accessEpoch);
    if (retired.length) {
      for (const row of retired) if (!row.response) row.deliver(true);
      setRows(previous => previous.filter(row => row.key.accessEpoch === accessEpoch));
      return;
    }
    if (manual) return;
    const timers = rows
      .filter(row => !row.response)
      .map(row => window.setTimeout(() => row.deliver(true), 450));
    return () => timers.forEach(window.clearTimeout);
  }, [manual,rows,accessEpoch]);

  return { log: rows.filter(row => row.key.accessEpoch === accessEpoch), load };
}
