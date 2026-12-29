import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as kit from '../dist/testing.js';
const wait = { phase:'loading', value:null, error:null };
const correct = { phase:'ready', value:'new', error:null };
const other = { phase:'ready', value:'old', error:null };
const steps = [
  {event:'switch', action:'west to east', expected:wait, starts:1},
  {event:'return', action:'return east', expected:correct, starts:1},
];
const observe = (state) => ({commits:[state], frames:[state], current:state, starts:1});

test('the first bad commit blocks timing even when the final DOM is correct', async () => {
  assert.equal(typeof kit.replay, 'function');
  const result = await kit.replay(steps, (action) => action==='return east'
    ? observe(correct) : {...observe(wait), commits:[other,wait]});
  assert.deepEqual(result.difference, {
    step:1, event:'switch', source:'commit', position:1, field:'phase', expected:'loading', actual:'ready',
  });
  assert.equal(result.timingAllowed, false);
  assert.equal(result.checked, 1);
});

test('a late success or error, a missing sample and an extra request are independently visible', async () => {
  for(const [overrides,source,field] of [
    [{frames:[other]},'frame','value'],
    [{current:{...correct,error:'retired'}},'current','error'],
    [{starts:2},'transport','starts'],
    [{frames:[]},'frame','count'],
    [{commits:[]},'commit','count'],
  ]){
    const result = await kit.replay(steps, (action) => action==='return east'
      ? {...observe(correct), ...overrides} : observe(wait));
    assert.equal(result.checked,2);
    assert.equal(result.timingAllowed,false);
    assert.equal(result.difference.source,source);
    assert.equal(result.difference.field,field);
  }
});

test('a no-op callback can leave the DOM unchanged without an extra commit', async () => {
  const result = await kit.replay([...steps,{...steps[1],event:'late',requireCommit:false}],
    (action, i) => ({...observe(i===0?wait:correct),commits:i===2?[]:[i===0?wait:correct]}));
  assert.equal(result.checked,3);
  assert.equal(result.timingAllowed,true);
  assert.equal(result.commits,2);
  assert.equal(result.frames,3);
  await assert.rejects(kit.replay([], () => observe(wait)), /empty/i);
});

test('an optional-commit hint cannot excuse a changed display or a new request', async()=>{
  for(const [expected,starts] of [[correct,1],[wait,2]]){
    const history=[steps[0],{...steps[1],expected,starts,requireCommit:false}];
    const result=await kit.replay(history,(_,i)=>i===0 ? observe(wait)
      : {...observe(expected),commits:[],starts});
    assert.equal(result.timingAllowed,false);
    assert.deepEqual(result.difference,{
      step:2,event:'return',source:'commit',position:1,field:'count',expected:1,actual:0,
    });
  }
  const gone={phase:'unmounted',value:null,error:null};
  const clean=await kit.replay([steps[0],{...steps[1],expected:gone,requireCommit:false}],
    (_,i)=>i===0?observe(wait):{...observe(gone),commits:[]});
  assert.equal(clean.timingAllowed,true);
});

test('the seeded suite is reproducible, delivers every promise once and covers all gates', () => {
  const cases = Array.from({length:1000}, (_,i) => kit.adversarialHistory(i));
  assert.equal(new Set(cases.map(s => JSON.stringify(s))).size, 1000);
  const phases = new Set(), outcomes = new Set(), fields = new Set();
  for (const [i, steps] of cases.entries()) {
    assert.deepEqual(steps, kit.adversarialHistory(i));
    const deliveries = [];
    const first = steps[0].action.key;
    for (const {expected,action,requireCommit} of steps) {
      phases.add(expected.phase);
      if (action.type === 'reply') {
        deliveries.push(action.request);
        outcomes.add([action.outcome,requireCommit].join('/'));
      }
      if (action.type === 'select') for (const k in first) {
        if (action.key[k] !== first[k]) fields.add(k);
      }
    }
    assert.deepEqual(deliveries.sort((a,b) => a-b), Array.from({length:steps.at(-1).starts},(_,n) => n+1));
  }
  assert.deepEqual(phases, new Set(['loading','ready','error','paused','revoked','idle','unmounted']));
  assert.deepEqual(outcomes, new Set(['ok/true','ok/false','error/true','error/false','malformed/true','wrong-contract/true','wrong-snapshot/true']));
  assert.deepEqual(fields, new Set(Object.keys(kit.fixtureKey())));
  for(const bad of [-1, NaN, 1.1, 2**32]) assert.throws(() => kit.adversarialHistory(bad), RangeError);
});

test('an in-flight frame can still be loading but cannot leak an earlier value', async () => {
  const result = await kit.replay(steps, (action) => action==='return east'
    ? {...observe(correct), waitingFrames:[wait,{...wait,value:'old'}]} : observe(wait));
  assert.equal(result.timingAllowed, false);
  assert.deepEqual(result.difference, {
    step:2, event:'return', source:'frame', position:2, field:'value', expected:null, actual:'old',
  });
});

test('a waiting frame cannot excuse a stale spinner or a spinner under revoked access', async () => {
  for (const phase of ['ready','revoked','idle','paused','unmounted','error']) {
    const frozen = phase==='ready' ? correct : {...wait,phase,error:phase==='error'?'failed':null};
    const scenario = [steps[0],{...steps[1],expected:frozen},
      {...steps[1],event:'late',expected:frozen,requireCommit:false}];
    const result = await kit.replay(scenario, (_,i) => i === 0 ? observe(wait)
      : i === 1 ? observe(frozen) : {...observe(frozen),commits:[],waitingFrames:[wait]});
    assert.equal(result.timingAllowed,false,phase);
    assert.deepEqual(result.difference,{
      step:3,event:'late',source:'frame',position:1,field:'phase',expected:phase,actual:'loading',
    });
  }
});

test('only a pending read settling in place may wait for a ready or error commit', async () => {
  for(const state of [correct,{phase:'error',value:null,error:'failed'}]){
    const observations = (_,i) => i===0 ? observe(wait) : {...observe(state),waitingFrames:[wait]};
    const result = await kit.replay([steps[0],{...steps[1],expected:state}],observations);
    assert.equal(result.timingAllowed,true);
    const unexpected = await kit.replay([{...steps[1],expected:state}],()=>observations(null,1));
    assert.equal(unexpected.timingAllowed,false);
    assert.equal(unexpected.difference.field,'phase');
  }
});

test('host examples cover the exact route, two independent payloads, rejection and recovery', () => {
  const first = {...kit.fixtureKey('supplier-history'),entity:'["S7","007","30",""]'};
  const away = {...first,entity:'["S7","007","30"]'};
  const example={first,away,initial:'8.00 · Pending',updated:'0 · 2026-12-27'};
  const steps=kit.consumerHistory(example);
  assert.equal(steps.length,26);
  assert.equal(steps.at(-1).starts,11);
  assert.deepEqual(steps.filter(s=>s.action.type==='reply').map(s=>s.action.request),
    [1,4,2,3,5,6,7,8,9,10,11]);
  assert.deepEqual(steps.slice(3,5).map(s=>s.action.key),[away,first]);
  assert.equal(steps[1].expected.value,example.initial);
  assert.equal(steps[5].expected.value,example.updated);
  assert.equal(steps[6].expected.value,example.updated);
  assert.equal(steps[8].expected.phase,'loading');
  assert.match(steps[9].expected.error,/incompatible/);
  assert.match(steps[13].expected.error,/snapshot/);
  assert.equal(steps[16].expected.phase,'revoked');
  assert.equal(steps[20].expected.phase,'idle');
  assert.equal(steps[23].expected.phase,'paused');
  assert.equal(steps.at(-1).expected.value,example.updated);
  assert.notEqual(steps[7].action.key.workspace,first.workspace);
  assert.notEqual(steps[12].action.key.snapshot,first.snapshot);
  assert.notEqual(steps[17].action.key.accessEpoch,first.accessEpoch);
  assert.throws(()=>kit.consumerHistory({...example,away:{...first}}),/distinct/);
  assert.throws(()=>kit.consumerHistory({...example,updated:example.initial}),/distinct/);
});

test('the same-key retired attempt settles while A is active, and B only after a workspace change',()=>{
  const first=kit.fixtureKey();
  const away={...first,revision:'B'};
  for (const when of ['pending','settled']) for(const outcome of ['ok','error']) {
    const history=kit.consumerHistory({first,away,initial:'old',updated:'new'},{when,outcome});
    const old=history.findIndex(step=>step.action.request===2);
    assert.equal(old,when==='pending'?5:6);
    assert.equal(history[old].action.outcome,outcome);
    assert.deepEqual(history[old].expected,when==='pending'?wait:correct);
    assert.equal(history[old].starts,4);
    assert.deepEqual(history.slice(0,old).filter(s=>s.action.type==='select').at(-1).action.key,first);
    assert.equal(history[8].action.request,3);
    assert.notEqual(history[8].action.outcome,outcome);
    assert.notEqual(history[7].action.key.workspace,first.workspace);
  }
});

test('each wrong echo has an independent expected error followed by a clean retry',()=>{
  for(const field of Object.keys(kit.fixtureKey())){
    const steps=kit.mismatchedReply(field);
    assert.deepEqual(steps.map(s=>s.starts),[1,1,2,2,3,3]);
    assert.equal(steps[3].action.field,field);
    assert.equal(steps[3].action.outcome,'wrong-key');
    assert.match(steps[3].expected.error,/does not match/);
    assert.deepEqual(steps[4].expected,wait);
    assert.equal(steps[5].expected.value,'current');
  }
  assert.throws(()=>kit.mismatchedReply('other'));
});

test('misspelled consumer schedules cannot silently exercise the default branch',()=>{
  const first=kit.fixtureKey();
  const args={first,away:{...first,revision:'B'},initial:'old',updated:'new'};
  for(const schedule of [{when:'ready',outcome:'error'},{when:'pending'},
    {when:'settled',outcome:'malformed'},{when:'pending',outcome:'ok',currentFailure:'other'}]){
    assert.throws(()=>kit.consumerHistory(args,schedule),/schedule/);
  }
});
