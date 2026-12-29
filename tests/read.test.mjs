import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { runTrace, transition, idle } from '../dist/read.js';

test('new A stays visible through the first A success, B error and old cleanup', () => {
  const packet = JSON.parse(readFileSync('examples/01-a-b-a/input.json', 'utf8'));
  const expected = JSON.parse(readFileSync('expected/01-a-b-a.json', 'utf8'));
  assert.deepEqual(runTrace(packet), expected);
});

test('a late callback cannot settle twice or finish another request', () => {
  const read = ['read', 'first', 'drawing', 'west', '0007', 'A'];
  const pending = transition(idle, read);
  const ready = transition(pending, ['ok', 'first', '']);
  assert.equal(transition(ready, ['error', 'first', 'offline']), undefined);
  assert.deepEqual(transition(ready, ['finally', 'first']), ['first', 'ready', '']);
  assert.equal(transition(pending, ['finally', 'other']), undefined);
  assert.deepEqual(pending, ['first', 'loading', null]);
  assert.deepEqual(idle, [null, 'idle', null]);
});

test('an empty id and result are distinct from an idle view', () => {
  assert.deepEqual(
    runTrace({
      actions: [['read', '', 'search', '', 'a::b', ''], ['ok', '', ''], ['cancel'], ['finally', '']],
    }),
    {
      history: [
        ['', 'loading', null],
        ['', 'ready', ''],
        [null, 'idle', null],
        [null, 'idle', null],
      ],
      ignored: [4],
    },
  );
});

test('reject ambiguous or malformed traces without modifying the given packet', () => {
  const read = ['read', 'one', 'view', 'scope', 'entity', 'revision'];
  for (const actions of [[read, read], [['ok', 'id', 3]], [['read']], [['unmount'], read], [['done']]]) {
    const packet = { actions };
    const before = structuredClone(packet);
    assert.throws(() => runTrace(packet), /action/i);
    assert.deepEqual(packet, before);
  }
});

test('the CLI leaves stdout empty and gives an actionable error for invalid input', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'packet with spaces '));
  t.after(() => {
    unlinkSync(join(dir, 'input.json'));
    rmdirSync(dir);
  });
  writeFileSync(join(dir, 'input.json'), '{"actions":[["cancel",1]]}');
  const result = spawnSync(process.execPath, ['cli.mjs', dir], { encoding: 'utf8' });
  assert.notEqual(result.status, 0);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /action 1/i);
});
