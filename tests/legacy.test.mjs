import assert from 'node:assert/strict';
import test from 'node:test';
import {legacyHistories} from '../scripts/legacy-histories.mjs';

test('keep every original action as a production checkpoint without fabricating a second settlement', async () => {
  const cases = await legacyHistories();
  assert.equal(cases.length,10);
  const aba = cases[0].steps;
  assert.equal(aba.length,7);
  assert.deepEqual(aba.map(s => s.starts),[1,2,3,3,3,3,3]);
  assert.deepEqual(aba.slice(3).map(s => s.expected.value),Array(4).fill('fresh'));
  assert.equal(aba[4].action.request,1);
  assert.equal(aba[5].action.request,2);
  assert.equal(aba[6].action.type,'observe');
  assert.equal(cases[2].steps[2].action.type,'refresh');
  assert.equal(cases[2].steps[3].action.type,'observe');
  assert.equal(cases[4].steps[3].expected.phase,'idle');
  assert.equal(cases[5].steps[2].expected.phase,'unmounted');
  assert.equal(cases[7].steps[1].expected.error,'offline');
  assert.equal(cases[8].steps[1].expected.value,'');
});
