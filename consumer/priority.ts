import {createElement, startTransition, useLayoutEffect, useState} from 'react';
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import type {SnapshotOptions, SnapshotRead} from 'revision-aware-reads';
import {fixtureKey} from 'revision-aware-reads/testing';

type Reader=(options:SnapshotOptions<string>)=>SnapshotRead<string>;
type Scenario={
  initial:'ready'|'error'|'loading';
  deferred:'refresh'|'cancel';
  change:'supplier'|'access'|'connection';
  cancelReturn?:'ok'|'error';
};
type Capture={key:string;generation:number;phase:string;text:string};

const frame=()=>new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));

/** A low priority action is queued just before two committed urgent changes.
 * The first intent must remain retired even if a state update is replayed. */
export async function race(useRead:Reader,{initial,deferred,change,cancelReturn}:Scenario){
  const host=document.body.appendChild(document.createElement('section'));
  const root=createRoot(host);
  const first=fixtureKey('supplier-history');
  const commits:Capture[]=[];
  const starts:string[]=[];
  const requests:{signal:AbortSignal;release:(text:string)=>void;fail:()=>void}[]=[];
  let controls!:SnapshotRead<string>;
  let setAway!:(away:boolean)=>void;
  let mark!:()=>void;
  let drained=false;
  function Host(){
    const [away,set]=useState(false);
    const [done,finish]=useState(false);
    const read=useRead({
      key:away && change==='supplier' ? {...first,entity:'S8'} : first,
      access:away && change==='access'?'revoked':'granted',
      online:!away || change!=='connection',decode:String,
      load:(key,signal)=>new Promise((resolve,reject)=>{
        starts.push(key.entity);
        requests.push({signal,release:data=>resolve({key,data}),fail:()=>reject(Error('old error'))});
      }),
    });
    useLayoutEffect(()=>{
      controls=read;
      setAway=set;
      mark=()=>finish(true);
      drained=done;
      commits.push({key:read.key.entity,generation:read.generation,phase:read.phase,text:host.textContent!});
    });
    return createElement('output',null,read.value??read.error);
  }
  async function until(predicate:()=>boolean){
    const start=performance.now();
    while(!predicate() && performance.now()-start<3000)await frame();
  }
  try{
    flushSync(()=>root.render(createElement(Host)));
    if(initial==='ready')requests[0]!.release('old value');
    if(initial==='error')requests[0]!.fail();
    await until(()=>controls.phase===initial);
    const before=commits.at(-1)!;
    const index=commits.length;
    startTransition(()=>{controls[deferred]();mark()});
    flushSync(()=>setAway(true));
    flushSync(()=>setAway(false));
    const immediate=commits.slice(index);
    if(cancelReturn){
      flushSync(()=>controls.cancel());
      if(cancelReturn==='ok')requests.at(-1)!.release('cancelled value');
      else requests.at(-1)!.fail();
    }
    if(initial==='loading')requests[0]!.release('retired value');
    await until(()=>drained);
    const samples=[];
    for(let n=0;n<2;n++){
      await frame();
      samples.push({phase:controls.phase,text:host.textContent});
    }
    const pending=commits.slice(index);
    const signals=requests.map(r=>r.signal.aborted);
    if(!cancelReturn){
      requests.at(-1)!.release('current');
      await until(()=>controls.phase==='ready' && controls.value==='current');
    }
    await frame();
    return {before,immediate,pending,starts,signals,drained,samples,
      after:commits.slice(index+pending.length)};
  } finally {
    root.unmount();
    host.remove();
  }
}

export async function checkPriority(useRead:Reader) {
  let cases=0,starts=0,samples=0;
  for(const initial of ['ready','error','loading'] as const) {
    for(const deferred of ['refresh','cancel'] as const) {
      for(const change of ['supplier','access','connection'] as const) {
        const scenario={initial,deferred,change};
        const result=await race(useRead,scenario);
        const {before,immediate,pending,signals,after}=result;
        const supplier=change==='supplier';
        const middle=supplier ? 'loading' : change==='access' ? 'revoked' : 'paused';
        const old=initial==='ready' ? 'old value' : initial==='error' ? 'old error' : '';
        const expected=supplier ? ['S7','S8','S7'] : ['S7','S7'];
        const current=(row:Capture)=>row.key==='S7' && row.generation===3;
        const loading=(row:Capture)=>current(row) && row.phase==='loading' && !row.text;
        const away=immediate[0];
        if(!result.drained || before.generation!==1 || before.phase!==initial || before.text!==old ||
            !away || away.generation!==2 || away.key!==(supplier?'S8':'S7') || away.phase!==middle ||
            away.text || immediate.length<2 || !pending.slice(1).every(loading) ||
            !result.samples.every(row=>row.phase==='loading' && row.text==='') ||
            !after.length || !after.every(row=>current(row) && row.phase==='ready' && row.text==='current') ||
            JSON.stringify(result.starts)!==JSON.stringify(expected) || signals.at(-1) ||
            (initial==='loading' && !signals[0]) || (supplier && !signals[1])) {
          throw Error(JSON.stringify({scenario,result}));
        }
        cases++;
        starts+=result.starts.length;
        samples+=result.samples.length;
      }
    }
  }
  // Cancel generation 3 before the old transition drains. Neither that
  // transition nor any promise still in flight may revive this viewer.
  for(const deferred of ['refresh','cancel'] as const){
    for(const cancelReturn of ['ok','error'] as const){
      const scenario={initial:'loading',change:'supplier',deferred,cancelReturn} as const;
      const result=await race(useRead,scenario);
      const {immediate,pending,signals,after}=result;
      const idle=(row:Capture)=>row.key==='S7' && row.phase==='idle' && row.generation===4 && !row.text;
      if(!result.drained || result.starts.join(',')!=='S7,S8,S7' || !signals.every(Boolean) ||
          immediate.length!==2 || immediate.some((row,i)=>row.key!==(i?'S7':'S8') ||
            row.phase!=='loading' || row.generation!==i+2 || row.text) ||
          pending.length<3 || !pending.slice(2).every(idle) || !after.every(idle) ||
          !result.samples.every(row=>row.phase==='idle' && row.text==='')){
        throw Error(JSON.stringify({scenario,result}));
      }
      cases++;
      starts+=result.starts.length;
      samples+=result.samples.length;
    }
  }
  return {cases,starts,samples};
}
