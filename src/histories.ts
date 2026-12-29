import { snapshotIdentity, type SnapshotKey } from './snapshot.js';
import type { Checkpoint, Display } from './testing.js';

export type TestAction =
  | { type: 'select'; key: SnapshotKey }
  | { type: 'cancel' | 'refresh' | 'unmount' | 'observe' }
  | { type: 'availability'; state: 'online' | 'offline' | 'revoked' }
  | { type: 'reply'; request: number; outcome: 'wrong-key'; field: keyof SnapshotKey; text: string }
  | { type: 'reply'; request: number; outcome: 'ok' | 'error' | 'wrong-snapshot' | 'wrong-contract' | 'malformed'; text: string };

export type TestStep = Checkpoint<TestAction>;

const blank = (phase: Display['phase']): Display => ({ phase, value: null, error: null });
const ready = (value: string): Display => ({ phase: 'ready', value, error: null });
const failed = (error: string): Display => ({ phase: 'error', error, value: null });
const mismatch = 'The response does not match the requested snapshot. Refresh the selection.';
const incompatible = 'The response is incompatible with this reader. Check the data contract.';

export function fixtureKey(view = 'drawing'): SnapshotKey {
  return {
    view, workspace: 'studio', plant: 'west', entity: view === 'drawing' ? '0007' : view === 'search' ? 'rail' : 'S7',
    revision: 'A', source: 'catalog', snapshot: '9007199254740992', contract: 'parts.v1', accessEpoch: 'team-1',
  };
}

/** Independent expectations for a cached A, a slow B and a new source behind A. */
export function cachedBom(rejectOld = false): TestStep[] {
  const a = fixtureKey();
  const b = { ...a, revision: 'B' };
  const newer = { ...a, snapshot: '9007199254740993' };
  return [
    { event: 'open A', action: { type:'select', key:a }, expected:blank('loading'), starts:1 },
    { event: 'warm A', action: { type:'reply', request:1, outcome:'ok', text:'4' }, expected:ready('4'), starts:1 },
    { event: 'hold B', action: { type:'select', key:b }, expected:blank('loading'), starts:2 },
    { event: 'return to A', action: { type:'select', key:a }, expected:blank('loading'), starts:3 },
    { event: 'receipt +2', action: { type:'select', key:newer }, expected:blank('loading'), starts:4 },
    { event: 'old A', action: { type:'reply', request:3, outcome:'ok', text:'4' }, expected:blank('loading'), starts:4, requireCommit:false },
    { event: 'current A', action: { type:'reply', request:4, outcome:'ok', text:'6' }, expected:ready('6'), starts:4 },
    { event: 'retired B', action: { type:'reply', request:2, outcome:rejectOld?'error':'ok', text:'retired' }, expected:ready('6'), starts:4, requireCommit:false },
  ];
}

type Reply = Exclude<Extract<TestAction, { type: 'reply' }>, {outcome:'wrong-key'}>;

/** A correct request is no guarantee that the response came from that selection. */
export function mismatchedReply(field:keyof SnapshotKey):TestStep[] {
  const key=fixtureKey();
  if(!Object.hasOwn(key,field))throw TypeError('Unknown snapshot field.');
  return [
    {event:'select',action:{type:'select',key},expected:blank('loading'),starts:1},
    {event:'warm',action:{type:'reply',request:1,outcome:'ok',text:'previous'},expected:ready('previous'),starts:1},
    {event:'refresh',action:{type:'refresh'},expected:blank('loading'),starts:2},
    {event:'wrong '+field,action:{type:'reply',request:2,outcome:'wrong-key',field,text:'unrelated'},expected:failed(mismatch),starts:2},
    {event:'retry',action:{type:'refresh'},expected:blank('loading'),starts:3},
    {event:'accepted',action:{type:'reply',request:3,outcome:'ok',text:'current'},expected:ready('current'),starts:3},
  ];
}

export type ConsumerAnswers = Readonly<{
  first: SnapshotKey;
  away: SnapshotKey;
  initial: string;
  updated: string;
}>;

/** Decide when the retired same-key attempt replies, and how it settles. */
export type ConsumerSchedule = Readonly<{
  when: 'pending' | 'settled';
  outcome: 'ok' | 'error';
  currentFailure?: 'wrong-snapshot' | 'error';
}>;

/** Expand independent expected keys and display strings into one controlled history.
 * The success tokens initial, updated and invalid select the host's raw bodies. */
export function consumerHistory({first, away, initial, updated}: ConsumerAnswers,
  {when,outcome,currentFailure='wrong-snapshot'}: ConsumerSchedule={when:'settled',outcome:'ok'},
): TestStep[] {
  if (!['pending','settled'].includes(when) || !['ok','error'].includes(outcome)
    || !['wrong-snapshot','error'].includes(currentFailure)) {
    throw new TypeError('Invalid consumer schedule.');
  }
  if (snapshotIdentity(first) === snapshotIdentity(away) || initial === updated
    || typeof initial !== 'string' || typeof updated !== 'string') {
    throw new TypeError('Use distinct selections and distinct initial and updated text.');
  }
  function change(key: SnapshotKey, field: 'workspace'|'snapshot'|'accessEpoch') {
    const value = key[field] + '-next';
    return {...key, [field]: value === away[field] ? value+'-next' : value};
  }
  const scoped = change(first,'workspace');
  const cut = change(scoped,'snapshot');
  const restored = change(cut,'accessEpoch');
  const loading = blank('loading');
  const revoked = blank('revoked');
  const step = (event:string,action:TestAction,expected:Display,starts:number,requireCommit=true):TestStep =>
    ({event,action,expected,starts,requireCommit});
  const select = (key:SnapshotKey):TestAction => ({type:'select',key});
  const reply = (request:number,text:string,outcome:Reply['outcome']='ok'):Reply =>
    ({type:'reply',request,outcome,text});
  const refresh = {type:'refresh'} as const;
  const current=step('current',reply(4,'updated'),ready(updated),4);
  const retired=(request:number,kind:'ok'|'error',expected:Display,starts:number)=>
    step('retired '+kind,reply(request,kind==='ok'?'initial':'retired',kind),expected,starts,false);
  const previous=retired(2,outcome,when==='pending'?loading:ready(updated),4);
  return [
    step('open',select(first),loading,1),
    step('initial',reply(1,'initial'),ready(initial),1),
    step('refresh first',refresh,loading,2),
    step('switch away',select(away),loading,3),
    step('return',select(first),loading,4),
    ...(when==='pending' ? [previous,current] : [current,previous]),
    step('new workspace',select(scoped),loading,5),
    retired(3,outcome==='ok'?'error':'ok',loading,5),
    step('unsupported body',reply(5,'invalid'),failed(incompatible),5),
    step('retry',refresh,loading,6),
    step('recovered',reply(6,'initial'),ready(initial),6),
    step('same revision, new source cut',select(cut),loading,7),
    currentFailure==='error'
      ? step('current failure',reply(7,'Service unavailable','error'),failed('Service unavailable'),7)
      : step('wrong cut',reply(7,'updated','wrong-snapshot'),failed(mismatch),7),
    step('retry cut',refresh,loading,8),
    step('revoke',{type:'availability',state:'revoked'},revoked,8),
    step('denied delivery',reply(8,'initial'),revoked,8,false),
    step('new access epoch',select(restored),revoked,8),
    step('restore',{type:'availability',state:'online'},loading,9),
    step('cancel',{type:'cancel'},blank('idle'),9),
    step('cancelled failure',reply(9,'cancelled','error'),blank('idle'),9,false),
    step('resume',refresh,loading,10),
    step('pause',{type:'availability',state:'offline'},blank('paused'),10),
    step('interrupted delivery',reply(10,'initial'),blank('paused'),10,false),
    step('reconnect',{type:'availability',state:'online'},loading,11),
    step('reconnected',reply(11,'updated'),ready(updated),11),
  ];
}

/** A deterministic schedule. Every request receives a single delivery, even after abort.
 * The oracle tracks the last permitted loader ordinal, independently of React or the reducer. */
export function adversarialHistory(seed: number): TestStep[] {
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) throw new RangeError('Use a uint32 seed.');
  let state = seed;
  function choose(n: number) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor(state / 4294967296 * n);
  }

  const view = ['drawing', 'search', 'supplier-history'][seed % 3]!;
  const a = fixtureKey(view);
  const change = (index: number) => {
    const field = (['workspace','plant','entity','revision','snapshot','source','contract','accessEpoch','view'] as const)[index]!;
    return { ...a, [field]: a[field] + '-next' };
  };
  const steps: TestStep[] = [];
  const pending: number[] = [];
  let starts = 0;
  let active: number | undefined;
  let display = blank('idle');
  function push(action: TestAction, event: string, requireCommit = true) {
    steps.push({ event, action, expected: display, starts, requireCommit });
  }
  function begin(action: TestAction, event: string) {
    active = ++starts;
    pending.push(active);
    display = blank('loading');
    push(action, event);
  }
  function retire(action: TestAction, phase: Display['phase']) {
    active = undefined;
    display = blank(phase);
    push(action, phase, phase !== 'unmounted');
  }
  function deliver(request: number, outcome: Reply['outcome']) {
    const index = pending.indexOf(request);
    if (index < 0) throw new Error('A promise can only settle once.');
    pending.splice(index, 1);
    const current = request === active;
    const text = outcome === 'ok' && choose(12) === 0 ? '' : `${outcome}-${request}`;
    if (current) {
      active = undefined;
      display = outcome === 'ok' ? ready(text)
        : outcome === 'error' ? failed(text)
        : failed(outcome === 'malformed' ? incompatible : mismatch);
    }
    push({ type:'reply', request, outcome, text }, `${current ? 'current' : 'retired'} ${outcome} #${request}`, current);
  }
  const select = (key: SnapshotKey) => begin({type:'select', key}, 'select ' + key.view);
  const refresh = () => begin({type:'refresh'}, 'refresh');
  const settleOld = () => deliver(pending[choose(pending.length)]!, choose(2) ? 'error' : 'ok');
  select(a);
  if (choose(2)) deliver(1, choose(3) ? 'ok' : 'error');
  select(change(choose(9)));
  select(a);
  if (choose(2)) refresh();
  if (choose(2)) deliver(2, choose(2) ? 'ok' : 'error');
  switch (choose(6)) {
    case 0: retire({type:'cancel'},'idle'); break;
    case 1: retire({type:'unmount'},'unmounted'); break;
    case 2: retire({type:'availability',state:'offline'},'paused'); break;
    case 3: retire({type:'availability',state:'revoked'},'revoked'); break;
    case 4: select(change(choose(9))); break;
    case 5: refresh(); break;
  }
  if (!active) {
    if (choose(2)) settleOld();
    if (display.phase === 'unmounted') select(a);
    else if (display.phase === 'idle') refresh();
    else begin({type:'availability',state:'online'},'restore');
  }
  const outcomes = ['ok','ok','error','wrong-snapshot','wrong-contract','malformed'] as const;
  const current = starts;
  while (pending.length) {
    const id = pending[choose(pending.length)]!;
    if (id === current) deliver(id, outcomes[choose(outcomes.length)]!);
    else deliver(id, choose(2) ? 'ok' : 'error');
  }
  if (display.phase === 'error') {
    refresh();
    deliver(starts, 'ok');
  }
  if (choose(3) === 0) retire({type:'cancel'},'idle');
  return steps;
}
