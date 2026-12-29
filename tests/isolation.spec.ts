import { expect, test } from '@playwright/test';

test('placeholder control exposes the obsolete supplier shipment as success', async ({ page }) => {
  await page.goto('/tests/rig.html');
  await page.waitForFunction(() => typeof window.viewer === 'function');
  const frames = await page.evaluate(async () => {
    window.inheritPrevious();
    const s = window.viewer('restorable', false);
    await s.step(['read', 'a', 'supplier-history', 'w1', 'S7', 'A']);
    await s.step(['ok', 'a', 'w1 shipment']);
    return (await s.step(['read', 'b', 'supplier-history', 'w2', 'S7', 'A'])).frames;
  });
  expect(frames[0]).toEqual({phase:'ready', value:'w1 shipment'});
});

for (const engine of ['query', 'effect'] as const) {
  test(`${engine} isolates a supplier search from inherited placeholders and invalidation`, async ({page}) => {
    await page.goto('/tests/rig.html');
    await page.waitForFunction(() => typeof window.viewer === 'function');
    const result = await page.evaluate(async (method) => {
      window.inheritPrevious();
      const s = window.viewer(method, false);
      const read = (id: string, workspace: string, supplier: string) =>
        s.step(['read', id, 'supplier-history', JSON.stringify([workspace, 'west']), supplier, 'A']);
      await read('one', 'w1', 'S7');
      await read('two', 'w1', 'S8');
      await read('three', 'w1', 'S7');
      await s.step(['ok', 'three', 'w1 shipment']);
      const switched = await read('four', 'w2', 'S7');
      const late = await s.step(['ok', 'one', 'retired']);
      const failed = await s.step(['error', 'two', 'other supplier']);
      const current = await s.step(['ok', 'four', 'w2 shipment']);
      window.invalidateAll();
      await new Promise(requestAnimationFrame);
      return {switched, late, failed, current, starts: s.signals('four').length};
    }, engine);
    expect(result.switched.frames[0]).toEqual({phase:'loading', value:null});
    for (const step of [result.switched, result.late, result.failed]) {
      expect(step).toMatchObject({phase:'loading', value:null});
      for (const frame of step.frames) expect(frame).toEqual({phase:'loading', value:null});
    }
    expect(result.current).toMatchObject({phase:'ready', value:'w2 shipment'});
    expect(result.starts).toBe(1);
  });
}
