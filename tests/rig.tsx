import { act, StrictMode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { Action } from '../src/read.js';
import { QueryClient, QueryClientProvider, dehydrate, hydrate, keepPreviousData, notifyManager, useQuery } from '@tanstack/react-query';
import { useRevisionRead } from '../src/use-revision-read.js';
import { useQueryRead } from '../src/query.js';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const client = new QueryClient();
notifyManager.setScheduler(queueMicrotask);

type Key = { view: string; scope: string; entity: string; revision: string };
type Options = Key & { load: (key: Key, signal: AbortSignal) => Promise<string> };
type Pending = { signal: AbortSignal; accept: (s: string) => void; fail: (err: Error) => void };
type Frame = { phase: string; value: string | null };
type Driver = Frame & { refresh: () => void; cancel: () => void };
type Method = keyof typeof methods;

// Deliberately weak control. Even a complete logical key can recur.
function useKeyOnly({ view, scope, entity, revision, load }: Options): Driver {
  const [frame, publish] = useState<Frame>({ phase: 'loading', value: null });
  const active = useRef('');
  useEffect(() => {
    const key = JSON.stringify([view, scope, entity, revision]);
    active.current = key;
    publish({ phase: 'loading', value: null });
    void load({ view, scope, entity, revision }, new AbortController().signal).then(
      (value) => {
        if (key === active.current) publish({ phase: 'ready', value });
      },
      (error) => {
        if (key === active.current) publish({ phase: 'error', value: error.message });
      },
    );
  }, [view, scope, entity, revision]);
  return { ...frame, refresh() {}, cancel() {} };
}

// Comparison with ordinary shared cache identity. Two simultaneous views
// use a single query and a refresh can display the last successful value.
function useShared({ view, scope, entity, revision, load }: Options): Driver {
  const queryKey = [view, scope, entity, revision];
  const result = useQuery({
    queryKey,
    retry: false,
    queryFn: ({ signal }) => load({ view, scope, entity, revision }, signal),
  });
  return {
    phase: result.isSuccess ? 'ready' : result.isError ? 'error' : 'loading',
    value: result.data ?? result.error?.message ?? null,
    refresh: () => {
      void result.refetch();
    },
    cancel: () => {
      void client.cancelQueries({ queryKey });
    },
  };
}

// Negative control. A long-lived result can survive a host cache restore.
// The host's placeholder policy can also show the previous scope on a switch.
function useRestorable({ view, scope, entity, revision, load }: Options): Driver {
  const result = useQuery({
    queryKey: ['restorable', view, scope, entity, revision],
    queryFn: ({ signal }) => load({ view, scope, entity, revision }, signal),
    staleTime: Infinity,
    retry: false,
  });
  return {
    phase: result.isSuccess ? 'ready' : result.isError ? 'error' : 'loading',
    value: result.data ?? result.error?.message ?? null,
    refresh: () => { void result.refetch(); },
    cancel: () => { void client.cancelQueries({ queryKey: ['restorable'] }); },
  };
}

const methods = {
  'key-only': useKeyOnly,
  effect: useRevisionRead,
  query: useQueryRead,
  restorable: useRestorable,
  shared: useShared,
};

function viewer(method: Method, strict: boolean) {
  const requests = new Map<string, Pending[]>();
  const container = document.createElement('section');
  document.body.appendChild(container);
  let root: Root | undefined;
  let previous: string | undefined;
  let controls: Driver;
  let frames: Frame[] = [];
  const useRead = methods[method];

  function Consumer({ id, selected }: { id: string; selected: Key }) {
    const read = useRead({
      ...selected,
      load: (_, signal) =>
        new Promise<string>((accept, fail) => {
          // Simulate transports that deliver a result even after abort.
          const attempts = requests.get(id) ?? [];
          attempts.push({ signal, accept, fail });
          requests.set(id, attempts);
        }),
    });
    useLayoutEffect(() => {
      controls = read;
      frames.push({ phase: read.phase, value: read.value });
    });
    return selected.view === 'search' ? (
      <ul aria-label="Component search">
        <li data-phase={read.phase}>{read.value}</li>
      </ul>
    ) : (
      <figure aria-label="Drawing">
        <figcaption data-phase={read.phase}>{read.value}</figcaption>
      </figure>
    );
  }

  async function step(action: Action, attempt = -1) {
    frames = [];
    const [kind, id] = action;
    if (kind === 'read') {
      const [, , view, scope, entity, revision] = action;
      const key = { view, scope, entity, revision };
      const content = (
        <QueryClientProvider client={client}>
          <Consumer id={id} selected={key} />
        </QueryClientProvider>
      );
      root ??= createRoot(container);
      await act(async () => root!.render(strict ? <StrictMode>{content}</StrictMode> : content));
      if (previous === JSON.stringify(key)) await act(async () => controls.refresh());
      previous = JSON.stringify(key);
    } else if (kind === 'unmount') {
      await act(async () => root!.unmount());
      root = undefined;
      previous = undefined;
    } else if (kind === 'cancel') {
      await act(async () => controls.cancel());
    } else if (kind === 'ok' || kind === 'error') {
      const request = requests.get(id)?.at(attempt);
      if (!request) throw Error(`Missing request ${id} attempt ${attempt}`);
      await act(async () => {
        if (kind === 'ok') request.accept(action[2]);
        else request.fail(new Error(action[2]));
      });
    }
    // Promises settle once and run their own cleanup. Explicit finally in a
    // trace is an observation point. The pure runner tests callback rejection.
    const node = container.querySelector<HTMLElement>('[data-phase]');
    const phase = node?.dataset.phase ?? 'unmounted';
    const value = ['ready', 'error'].includes(phase) ? node!.textContent : null;
    return { phase, value, frames, html: container.innerHTML };
  }
  return { step, signals: (id: string) => requests.get(id)?.map((req) => req.signal.aborted) ?? [] };
}

declare global {
  interface Window {
    viewer: typeof viewer;
    inheritPrevious: () => void;
    invalidateAll: () => void;
    saveHost: () => ReturnType<typeof dehydrate>;
    restoreHost: (state:ReturnType<typeof dehydrate>) => void;
  }
}
window.viewer = viewer;
window.inheritPrevious = () => client.setDefaultOptions({ queries: { placeholderData: keepPreviousData } });
window.invalidateAll = () => { void client.invalidateQueries(); };
window.saveHost = () => dehydrate(client);
window.restoreHost = state => hydrate(client,state);
