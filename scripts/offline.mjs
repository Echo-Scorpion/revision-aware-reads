// Package the local demo for double-click use without a development server.
import { readFile, writeFile } from 'node:fs/promises';

const html = await readFile('dist/demo/index.html', 'utf8');
const script = html.match(/<script type="module"[^>]*src="(\/assets\/[^"]+\.js)"[^>]*><\/script>/);
const sheet = html.match(/<link rel="stylesheet"[^>]*href="(\/assets\/[^"]+\.css)"[^>]*>/);
if (!script || !sheet) throw new Error('Expected one demo module and stylesheet.');
const js = await readFile('dist/demo' + script[1], 'utf8');
const css = await readFile('dist/demo' + sheet[1], 'utf8');
if (css.includes('/assets/')) throw new Error('The offline demo needs embedded fonts.');
const notices = [
  await readFile('NOTICE', 'utf8'),
  await readFile('LICENSE', 'utf8'),
  'Vite runtime',
  (await readFile('node_modules/vite/LICENSE.md', 'utf8')).split('# Licenses of bundled dependencies')[0],
  'Rolldown runtime',
  await readFile('node_modules/rolldown/LICENSE', 'utf8'),
];
for (const name of [
  'react',
  'react-dom',
  'scheduler',
  '@tanstack/query-core',
  '@tanstack/react-query',
  '@fontsource-variable/inter',
  '@fontsource-variable/playfair-display',
]) {
  notices.push(name, await readFile(`node_modules/${name}/LICENSE`, 'utf8'));
}
const page = html
  .replace(script[0], () => `<script type="module">${js.replace(/<\/script/gi, '<\\/script')}</script>`)
  .replace(sheet[0], () => `<style>${css}</style>`)
  .replace(
    '</body>',
    () =>
      `<template id="licenses">${notices.join('\n').replaceAll('&', '&amp;').replaceAll('<', '&lt;')}</template></body>`,
  );
await writeFile('dist/demo/licenses.txt', notices.join('\n'));
await writeFile('dist/revision-desk.html', page);
