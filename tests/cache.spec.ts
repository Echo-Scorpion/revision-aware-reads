import {expect,test} from '@playwright/test';

for (const arm of ['effect','query'] as const) {
  test(arm + ' honors refresh and cancel in the same batch as a queued delivery',async ({page})=>{
    const errors:string[]=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto('/tests/cache.html');
    await page.waitForFunction(()=>typeof window.batchReadEvents==='function');
    const runs=await page.evaluate(method=>window.batchReadEvents(method),arm);
    expect(runs).toHaveLength(8);
    for(const run of runs){
      const refresh=run.command==='refresh';
      expect(run.buffered,JSON.stringify(run)).toBe(true);
      expect(run.after,JSON.stringify(run)).toBe(refresh?'2 loading':'2 idle');
      expect(run.starts).toBe(refresh?2:1);
      expect(run.final).toBe(refresh?'2 readycurrent':'2 idle');
      expect(run.commits.every(text=>!text.includes('retired'))).toBe(true);
    }
    expect(errors).toEqual([]);
  });

  test(arm + ' starts independent reads while the host cache is restoring',async ({page})=>{
    await page.goto('/tests/cache.html');
    await page.waitForFunction(()=>typeof window.exerciseRestoration==='function');
    const result=await page.evaluate(method=>window.exerciseRestoration(method),arm);
    expect(result).toEqual({first:['A'],second:['A','B'],retired:true,
      during:'ready new',after:'ready new',starts:['A','B']});
  });

  test(arm + ' recovers from unprintable rejection reasons',async ({page})=>{
    const errors:string[]=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto('/tests/cache.html');
    await page.waitForFunction(()=>typeof window.unusualRejection==='function');
    const result=await page.evaluate(method=>window.unusualRejection(method),arm);
    expect(result).toEqual({count:4, displays:[
      ...Array(3).fill('error The read failed. Try again.'),'ready retried',
    ]});
    expect(errors).toEqual([]);
  });

  test(arm + ' an interrupted transition cannot take over an urgent workspace switch',async ({page})=>{
    await page.goto('/tests/cache.html');
    await page.waitForFunction(()=>typeof window.interruptSwitch==='function',undefined,{timeout:6000});
    const result=await page.evaluate(method=>window.interruptSwitch(method),arm);
    expect(result.suspended).toBeGreaterThan(0);
    expect(result.starts).toEqual(['studio/A','studio/A','lab/A']);
    expect(result.priorAbort).toBe(true);
    expect(result.commits.some(row=>row.owner==='studio/B')).toBe(false);
    expect(result.pending).toBe('lab/A loading');
    expect(result.afterError).toBe('lab/A loading');
    expect(result.afterRelease).toBe('lab/A ready new');
    expect(result.commits.filter(row=>row.owner==='lab/A').every(row=>
      row.shown==='lab/A loading' || row.shown==='lab/A ready new')).toBe(true);
  });

  test(arm + ' separates a hydrated and prefetched host cache from typed strict viewers', async ({page})=>{
    await page.goto('/tests/cache.html');
    await page.waitForFunction(() => typeof window.exerciseIsolation === 'function',undefined,{timeout:6000});
    const evidence = await page.evaluate(a=>window.exerciseIsolation(a),arm);
    expect(evidence.prefetched).toBe('warm search');
    expect(evidence.sharedStarts).toBe(1);
    expect(evidence.restored).toEqual(['persisted','prefetched']);
    expect(evidence.initial).toEqual(['loading','loading']);
    expect(evidence.firstStarts).toBe(2);
    expect(evidence.totalStarts).toBe(5);
    expect(evidence.aborts).toEqual([true,false]);
    expect(evidence.newer).toEqual(['ready','second']);
    expect(evidence.refresh).toEqual(['loading',null]);
    expect(evidence.failed).toEqual(['error','current failure']);
    expect(evidence.scope).toEqual(['loading',null]);
    expect(evidence.final).toEqual(['ready','lab']);
    expect(evidence.staleControls).toEqual(['ready','lab']);
    expect(evidence.afterInvalidation).toEqual(['ready','lab']);
    expect(evidence.leaked).toEqual([]);
  });
}

test('reloading a restored cache can show an old value with no new fetch',async ({page})=>{
  await page.goto('/tests/rig.html');
  await page.waitForFunction(()=>typeof window.viewer === 'function');
  const stored = await page.evaluate(async ()=>{
    const screen=window.viewer('restorable',false);
    await screen.step(['read','one','drawing','west','0007','A']);
    await screen.step(['ok','one','restored A']);
    return window.saveHost();
  });
  await page.reload();
  await page.waitForFunction(()=>typeof window.viewer === 'function');
  const result = await page.evaluate(async state=>{
    window.restoreHost(state);
    const screen=window.viewer('restorable',false);
    const first=await screen.step(['read','two','drawing','west','0007','A']);
    return {first,starts:screen.signals('two').length};
  },stored);
  expect(result.starts).toBe(0);
  expect(result.first).toMatchObject({phase:'ready',value:'restored A'});
});
