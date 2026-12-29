import { expect, test, type Page } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import type { Action, Snapshot } from '../src/read.js';

function packet(name: string) {
  const { actions }: { actions: Action[] } = JSON.parse(
    readFileSync(`examples/${name}/input.json`, 'utf8'),
  );
  const { history }: { history: Snapshot[] } = JSON.parse(readFileSync(`expected/${name}.json`, 'utf8'));
  return { actions, history };
}

async function open(page: Page) {
  await page.goto('/tests/rig.html');
  await page.waitForFunction(() => typeof window.viewer === 'function');
}

test('control — accepting results by key loses the newest A', async ({ page }) => {
  await open(page);
  const { actions } = packet('01-a-b-a');
  const report = await page.evaluate(async (steps) => {
    const drawing = window.viewer('key-only', false);
    const values = [];
    for (const step of steps) values.push((await drawing.step(step)).value);
    return values;
  }, actions);
  expect(report[3]).toBe('fresh');
  expect(report[4]).toBe('old'); // This is the observed failure of the weak control.
});

test('shared query keys deduplicate independent viewers and retain the last result on refresh', async ({
  page,
}) => {
  await open(page);
  const observations = await page.evaluate(async () => {
    const a = window.viewer('shared', false);
    const b = window.viewer('shared', false);
    await a.step(['read', 'a', 'drawing', 'west', '0007', 'A']);
    await b.step(['read', 'b', 'drawing', 'west', '0007', 'A']);
    const requests = [a.signals('a').length, b.signals('b').length];
    await a.step(['ok', 'a', 'shared drawing']);
    const seen = await b.step(['finally', 'b']);
    const refresh = await b.step(['read', 'c', 'drawing', 'west', '0007', 'A']);
    return { requests, seen, refresh };
  });
  expect(observations.requests).toEqual([1, 0]);
  expect(observations.seen.value).toBe('shared drawing');
  expect(observations.refresh).toMatchObject({ phase: 'ready', value: 'shared drawing' });
});

for (const method of ['effect', 'query'] as const) {
  for (const name of readdirSync('examples').sort()) {
    test(`${method} renders ${name}`, async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await open(page);
      const { actions, history } = packet(name);
      const result = await page.evaluate(
        async ({ actions, method }) => {
          const screen = window.viewer(method, false);
          const observed = [];
          for (const action of actions) observed.push(await screen.step(action));
          return observed;
        },
        { actions, method },
      );
      expect(errors).toEqual([]);
      expect(result.map((item) => [item.phase, item.value])).toEqual(
        history.map(([, phase, value]) => [phase, value]),
      );
      if (name === '02-late-cleanup') {
        expect(result[3]?.phase).toBe('loading');
      }
      if (name === '07-component-search') expect(result[1]?.html).toContain('Component search');
    });
  }

  test(`${method} hides the previous scope on the first new commit`, async ({ page }) => {
    await open(page);
    const commits = await page.evaluate(async (engine) => {
      const screen = window.viewer(engine, false);
      await screen.step(['read', 'west', 'drawing', 'west', '0007', 'A']);
      await screen.step(['ok', 'west', 'west only']);
      return (await screen.step(['read', 'east', 'drawing', 'east', '0007', 'A'])).frames;
    }, method);
    expect(commits[0]).toEqual({ phase: 'loading', value: null });
    expect(commits.every((commit) => commit.value === null)).toBe(true);
  });

  test(`${method} keeps identical viewers separate across cancel and remount`, async ({ page }) => {
    await open(page);
    const result = await page.evaluate(async (engine) => {
      const one = window.viewer(engine, false);
      const two = window.viewer(engine, false);
      await one.step(['read', 'one', 'drawing', 'west', '0007', 'A']);
      await two.step(['read', 'two', 'drawing', 'west', '0007', 'A']);
      await one.step(['cancel']);
      const aborted = [one.signals('one'), two.signals('two')];
      const cancelled = await one.step(['ok', 'one', 'wrong']);
      const current = await two.step(['ok', 'two', 'right']);
      await one.step(['read', 'three', 'drawing', 'west', '0007', 'A']);
      await one.step(['unmount']);
      await one.step(['read', 'four', 'drawing', 'west', '0007', 'A']);
      const late = await one.step(['ok', 'three', 'retired']);
      const now = await one.step(['ok', 'four', 'new mount']);
      return { cancelled, current, aborted, late, now };
    }, method);
    expect(result.aborted).toEqual([[true], [false]]);
    expect(result.cancelled).toMatchObject({ phase: 'idle', value: null });
    expect(result.current).toMatchObject({ phase: 'ready', value: 'right' });
    expect(result.late).toMatchObject({ phase: 'loading', value: null });
    expect(result.now).toMatchObject({ phase: 'ready', value: 'new mount' });
  });

  test(`${method} ignores the retired Strict Mode effect`, async ({ page }) => {
    await open(page);
    const result = await page.evaluate(async (engine) => {
      const screen = window.viewer(engine, true);
      await screen.step(['read', 'strict', 'search', 'east', 'rail', '1']);
      const signals = screen.signals('strict');
      const retired = await screen.step(['ok', 'strict', 'late'], 0);
      const live = await screen.step(['ok', 'strict', 'current']);
      return { signals, retired, live };
    }, method);
    expect(result.signals).toEqual([true, false]);
    expect(result.retired.phase).toBe('loading');
    expect(result.live.value).toBe('current');
  });

  test(`${method} replaces an in-flight refresh even when the key is unchanged`, async ({ page }) => {
    await open(page);
    const observed = await page.evaluate(async (engine) => {
      const view = window.viewer(engine, false);
      await view.step(['read', 'first', 'search', 'east', 'rail', '1']);
      await view.step(['read', 'again', 'search', 'east', 'rail', '1']);
      const stale = await view.step(['error', 'first', 'old error']);
      const latest = await view.step(['ok', 'again', 'guide rail']);
      return { stale, latest };
    }, method);
    expect(observed.stale).toMatchObject({ phase: 'loading', value: null });
    expect(observed.latest).toMatchObject({ phase: 'ready', value: 'guide rail' });
  });
}
