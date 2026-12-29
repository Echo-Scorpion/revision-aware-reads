import { useLayoutEffect, useState, version } from 'react';
import { flushSync } from 'react-dom';
import { useSnapshotRead } from '../src/use-revision-read.js';
import { useQuerySnapshotRead } from '../src/query.js';
import { adversarialHistory, cachedBom, fixtureKey, mismatchedReply, type TestStep } from '../src/testing.js';
import type { SnapshotEnvelope, SnapshotKey } from '../src/snapshot.js';
import { replayReact, type TestHook } from '../src/testing-react.js';
import { accessChange, compatibility, orderedReturn } from './peer-cases.js';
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
