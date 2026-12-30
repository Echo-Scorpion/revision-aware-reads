import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { fixture } from './fixture.mjs';
import { legacyHistories } from './legacy-histories.mjs';

const args = process.argv.slice(2);
const quotesOnly = args.includes('--quotes');
if (quotesOnly) assert.equal(args.length,1,'Use --quotes alone');
const smoke = args.includes('--smoke');
const only = args.includes('--seed') ? Number(args[args.indexOf('--seed')+1]) : null;
if (only !== null) assert(Number.isInteger(only) && only >= 0 && only <= 0xffffffff);
const count = quotesOnly ? 0 : smoke ? 12 : 1000;
const seeds = only === null ? [-1,-2,...Array.from({length:count}, (_,i) => i)] : [only];
const arms = ['effect','query'];
const originals = await legacyHistories();
const size = 16;
// Keep these additional histories outside the original adoption and timing totals.
async function checkQuotes(page) {
  const observer=await page.evaluate(()=>window.proof.observerChecks());
  assert.deepEqual(observer,{
    absent:'Mount the observed viewer first.',overlap:'Only one observation may run per viewer.',
    rejected:'interrupted',phase:'loading',starts:1,sampled:true,
  });
  const {report:postEvent,samples}=await page.evaluate(()=>window.proof.postEventControl());
  assert.equal(postEvent.timingAllowed,false,'A queued draft update escaped observation');
  assert.deepEqual(postEvent.difference,{
    step:3,event:'compare',source:'commit',position:1,field:'value',
    expected:'saved draft',actual:'live offer',
  });
  assert.equal(samples[0],'saved draft');
  assert.equal(samples.at(-1),'live offer');
  const mixed=await page.evaluate(()=>window.proof.mixedQuoteControl());
  assert(mixed,'The saved draft failed before the mixed-terms check');
  assert.equal(mixed.timingAllowed,false);
  assert.deepEqual(mixed.difference,{
    step:8,event:'current B',source:'commit',position:1,field:'value',
    expected:'120.000 EUR per 10 · Net 45',actual:'120.000 EUR per 10 · Net 30',
  });
  const {stored,injected,repaired}=await page.evaluate(()=>window.proof.draftLeakControl());
  assert(injected && repaired,'The draft control must corrupt one commit and repair it');
  assert.equal(stored.timingAllowed,false);
  assert.deepEqual(stored.difference,{
    step:10,event:'current B',source:'commit',position:1,field:'value',
    expected:'9.00 USD per 1 · Net 30',actual:'120.000 EUR per 10 · Net 45',
  });
  const quotes={};
  for (const arm of arms) {
    const pair=await page.evaluate(arm=>window.proof.quotes(arm),arm);
    for (const [report,steps,starts] of [[pair.stored,16,1],[pair.compared,14,7]]) {
      assert(report,'Missing quote observation for '+arm);
      assert(report.timingAllowed,JSON.stringify(report.difference));
      assert.deepEqual([report.checked,report.starts],[steps,starts]);
    }
    quotes[arm]=pair;
  }
  return {quotes,observer,postEventControl:postEvent.difference,mixedQuoteControl:mixed.difference,draftLeakControl:stored.difference};
}

const report = await fixture('tests/production.ts', async (page, chrome) => {
  const react = await page.evaluate(() => window.proof.version);
  const quoteChecks = await checkQuotes(page);
  const delayed = await page.evaluate(() => window.proof.deferredControl());
  assert.equal(delayed.timingAllowed,false,'Deferred stale work passed');
  assert.deepEqual(delayed.difference,{
    step:8,event:'retired B',source:'commit',position:1,field:'value',expected:'6',actual:'4',
  });
  assert.deepEqual(delayed.responseMs,[]);
  if (quotesOnly) {
    const guards={};
    const aba=originals.find(x=>x.name==='01-a-b-a');
    assert(aba);
    for (const arm of arms) {
      const [history]=await page.evaluate(({arm,aba})=>window.proof.legacy(arm,[aba]),{arm,aba});
      assert.deepEqual([history.checked,history.starts],[7,3]);
      const priority=await page.evaluate(arm=>window.proof.priority(arm),arm);
      assert.deepEqual(priority,{cases:22,starts:54,samples:44});
      guards[arm]={history,priority};
    }
    return {react,chrome,...quoteChecks,guards,delayed:delayed.difference};
  }
  const misrouted = await page.evaluate(() => window.proof.requestControls());
  assert.equal(misrouted.length,9);
  for (const {field,expected,report} of misrouted) {
    assert.equal(report.timingAllowed,false,'Incorrect request field passed: '+field);
    assert.deepEqual(report.difference, {
      step:1, event:'open A', source:'transport', position:1, field, expected, actual:'misrouted',
    });
    assert.deepEqual(report.responseMs,[]);
  }
  const control = await page.evaluate(() => window.proof.control());
  assert.equal(control.timingAllowed,false);
  assert.deepEqual(control.difference, {
    step:7, event:'current A', source:'commit', position:1, field:'value', expected:'6', actual:'4',
  });
  assert.equal(control.responseMs.length, 0);
  const result = {at:new Date().toISOString(),chrome,react,control:control.difference,
    delayed:delayed.difference,misrouted:misrouted.map(({report})=>report.difference),results:{}};
  Object.assign(result,quoteChecks);
  for (const arm of arms) {
    const priority=await page.evaluate(arm=>window.proof.priority(arm),arm);
    assert.deepEqual(priority,{cases:22,starts:54,samples:44});
    (result.priority ??= {})[arm]=priority;
    const label=await page.evaluate(arm=>window.proof.labelControl(arm),arm);
    assert.equal(label.timingAllowed,false,'Wrong returned selection passed for '+arm);
    assert.deepEqual(label.difference,{
      step:7,event:'current A',source:'commit',position:1,field:'workspace',expected:'studio',actual:'elsewhere',
    });
    assert.deepEqual(label.responseMs,[]);
    (result.labelControls ??= {})[arm]=label.difference;
    const echoes=await page.evaluate(arm=>window.proof.echoChecks(arm),arm);
    assert.equal(new Set(echoes.map(e=>e.field)).size,9);
    for (const {field,report,masked} of echoes) {
      assert.deepEqual([report.timingAllowed,report.checked,report.starts],[true,6,3]);
      assert.equal(masked.timingAllowed,false,'Copied echo passed for '+field);
      assert.deepEqual(masked.difference,{
        step:4,event:'wrong '+field,source:'commit',position:1,field:'phase',expected:'error',actual:'ready',
      });
      assert.deepEqual(masked.responseMs,[]);
    }
    (result.echoControls ??= {})[arm]=echoes.map(({masked})=>masked.difference);
    const {consumers,faults,generations,created}=await page.evaluate(arm=>window.proof.consumerChecks(arm),arm);
    assert.equal(consumers.length,5);
    for(const consumer of consumers) {
      assert(consumer.timingAllowed, JSON.stringify(consumer.difference));
      assert.deepEqual([consumer.checked,consumer.starts],[26,11]);
    }
    assert.equal(created,2);
    assert.deepEqual(faults.map(f=>[f.timingAllowed,f.difference?.step,f.difference?.field,f.responseMs.length]),[
      [false,1,'entity',0],[false,4,'entity',0],[false,4,'entity',0],
      [false,10,'phase',0],[false,6,'value',0],[false,10,'phase',0],
    ]);
    for(const failure of generations) {
      assert.equal(failure.timingAllowed,false);
      assert.deepEqual(failure.responseMs,[]);
      assert.equal(failure.difference.source,'commit');
      assert.equal(failure.difference.position,1);
    }
    assert.deepEqual(generations.map(({difference:d})=>[d.step,d.event,d.field,d.expected,d.actual]),[
      [7,'retired ok','value','0 · 2026-12-27','8.00 · Pending'],
      [7,'retired error','phase','ready','error'],
      [6,'retired ok','phase','loading','ready'],
      [6,'retired error','phase','loading','error'],
    ]);
    (result.generationControls ??= {})[arm]=generations.map(f=>f.difference);
    (result.consumerControls ??= {})[arm]=faults.map(f=>f.difference);
    const {closed,zero,ordered,access} = await page.evaluate(arm => window.proof.coordinated(arm),arm);
    for(const example of [closed,zero,ordered.report,access]) {
      assert(example.timingAllowed,JSON.stringify(example.difference));
    }
    assert.deepEqual(ordered.history.frames.map(f=>f.event),['cache-A','switch-B','commit-B','late-A']);
    for (const frame of ordered.history.frames) assert.deepEqual(frame.candidate,frame.truth);
    assert.deepEqual(ordered.history.frames.map(f=>f.candidate.pages[0]?.[0]?.qty ?? null),['4',null,'6','6']);
    if (!result.handoff) result.handoff = ordered.history;
    else assert.deepEqual(result.handoff,ordered.history);
    const peers=[closed,zero,ordered.report,access,...consumers,...echoes.map(e=>e.report)];
    const legacy = await page.evaluate(({arm,originals}) => window.proof.legacy(arm,originals),{arm,originals});
    assert.deepEqual(legacy.map(r=>r.checked),originals.map(c=>c.steps.length));
    const runs = [];
    for (let i=0; i<seeds.length; i+=size) {
      runs.push(...await page.evaluate(({arm,part}) => window.proof.batch(arm,part),
        {arm,part: seeds.slice(i,i+size)}));
    }
    assert.deepEqual(runs.map(x=>x.seed),seeds);
    const totals = Object.fromEntries(['checked','commits','frames','starts'].map(k => [k,[...legacy,...peers,...runs].reduce((n,r)=>n+r[k],0)]));
    result.results[arm] = {originals:legacy.length, peers:peers.length, generated:runs.filter(r=>r.seed>=0).length,
      cachedBoms:runs.filter(r=>r.seed<0).length, ...totals, differences:0};
    console.log(arm, result.results[arm]);
  }
  if (only !== null) return result;
  // Time a single active viewer after both readers have passed the same correctness suite.
  for (const arm of arms) await page.evaluate(arm => window.proof.measure(arm,5),arm);
  for (let i=0; i<(smoke ? 1 : 4); i++) {
    for (const arm of i%2 ? [...arms].reverse() : arms) {
      const samples = await page.evaluate(({arm,n}) => window.proof.measure(arm,n), {arm,n:smoke ? 8 : 50});
      (result.results[arm].samples ??= []).push(...samples);
    }
  }
  for (const arm of arms) {
    const data = result.results[arm];
    const sorted = [...data.samples].sort((a,b)=>a-b);
    assert.equal(sorted.length, smoke ? 8 : 200);
    const quantile = p => +sorted[Math.ceil(p*sorted.length)-1].toFixed(3);
    data.milliseconds = {n:sorted.length,p50:quantile(.5),p95:quantile(.95),max:quantile(1)};
    console.log(arm, data.milliseconds);
  }
  return result;
});
if (quotesOnly) console.log(JSON.stringify(report,null,2));
else if (!smoke && only === null) {
  await mkdir('work/proof', {recursive:true});
  const path = 'work/proof/' + report.at.replaceAll(':','-') + '.json';
  await writeFile('work/proof/ordered.json', JSON.stringify(report.handoff,null,2) + '\n');
  await writeFile(path, JSON.stringify(report,null,2) + '\n');
  console.log('Recorded',path);
  for (const arm of arms) assert(report.results[arm].milliseconds.p95 < 16, arm+' release to DOM p95 missed 16 ms');
}
