import {useLayoutEffect, useRef, useState} from 'react';
import {flushSync} from 'react-dom';
import {useSnapshotRead, type SnapshotRead} from '../src/use-revision-read.js';
import {useQuerySnapshotRead} from '../src/query.js';
import {snapshotIdentity, type SnapshotEnvelope} from '../src/snapshot.js';
import {fixtureKey, type ConsumerSchedule} from '../src/testing.js';
import {replayConsumer, type ConsumerExample, type ConsumerInput} from '../src/testing-react.js';

type Filter = {
  kind:'supplier-history'; supplier:string; part:string; days:string;
  dates?:readonly [string,string]; lot?:string; version:'v2';
};
type AppRead = (input:ConsumerInput<Filter>) => SnapshotRead<string>;

// A minimal application mapping. A missing lot and a specified empty lot
// are different requests. A missing clearance field is never "Pending".
function decodeShipment(raw:unknown) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)
    || !Object.hasOwn(raw,'quantity') || !('quantity' in raw) || typeof raw.quantity !== 'string'
    || !Object.hasOwn(raw,'clearedOn') || !('clearedOn' in raw)
    || !(raw.clearedOn === null || typeof raw.clearedOn === 'string')) throw new TypeError();
  return raw.quantity + ' · ' + (raw.clearedOn ?? 'Pending');
}

function supplierReader(useRead:typeof useSnapshotRead):AppRead {
  return function useSupplier({context,filter,...transport}) {
    const {kind, supplier, part, dates, days, lot, version} = filter;
    const entity = JSON.stringify([supplier, part, dates ?? days, ...(lot === undefined ? [] : [lot])]);
    const key = {...context, view:kind, entity, contract:kind+'.'+version};
    return useRead({...transport, key, decode:decodeShipment});
  };
}

// The keys are written as wire literals independently of either reader's mapping.
const base = {...fixtureKey('supplier-history'),contract:'supplier-history.v2'};
const receipt:ConsumerExample<Filter> = {
  first:{
    key:{...base,entity:'["S7","0007","30",""]'},
    filter:{kind:'supplier-history',supplier:'S7',part:'0007',days:'30',lot:'',version:'v2'},
  },
  away:{
    key:{...base,entity:'["S7","0007",["2026-12-01","2026-12-28"],"007"]'},
    filter:{kind:'supplier-history',supplier:'S7',part:'0007',days:'30',lot:'007',version:'v2',
      dates:['2026-12-01','2026-12-28']},
  },
  initial:{body:{quantity:'8.00',clearedOn:null},text:'8.00 · Pending'},
  updated:{body:{quantity:'0',clearedOn:'2026-12-27'},text:'0 · 2026-12-27'},
  invalid:{quantity:'8.00'},
};

export async function consumerChecks(arm:'effect'|'query') {
  const useApp = supplierReader(arm === 'effect' ? useSnapshotRead : useQuerySnapshotRead);
  const omit:AppRead = input => {
    if(input.filter.kind!=='supplier-history') throw TypeError();
    const {lot,...rest}=input.filter;
    return useApp({...input,filter:lot==='' ? rest : input.filter});
  };
  const coerce:AppRead = input => {
    const f=input.filter;
    return useApp({...input,filter:f.kind==='supplier-history' && f.lot
      ? {...f,lot:String(Number(f.lot))} : f});
  };
  const ignoreDates:AppRead = input => {
    if(input.filter.kind!=='supplier-history') throw TypeError();
    const {dates,...filter}=input.filter;
    return useApp({...input,filter});
  };
  const allowMissing:AppRead = input => useApp({...input,async load(key,signal) {
    const raw=await input.load(key,signal) as {key:unknown;data:object};
    return {...raw,data:{clearedOn:null,...raw.data}};
  }});
  const alwaysPending:AppRead = input => {
    const result=useApp(input);
    return result.phase==='ready' ? {...result,value:result.value.replace('2026-12-27','Pending')} : result;
  };
  const schedules: ConsumerSchedule[] = [
    {when:'settled',outcome:'ok'}, {when:'settled',outcome:'error',currentFailure:'error'},
    {when:'pending',outcome:'ok',currentFailure:'error'}, {when:'pending',outcome:'error'},
  ];
  const keyOnly:AppRead = input => {
    const active=useRef('');
    const [leak,set]=useState<{phase:'ready';value:string;error:null}|{phase:'error';error:string;value:null}>();
    const read=useApp({...input,async load(key,signal){
      // A realistic faulty guard compares all key fields but has no generation.
      const sameRetired=()=>signal.aborted && active.current===snapshotIdentity(key);
      try {
        const raw=await input.load(key,signal) as SnapshotEnvelope;
        if(sameRetired()) {
          const row=raw.data as {quantity:string;clearedOn:string|null};
          flushSync(()=>set({phase:'ready',value:row.quantity+' · '+(row.clearedOn??'Pending'),error:null}));
        }
        return raw;
      } catch(reason){
        if(sameRetired()) flushSync(()=>set({phase:'error',value:null,error:(reason as Error).message}));
        throw reason;
      }
    }});
    useLayoutEffect(()=>{active.current=snapshotIdentity(read.key)});
    return leak ? {...read,...leak} : read;
  };
  const faults=await Promise.all([omit,coerce,ignoreDates,allowMissing,alwaysPending]
    .map(hook=>replayConsumer(hook,receipt)));
  const consumers=await Promise.all(schedules.map(s=>replayConsumer(useApp,receipt,s)));
  const generations=await Promise.all(schedules.map(s=>replayConsumer(keyOnly,receipt,s)));
  let created=0;
  const inherited={...receipt,invalid:()=>{
    created++;
    return Object.assign(Object.create({clearedOn:null}),{quantity:'8.00'});
  }};
  const acceptInherited:AppRead=input=>useApp({...input,async load(key,signal){
    const raw=await input.load(key,signal) as SnapshotEnvelope;
    const data=raw.data as {quantity:string;clearedOn?:unknown};
    return 'clearedOn' in data ? {...raw,data:{...data,clearedOn:data.clearedOn}} : raw;
  }});
  consumers.push(await replayConsumer(useApp,inherited));
  faults.push(await replayConsumer(acceptInherited,inherited));
  for(const invalid of [()=>{throw Error('factory failed')},async()=>({})]){
    try {
      await replayConsumer(useApp,{...receipt,invalid});
      throw Error('Fixture error was counted as a consumer result');
    } catch(reason) {
      if(!(reason instanceof Error) || !/factory failed|synchronous invalid/.test(reason.message)) throw reason;
    }
  }
  return {consumers,faults,generations,created};
}
