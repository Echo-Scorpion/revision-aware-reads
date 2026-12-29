import {replay, fixtureKey, type TestStep, type Display} from '../src/testing.js';
import {createReadDriver, replayReact, type TestHook} from '../src/testing-react.js';
import {decodeBalance} from '../consumer/balance.js';

const pending: Display = {phase:'loading',value:null,error:null};
const ready = (value:string): Display => ({phase:'ready',value,error:null});
const invalid: Display = {
  phase:'error',value:null,error:'The response is incompatible with this reader. Check the data contract.',
};

/** When the transport succeeds but the closed v1 contract fails, the reader
 * must expose an error on the fourth generation without showing a quantity. */
export async function compatibility(useRead: TestHook, extra: boolean) {
  const key = {...fixtureKey(),snapshot:'9007199254740993',contract:'balance.v1'};
  const body = JSON.stringify({on_hand:'0.00',held:0,...(extra && {zone:'red'})});
  const expected = extra ? invalid : ready('0.00');
  const trace: TestStep[] = [
    {event:'open',action:{type:'select',key},starts:1,expected:pending},
    {event:'old balance',action:{type:'reply',request:1,outcome:'ok',text:'{"on_hand":"4","held":0}'},starts:1,expected:ready('4')},
    ...[2,3,4].map(starts => ({event:'refresh '+starts,action:{type:'refresh' as const},starts,expected:pending})),
    {event:'zero',action:{type:'reply',request:4,outcome:'ok',text:body},starts:4,expected},
    {event:'late fail',action:{type:'reply',request:2,outcome:'error',text:'old'},starts:4,expected,requireCommit:false},
    {event:'late success',action:{type:'reply',request:3,outcome:'ok',text:'{"on_hand":"3","held":0}'},starts:4,expected,requireCommit:false},
  ];
  const useClosed: TestHook = options => useRead({...options,decode:raw => {
    if (typeof raw !== 'string') throw new TypeError();
    return decodeBalance(JSON.parse(raw));
  }});
  return replayReact(useClosed,trace);
}

/** Permission changes precede the new context, even when a completion is in flight. */
export async function accessChange(useRead: TestHook) {
  const key = fixtureKey('supplier-history');
  const next = {...key,accessEpoch:'team-2'};
  const revoked:Display = {phase:'revoked',value:null,error:null};
  return replayReact(useRead,[
    {event:'open',action:{type:'select',key},expected:pending,starts:1},
    {event:'first',action:{type:'reply',request:1,outcome:'ok',text:'before'},expected:ready('before'),starts:1},
    {event:'renew',action:{type:'refresh'},expected:pending,starts:2},
    {event:'revoke',action:{type:'availability',state:'revoked'},expected:revoked,starts:2},
    {event:'change role',action:{type:'select',key:next},expected:revoked,starts:2},
    {event:'old',action:{type:'reply',request:2,outcome:'ok',text:'old'},expected:revoked,starts:2,requireCommit:false},
    {event:'restore',action:{type:'availability',state:'online'},expected:pending,starts:3},
    {event:'fresh',action:{type:'reply',request:3,outcome:'ok',text:'after'},expected:ready('after'),starts:3},
  ]);
}

/** First measure the real warm success. A refresh and the switch to B start
 * the two pending requests under test. Report the intermediate blank refresh
 * separately so the four business frames never conceal an unchecked commit. */
export async function orderedReturn(useRead: TestHook) {
  const scope = 'red', revision = 7;
  const a = {...fixtureKey(),workspace:scope,revision:String(revision),source:'A',entity:'P-01'};
  const b = {...a,source:'B'};
  const host = document.body.appendChild(document.createElement('section'));
  const driver = createReadDriver(useRead,host);
  function snapshot(qty: string | null) {
    return {scope,revision,pages:qty === null ? [] : [[{part:'P-01',qty}]]};
  }
  const steps: TestStep[] = [
    {event:'prime',action:{type:'select',key:a},expected:pending,starts:1},
    {event:'cache-A',action:{type:'reply',request:1,outcome:'ok',text:'4'},expected:ready('4'),starts:1},
    {event:'hold-A',action:{type:'refresh'},expected:pending,starts:2},
    {event:'switch-B',action:{type:'select',key:b},expected:pending,starts:3},
    {event:'commit-B',action:{type:'reply',request:3,outcome:'ok',text:'6'},expected:ready('6'),starts:3},
    {event:'late-A',action:{type:'reply',request:2,outcome:'ok',text:'4'},expected:ready('6'),starts:3,requireCommit:false},
  ];
  const visible: Display[] = [];
  try {
    const report = await replay(steps, async action => {
      const seen = await driver.perform(action);
      visible.push(seen.commits[0] ?? seen.current);
      return seen;
    });
    if (!report.timingAllowed) throw new Error(JSON.stringify(report.difference));
    const frames = [1,3,4,5].map(i => {
      const {event,expected} = steps[i]!;
      return {event, truth:snapshot(expected.value), reference:snapshot(expected.value),
        candidate:snapshot(visible[i]!.value)};
    });
    return {history:{policy:'ordered',frames},report};
  } finally {
    driver.dispose();
    host.remove();
  }
}
