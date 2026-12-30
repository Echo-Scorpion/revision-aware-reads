import { useLayoutEffect, useState, version } from 'react';
import { flushSync } from 'react-dom';
import { useSnapshotRead } from '../src/use-revision-read.js';
import { useQuerySnapshotRead } from '../src/query.js';
import { adversarialHistory, cachedBom, fixtureKey, mismatchedReply, replay, type TestStep } from '../src/testing.js';
import type { SnapshotEnvelope, SnapshotKey } from '../src/snapshot.js';
import { createReadDriver, replayReact, type TestHook } from '../src/testing-react.js';
import { accessChange, compatibility, orderedReturn, quoteComparison } from './peer-cases.js';
import { consumerChecks } from './consumer-cases.js';
import { checkPriority } from '../consumer/priority.js';

const hooks = { effect: useSnapshotRead, query: useQuerySnapshotRead } satisfies Record<string, TestHook>;
type Arm = keyof typeof hooks;

function latencyHistory(n: number): TestStep[] {
  const steps: TestStep[] = [];
  for (let i = 1; i <= n; i++) {
    const value = String(i);
    steps.push({
      event: 'open ' + value, starts: i, expected:{phase:'loading',value:null,error:null},
      action: {type:'select', key: {...fixtureKey(), snapshot:value}},
    }, {
      event: 'release ' + value, starts:i, expected:{phase:'ready', value, error:null},
      action: {type:'reply', request:i, outcome:'ok', text:value},
    });
  }
  return steps;
}

async function run(arm: Arm, steps: TestStep[], name: string) {
  const report = await replayReact(hooks[arm], steps);
  if (!report.timingAllowed) throw new Error(JSON.stringify({arm,name,report,steps}));
  const expected = steps.filter(step => step.action.type === 'reply' &&
    step.requireCommit !== false && step.action.outcome === 'ok').length;
  if (report.responseMs.length !== expected) throw new Error(arm + ' missing release ' + name);
  return report;
}

const proof = {
  version,
  priority:(arm:Arm)=>checkPriority(hooks[arm]),
  quotes:(arm:Arm)=>quoteComparison(hooks[arm]),
  async observerChecks() {
    const host = document.body.appendChild(document.createElement('section'));
    const driver = createReadDriver(useSnapshotRead,host);
    const failure = async (work:()=>Promise<unknown>) => {
      try { await work(); } catch (error) { return (error as Error).message; }
      throw new Error('Expected an observer failure.');
    };
    try {
      const absent = await failure(()=>driver.observeDuring(async()=>{}));
      await driver.perform({type:'select',key:fixtureKey()});
      const overlap = await failure(()=>driver.observeDuring(()=>driver.perform({type:'cancel'})));
      const rejected = await failure(()=>driver.observeDuring(async()=>{throw Error('interrupted');}));
      const next = await driver.observeDuring(async()=>{});
      return {absent,overlap,rejected,phase:next.current.phase,starts:next.starts,sampled:next.frames.length>0};
    } finally {
      driver.dispose();
      host.remove();
    }
  },
  async postEventControl() {
    let replaceDraft: (value:string) => void;
    let queued: number | undefined;
    const useDraft: TestHook = options => {
      const read = useSnapshotRead(options);
      const [leak,setLeak] = useState<string>();
      useLayoutEffect(() => { replaceDraft = setLeak; }, []);
      return read.phase === 'ready' && leak !== undefined ? {...read,value:leak} : read;
    };
    const host = document.body.appendChild(document.createElement('section'));
    const driver = createReadDriver(useDraft,host);
    const key = {...fixtureKey('supplier-quote'),source:'drafts'};
    const pinned = {phase:'ready',value:'saved draft',error:null} as const;
    const steps: TestStep[] = [
      {event:'open',action:{type:'select',key},expected:{phase:'loading',value:null,error:null},starts:1},
      {event:'saved',action:{type:'reply',request:1,outcome:'ok',text:pinned.value},expected:pinned,starts:1},
      {event:'compare',action:{type:'observe'},expected:pinned,starts:1,requireCommit:false},
    ];
    let samples: (string | null)[] = [];
    try {
      const report = await replay(steps, async action => {
        if (action.type !== 'observe') return driver.perform(action);
        const seen = await driver.observeDuring(async () => {
          await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
          queued = requestAnimationFrame(() => flushSync(() => replaceDraft('live offer')));
        });
        samples = seen.frames.map(frame => frame.value);
        return seen;
      });
      return {report,samples};
    } finally {
      if (queued !== undefined) cancelAnimationFrame(queued);
      driver.dispose();
      host.remove();
    }
  },
  async mixedQuoteControl() {
    const useMixed:TestHook = options => {
      const result = useSnapshotRead(options);
      // Simulate a screen reusing the draft's payment terms after a new offer.
      return result.phase === 'ready'
        ? {...result,value:result.value.replace(/ · .+$/, ' · Net 30')}
        : result;
    };
    return (await quoteComparison(useMixed)).compared;
  },
  async draftLeakControl() {
    let replaceDraft: ((text:string)=>void) | undefined;
    let injected=false, repaired=false;
    const useLeaking:TestHook = options => {
      const [leak,setLeak] = useState<string>();
      const read = useSnapshotRead(options);
      useLayoutEffect(() => {
        if (options.key.source === 'drafts') {
          replaceDraft = setLeak;
          if (leak !== undefined) setLeak(undefined);
          else if (injected && read.value === '9.00 USD per 1 · Net 30') repaired=true;
        } else if (!injected && options.key.snapshot === '42' && read.phase === 'ready') {
          injected=true;
          replaceDraft!(read.value);
        }
      });
      return read.phase === 'ready' && leak !== undefined ? {...read,value:leak} : read;
    };
    const {stored} = await quoteComparison(useLeaking);
    return {stored,injected,repaired};
  },
  consumerChecks,
  async deferredControl() {
    const useDelayed:TestHook=options=>{
      const [leaked,set]=useState(false);
      const read=useSnapshotRead({...options,async load(key,signal){
        const reply=await options.load(key,signal);
        if(key.revision==='B' && signal.aborted){
          requestAnimationFrame(()=>flushSync(()=>set(true)));
        }
        return reply;
      }});
      return leaked && read.phase==='ready' ? {...read,value:'4'} : read;
    };
    return replayReact(useDelayed,cachedBom());
  },
  async labelControl(arm:Arm) {
    const useRead=hooks[arm];
    const wrong:TestHook=options=>{
      const result=useRead(options);
      return result.phase==='ready' && result.value==='6'
        ? {...result,key:{...result.key,workspace:'elsewhere'}} : result;
    };
    return replayReact(wrong,cachedBom());
  },
  async requestControls() {
    const original = fixtureKey();
    const fields = Object.keys(original) as (keyof typeof original)[];
    return Promise.all(fields.map(async field => {
      // Both the reader and response agree with one another, but disagree with the selection.
      const wrong: TestHook = options => ({
        ...useSnapshotRead({...options, key:{...options.key,[field]:'misrouted'}}),
        key:options.key,
      });
      return {field, expected:original[field], report:await replayReact(wrong, cachedBom())};
    }));
  },
  async echoChecks(arm:Arm) {
    const useRead=hooks[arm];
    const maskEcho:TestHook=options=>useRead({...options,async load(key,signal){
      const raw=await options.load(key,signal) as SnapshotEnvelope;
      // Copying the requested key over the service's echo hides every mismatch.
      return {...raw,key};
    }});
    const fields=Object.keys(fixtureKey()) as (keyof SnapshotKey)[];
    return Promise.all(fields.map(async field=>{
      const steps=mismatchedReply(field);
      const report=await run(arm,steps,'wrong '+field);
      const masked=await replayReact(maskEcho,steps);
      return {field,report,masked};
    }));
  },
  async coordinated(arm: Arm) {
    return {
      closed:await compatibility(hooks[arm],true),
      zero:await compatibility(hooks[arm],false),
      ordered:await orderedReturn(hooks[arm]),
      access:await accessChange(hooks[arm]),
    };
  },
  async legacy(arm: Arm, cases: Array<{name:string;steps:TestStep[]}>) {
    const results = await Promise.all(cases.map(({name,steps}) => run(arm,steps,name)));
    return results.map(({checked,commits,frames,starts}) => ({checked,commits,frames,starts}));
  },
  async control() {
    // The transport and decoder agree. Only the UI introduces the wrong quantity.
    const useDisplayBug: TestHook = options => {
      const read = useSnapshotRead(options);
      const [corrected,correct] = useState(false);
      const faulty = !corrected && read.phase === 'ready' && read.value === '6';
      useLayoutEffect(() => { if (faulty) correct(true); },[faulty]);
      return faulty ? {...read,value:'4'} : read;
    };
    return replayReact(useDisplayBug, cachedBom());
  },
  async batch(arm: Arm, seeds: number[]) {
    return Promise.all(seeds.map(async seed => {
      const steps = seed < 0 ? cachedBom(seed === -2) : adversarialHistory(seed);
      const {checked, commits, frames, starts} = await run(arm, steps, 'seed ' + seed);
      return {seed, checked, commits, frames, starts};
    }));
  },
  async measure(arm: Arm, n: number) {
    return (await run(arm, latencyHistory(n), 'latency')).responseMs;
  },
};
Object.assign(window, { proof });
