import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, expect } from '@playwright/test';

const path = 'artifacts/current';
const url = pathToFileURL(resolve('dist/revision-desk.html')).href;
const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome'});
try {
  await mkdir(path, {recursive:true});
  const page = await browser.newPage({serviceWorkers:'block', reducedMotion:'reduce'});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (!r.url().startsWith('file:') && !r.url().startsWith('data:')) errors.push('network'); });
  await page.route(/^https?:/, route => route.abort());
  const button = name => page.getByRole('button',{name,exact:true});
  const ready = () => expect(page.locator('.viewer')).toHaveAttribute('data-phase','ready',{timeout:10_000});
  const capture = async (name,width) => {
    await page.setViewportSize({width,height:920});
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('main')).toBeVisible();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    await page.screenshot({path:`${path}/${name}-${width}.png`,fullPage:true});
  };
  await page.goto(url);
  await expect(page.getByText('Showing request 03 · West plant')).toBeVisible({timeout:10_000});
  await capture('drawing',1440);
  await capture('drawing',320);
  const log = page.getByRole('list',{name:'Newest requests first'});
  await log.focus();
  await expect(log).toBeFocused();
  await button('Part search').click();
  const field = page.getByRole('searchbox');
  await field.fill('bearing');
  await ready();
  await expect(field).toBeFocused();
  await expect(page.getByText('Bearing housing')).toBeVisible();
  await page.getByRole('checkbox',{name:'Preview previous search'}).check();
  await page.getByRole('checkbox',{name:'Hold replies'}).check();
  await button('Refresh').click();
  await expect(page.getByText('Preview · Previous search')).toBeVisible();
  await capture('search',390);
  await button('Cancel read').click();
  await expect(page.getByText('Bearing housing')).toHaveCount(0);
  await page.locator('summary').click();
  await page.getByRole('combobox',{name:'Reader'}).selectOption('query');
  await button('Supplier history').click();
  // Retired searches still have reply buttons while the supplier read starts.
  // Wait for the matching row. Only its pending attempt can have a reply button.
  const supplier = log.getByRole('listitem').filter({
    has: page.getByText('S7 · Part 0007 · 30 days', {exact:true}),
  });
  await supplier.getByRole('button',{name:/^Fail request /}).click();
  await expect(page.getByText(/The plant did not respond/)).toBeVisible();
  await button('Retry').click();
  await supplier.getByRole('button',{name:/^Return request /}).click();
  await ready();
  await expect(supplier).toHaveCount(2);
  await expect(page.getByRole('cell',{name:'8.00'})).toBeVisible();
  await capture('supplier',320);
  await capture('supplier',1440);
  await button('Revoke access').click();
  await expect(page.getByRole('table')).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('Showing request 03 · West plant')).toBeVisible({timeout:10_000});
  await expect(page.getByRole('checkbox',{name:'Hold replies'})).not.toBeChecked();
  assert.deepEqual(errors,[]);
  console.log('Verified offline drawing, search, preview, supplier retry, revocation and reset in Chrome', browser.version());
} finally {
  await browser.close();
}
