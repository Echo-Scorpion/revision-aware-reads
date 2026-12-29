import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { runTrace } from './dist/read.js';

try {
  if (process.argv.length !== 3) throw new Error('Usage: node cli.mjs <input-directory>');
  const input = await readFile(join(process.argv[2], 'input.json'), 'utf8');
  const result = runTrace(JSON.parse(input.replace(/^\uFEFF/, '')));
  process.stdout.write(JSON.stringify(result) + '\n');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
