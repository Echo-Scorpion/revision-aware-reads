import { expect, test, type Page } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';

const button = (page: Page, name: string) => page.getByRole('button',{name,exact:true});
const select = (page: Page, name: string, value: string) =>
  page.getByRole('combobox',{name,exact:true}).selectOption(value);
const hold = (page: Page) => page.getByRole('checkbox',{name:'Hold replies'});
const latest = (page: Page) => page.getByRole('button',{name:/^Return request/}).first();
const viewer = (page: Page) => page.locator('.viewer');
const phase = (page: Page, value: string) => expect(viewer(page)).toHaveAttribute('data-phase',value);

async function open(page: Page, engine: string) {
  await page.goto('/');
  await expect(page.getByText('2 late replies ignored.')).toBeVisible();
  await page.locator('summary').click({timeout:5000});
  if (engine === 'query') await select(page,'Reader','query');
  await phase(page,'ready');
  await hold(page).check();
}

for (const engine of ['effect','query']) {
  test(engine + ' supplier history separates the same supplier across scopes, parts and time', async ({page}) => {
    await open(page,engine);
    await button(page,'Supplier history').click();
    await select(page,'Supplier','S8');
    await select(page,'Supplier','S7');
    await latest(page).click();
    await phase(page,'ready');
    await expect(viewer(page)).toContainText('8.00');
    await expect(viewer(page)).toContainText('Pending');
    await select(page,'Workspace','lab');
    await phase(page,'loading');
    await expect(viewer(page).getByRole('table')).toHaveCount(0);
    await page.getByRole('button',{name:/^Fail request/}).nth(1).click();
    await page.getByRole('button',{name:/^Return request/}).last().click();
    await phase(page,'loading');
    await latest(page).click();
    await expect(viewer(page)).toContainText('11.00');
    await select(page,'Part','0012');
    await phase(page,'loading');
    await latest(page).click();
    await expect(viewer(page)).toContainText('16.00');
    await select(page,'History window','90');
    await phase(page,'loading');
    await latest(page).click();
    await expect(viewer(page).locator('tbody tr')).toHaveCount(3);
    await select(page,'Reply format','invalid');
    await button(page,'Refresh').click();
    await latest(page).click();
    await phase(page,'error');
    await expect(viewer(page)).toContainText('incompatible');
    await select(page,'Reply format','current');
    await button(page,'Retry').click();
    await latest(page).click();
    await phase(page,'ready');
    await expect(viewer(page)).toContainText('16.00');
  });

  test(engine + ' a cached drawing return must use the updated BOM snapshot', async ({page}) => {
    await open(page,engine);
    await expect(viewer(page)).toContainText('BOM quantity 4');
    await button(page,'Revision B').click();
    await button(page,'Revision A').click();
    await phase(page,'loading');
    await button(page,'Advance snapshot').click();
    await page.getByRole('button',{name:/^Return request/}).nth(1).click();
    await phase(page,'loading');
    await latest(page).click();
    await expect(viewer(page)).toContainText('BOM quantity 6');
    await page.getByRole('button',{name:/^Fail request/}).first().click();
    await expect(viewer(page)).toContainText('BOM quantity 6');
    for (const mode of ['old','unsupported']) {
      await select(page,'Reply format',mode);
      await button(page,mode==='old'?'Refresh':'Retry').click();
      await latest(page).click();
      await expect(viewer(page)).toContainText('does not match');
    }
  });

  test(engine + ' explicit search previews expire and disappear on context change or revocation', async ({page}) => {
    await open(page,engine);
    await page.clock.install();
    await button(page,'Part search').click();
    await latest(page).click();
    await phase(page,'ready');
    await button(page,'Refresh').click();
    await expect(viewer(page)).not.toContainText('Guide rail');
    await page.getByRole('checkbox',{name:'Preview previous search'}).check();
    await latest(page).click();
    await phase(page,'ready');
    await button(page,'Refresh').click();
    await expect(viewer(page)).toContainText('Preview · Previous search');
    await expect(viewer(page)).toContainText('Guide rail');
    await expect(viewer(page)).not.toContainText('Showing request');
    await phase(page,'loading');
    await page.clock.fastForward(31_000);
    await expect(viewer(page)).not.toContainText('Guide rail');
    await latest(page).click();
    await phase(page,'ready');
    await button(page,'Refresh').click();
    await expect(viewer(page)).toContainText('Preview · Previous search');
    await select(page,'Workspace','lab');
    await expect(viewer(page)).not.toContainText('Guide rail');
    await latest(page).click();
    await phase(page,'ready');
    await button(page,'Refresh').click();
    await expect(viewer(page)).toContainText('Preview · Previous search');
    await button(page,'Revoke access').click();
    await phase(page,'revoked');
    await expect(viewer(page)).not.toContainText('Guide rail');
    await expect(page.getByRole('button',{name:/^Return request/})).toHaveCount(0);
    await button(page,'Restore access').click();
    await phase(page,'loading');
    await expect(viewer(page)).not.toContainText('Guide rail');
    await expect(page.getByRole('button',{name:/^Return request/})).toHaveCount(1);
  });

  test(engine + ' reconnect restarts an intended read and respects cancellation', async ({page}) => {
    await open(page,engine);
    await button(page,'Refresh').click();
    await button(page,'Go offline').click();
    await phase(page,'paused');
    await latest(page).click();
    await phase(page,'paused');
    await button(page,'Reconnect').click();
    await phase(page,'loading');
    await expect(page.getByRole('button',{name:/^Return request/})).toHaveCount(1);
    await button(page,'Cancel read').click();
    await button(page,'Go offline').click();
    await button(page,'Reconnect').click();
    await latest(page).click();
    await phase(page,'idle');
    await expect(page.getByRole('button',{name:/^Return request/})).toHaveCount(0);
  });
}

test('two tabs exchange a recheck signal only and cannot revive a cancelled viewer', async ({context,page}) => {
  await open(page,'effect');
  const other = await context.newPage();
  await open(other,'query');
  for (const tab of [page,other]) await tab.getByRole('checkbox',{name:'Link tabs'}).check();
  await button(other,'Ask other tabs to recheck').click();
  await phase(page,'loading');
  await phase(other,'ready');
  await expect(page.getByRole('button',{name:/^Return request/})).toHaveCount(1);
  await button(page,'Cancel read').click();
  await button(other,'Ask other tabs to recheck').click();
  await latest(page).click();
  await phase(page,'idle');
  await expect(page.getByRole('button',{name:/^Return request/})).toHaveCount(0);
});

test('replay runs the selected reader and reset restores the initial reader',async ({page})=>{
  await open(page,'query');
  await button(page,'Replay A → B → A').click();
  await expect(page.getByText('2 late replies ignored.')).toBeVisible({timeout:12000});
  await expect(page.locator('summary')).toContainText('TanStack Query');
  await expect(page.getByText('Showing request 03 · West plant')).toBeVisible();
  await button(page,'Reset').click();
  await expect(page.locator('summary')).toContainText('React effect');
});

test('expanded controls and receipts fit mobile, desktop and keyboard navigation', async ({page}) => {
  await open(page,'effect');
  await button(page,'Supplier history').focus();
  await page.keyboard.press('Enter');
  await latest(page).click();
  await phase(page,'ready');
  for (const width of [320,390,768,1024,1440]) {
    await page.setViewportSize({width,height:900});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toEqual(width);
    const small = await page.locator('button:visible, select:visible, input:visible, summary:visible')
      .evaluateAll(nodes => nodes.filter(node => {
        const {width,height} = node.getBoundingClientRect();
        return width < 44 || height < 44;
      }).map(node=>node.outerHTML));
    expect(small).toEqual([]);
    if(width === 320 || width === 1440) {
      const {violations} = await new AxeBuilder({page}).analyze();
      expect(violations.map(rule => [rule.id,rule.nodes.map(node=>node.target)])).toEqual([]);
    }
  }
});
