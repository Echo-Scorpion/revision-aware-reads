import { resolve } from 'node:path';
import { build } from 'vite';
import { chromium } from '@playwright/test';

/** A production bundle in a blank local document. No dev server or external requests. */
export async function fixture(entry, check, existingBrowser) {
  const result = await build({
    configFile:false, logLevel:'error', mode:'production',
    define: { 'process.env.NODE_ENV': '"production"' },
    build: { write:false, lib:{entry:resolve(entry), name:'ReadFixture', formats:['iife']} },
  });
  const code = [result].flat().flatMap(x => x.output).find(o => o.type === 'chunk' && o.isEntry)?.code;
  if (!code) throw new Error('Missing production entry.');
  const browser = existingBrowser ?? await chromium.launch({ channel:process.env.BROWSER_CHANNEL || 'chrome' });
  let page;
  try {
    // browser.newPage creates a new isolated context even for a warm session.
    page = await browser.newPage({serviceWorkers:'block'});
    const problems = [];
    page.on('pageerror', e => problems.push(e.message));
    page.on('console', m => { if (m.type()==='error') problems.push(m.text()); });
    await page.route('**/*', route => route.abort());
    await page.addScriptTag({content: code});
    if (problems.length) throw new Error(problems.join('\n'));
    const data = await check(page, browser.version());
    if (problems.length) throw new Error(problems.join('\n'));
    return data;
  } finally {
    if (existingBrowser) await page?.context().close();
    else await browser.close();
  }
}
