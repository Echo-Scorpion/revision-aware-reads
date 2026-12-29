import {act, startTransition, Suspense, useLayoutEffect} from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClient, QueryClientProvider, IsRestoringProvider, dehydrate, hydrate, keepPreviousData, notifyManager} from '@tanstack/react-query';
import {useSnapshotRead, type SnapshotRead, type SnapshotKey} from '../src/use-revision-read.js';
import {useQuerySnapshotRead} from '../src/query.js';
import {fixtureKey} from '../src/testing.js';

Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});
notifyManager.setScheduler(queueMicrotask);

type Request = {signal:AbortSignal; succeed:(text:string)=>void; fail:(text:string)=>void};

async function exerciseIsolation(arm:'effect'|'query') {
  const useRead = arm === 'effect' ? useSnapshotRead : useQuerySnapshotRead;
  const saved = new QueryClient();
  saved.setQueryData(['strict-read','1'],'persisted');
  const client = new QueryClient();
  hydrate(client,dehydrate(saved));
  saved.clear();

  // A normal shared search can use the cache. Even the exact strict keys below
  // must stay outside a viewer, including the second generation on refresh.
  let sharedStarts = 0;
  const search = {
    queryKey:['search','rail'],staleTime:Infinity,
    queryFn:async () => { sharedStarts++; return 'warm search'; },
  };
  await client.prefetchQuery(search);
  const prefetched = await client.fetchQuery(search);
  await client.prefetchQuery({queryKey:['strict-read','2'],queryFn:async ()=>'prefetched'});
  const restored = ['1','2'].map(id => client.getQueryData(['strict-read',id]));
  client.setDefaultOptions({queries:{
    initialData:'inherited',placeholderData:keepPreviousData,retry:3,staleTime:Infinity,
  }});

  const host = document.body.appendChild(document.createElement('section'));
  const root=createRoot(host);
  const requests: Request[]=[];
  const leaked: string[]=[];
  const controls: SnapshotRead<string>[]=[];
  const base=fixtureKey('supplier-history');
  function load(key:SnapshotKey, signal:AbortSignal) {
    return new Promise((resolve,reject) => requests.push({
      signal, succeed:data=>resolve({key,data}), fail:text=>reject(Error(text)),
    }));
  }
  function Viewer({slot,selection}:{slot:number;selection:SnapshotKey}) {
    const read = useRead({
      key:selection,access:'granted',load,decode:data=>{
        if(typeof data!=='string') throw new TypeError();
        return data;
      },
    });
    useLayoutEffect(() => {
      controls[slot]=read;
      if (read.value && ['inherited','persisted','prefetched','retired'].includes(read.value)) leaked.push(read.value);
    });
    return <output data-phase={read.phase}>{read.value ?? read.error}</output>;
  }
  const render = (selection:SnapshotKey) => act(async ()=>root.render(
    <QueryClientProvider client={client}>
      <Viewer slot={0} selection={base} />
      <Viewer slot={1} selection={selection} />
    </QueryClientProvider>));
  const second = () => {
    const element=host.querySelectorAll('output')[1]!;
    return [element.dataset.phase, element.textContent || null];
  };
  try {
    await render(base);
    const initial = controls.map(x=>x.phase);
    const firstStarts = requests.length;
    const stale = controls[1]!;
    await act(async ()=>controls[0]!.cancel());
    const aborts = requests.map(x=>x.signal.aborted);
    await act(async ()=>requests[0]!.succeed('retired'));
    await act(async ()=>requests[1]!.succeed('second'));
    const newer = second();
    await act(async ()=>controls[1]!.refresh());
    const refresh = second();
    await act(async ()=>requests[2]!.fail('current failure'));
    const failed = second();
    await render({...base,workspace:'lab'});
    const scope = second();
    await render({...base,workspace:'lab',entity:'S8'});
    await act(async ()=>requests[4]!.succeed('lab'));
    await act(async ()=>requests[3]!.fail('retired'));
    const final = second();
    await act(async ()=>{ stale.cancel(); stale.refresh(); });
    const staleControls = second();
    await act(async ()=>{await client.invalidateQueries();});
    const afterInvalidation=second();
    return {prefetched,sharedStarts,restored,initial,firstStarts,totalStarts:requests.length,
      aborts,newer,refresh,failed,scope,final,staleControls,afterInvalidation,leaked};
  } finally {
    await act(async ()=>root.unmount());
    host.remove();
    client.clear();
  }
}
declare global {
  interface Window {
    exerciseIsolation: typeof exerciseIsolation;
    interruptSwitch: typeof interruptSwitch;
    exerciseRestoration: typeof exerciseRestoration;
    unusualRejection: typeof unusualRejection;
    batchReadEvents: typeof batchReadEvents;
  }
}
window.exerciseIsolation = exerciseIsolation;

async function interruptSwitch(arm:'effect'|'query') {
  const useRead=arm==='effect' ? useSnapshotRead : useQuerySnapshotRead;
  const host=document.body.appendChild(document.createElement('section'));
  const root=createRoot(host);
  const key=fixtureKey();
  const requests: Request[]=[];
  const starts:string[]=[];
  const commits:{owner:string;shown:string}[]=[];
  let suspended=0;
  let blocked=true;
  let release!:()=>void;
  let control!:SnapshotRead<string>;
  const barrier=new Promise<void>(resolve=>{release=resolve;});
  const shown=()=>host.textContent!.trim();
  const label=(key:SnapshotKey)=>key.workspace+'/'+key.revision;
  function Screen({selection}:{selection:SnapshotKey}) {
    const read=useRead({key:selection,access:'granted',decode:x=>String(x),
      load:(requested,signal)=>new Promise((resolve,reject)=>{
        starts.push(label(requested));
        requests.push({signal,succeed:data=>resolve({key:requested,data}),fail:msg=>reject(Error(msg))});
      })});
    useLayoutEffect(()=>{
      control=read;
      commits.push({owner:label(selection),shown:shown()});
    });
    if (selection.revision==='B' && blocked) {
      suspended++;
      throw barrier;
    }
    return <output>{label(selection)} {read.phase} {read.value ?? read.error}</output>;
  }
  const render=(selection:SnapshotKey)=>root.render(
    <Suspense fallback="waiting"><Screen selection={selection} /></Suspense>);
  try {
    await act(async ()=>render(key));
    await act(async ()=>requests[0]!.succeed('initial'));
    await act(async ()=>control.refresh());
    await act(async ()=>startTransition(()=>render({...key,revision:'B'})));
    await act(async ()=>render({...key,workspace:'lab'}));
    const priorAbort=requests[1]!.signal.aborted;
    const pending=shown();
    await act(async ()=>requests[1]!.fail('retired'));
    const afterError=shown();
    await act(async ()=>requests[2]!.succeed('new'));
    await act(async ()=>{blocked=false;release();});
    return {suspended,starts,commits,priorAbort,pending,afterError,afterRelease:shown()};
  } finally {
    await act(async ()=>root.unmount());
    host.remove();
  }
}
window.interruptSwitch=interruptSwitch;

async function exerciseRestoration(arm:'effect'|'query') {
  const useRead = arm==='effect' ? useSnapshotRead : useQuerySnapshotRead;
  const host=document.body.appendChild(document.createElement('section'));
  const root=createRoot(host);
  const starts:string[]=[];
  const requests: Request[]=[];
  function Viewer({revision}:{revision:string}) {
    const read=useRead({key:{...fixtureKey(),revision},access:'granted',decode:String,
      load:(key,signal)=>new Promise((resolve,reject)=>{
        starts.push(key.revision);
        requests.push({signal,succeed:data=>resolve({key,data}),fail:msg=>reject(Error(msg))});
      })});
    return <output>{read.phase} {read.value ?? read.error}</output>;
  }
  const render=(revision:string, restoring:boolean)=>act(async()=>root.render(
    <IsRestoringProvider value={restoring}><Viewer revision={revision} /></IsRestoringProvider>));
  try {
    await render('A',true);
    const first=[...starts];
    await render('B',true);
    const second=[...starts];
    const retired=requests[0]?.signal.aborted;
    await act(async()=>requests[1]?.succeed('new'));
    const during=host.textContent;
    await render('B',false);
    await act(async()=>requests[0]?.fail('old'));
    return {first,second,retired,during,after:host.textContent,starts};
  } finally {
    await act(async()=>root.unmount());
    host.remove();
  }
}
window.exerciseRestoration=exerciseRestoration;

async function unusualRejection(arm:'effect'|'query') {
  const useRead = arm==='effect' ? useSnapshotRead : useQuerySnapshotRead;
  const host=document.body.appendChild(document.createElement('section'));
  const root=createRoot(host);
  const reasons=[Object.create(null), {toString:'offline'},
    Object.defineProperty(Error(), 'message', {get(){throw TypeError();}})];
  let count=0;
  let active!:SnapshotRead<string>;
  function Viewer() {
    const read=useRead({key:fixtureKey(),access:'granted',decode:String,
      load:async key=>{
        const index=count++;
        if(index<reasons.length) throw reasons[index];
        return {key,data:'retried'};
      }});
    useLayoutEffect(()=>{active=read;});
    return <output>{read.phase} {read.value ?? read.error}</output>;
  }
  try {
    await act(async()=>root.render(<Viewer />));
    const displays=[host.textContent];
    for(let i=0; i<reasons.length; i++){
      await act(async()=>active.refresh());
      displays.push(host.textContent);
    }
    return {count,displays};
  } finally {
    await act(async()=>root.unmount());
    host.remove();
  }
}
window.unusualRejection=unusualRejection;

// Keep the act scope open across a frame. All promise continuations can
// enqueue their updates, while React still holds the batch for inspection.
async function batchReadEvents(arm:'effect'|'query') {
  const useRead=arm==='effect' ? useSnapshotRead : useQuerySnapshotRead;
  const results=[];
  for (const command of ['refresh','cancel'] as const) {
    for (const order of ['control-first','reply-first']) {
      for (const outcome of ['ok','error']) {
        const host=document.body.appendChild(document.createElement('section'));
        const root=createRoot(host);
        const requests: Request[]=[];
        const commits:string[]=[];
        let live!:SnapshotRead<string>;
        function Viewer(){
          const read=useRead({key:fixtureKey(),access:'granted',decode:String,
            load:(key,signal)=>new Promise((resolve,reject)=>{
              requests.push({signal,succeed:data=>resolve({key,data}),fail:msg=>reject(Error(msg))});
            })});
          useLayoutEffect(()=>{
            live=read;
            commits.push(host.textContent!);
          });
          return <output>{read.generation} {read.phase}{read.value ?? read.error}</output>;
        }
        try{
          await act(async()=>root.render(<Viewer/>));
          const first=live;
          let buffered=false;
          await act(async()=>{
            if(order==='control-first') first[command]();
            if(outcome==='ok') requests[0]!.succeed('retired');
            else requests[0]!.fail('retired');
            await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
            buffered=commits.length===1 && first===live;
            if(order==='reply-first') first[command]();
          });
          const after=host.textContent;
          if(command==='refresh') await act(async()=>requests[1]?.succeed('current'));
          results.push({command,order,outcome,buffered,after,commits:[...commits],
            starts:requests.length,final:host.textContent});
        } finally {
          await act(async()=>root.unmount());
          host.remove();
        }
      }
    }
  }
  return results;
}
window.batchReadEvents=batchReadEvents;
