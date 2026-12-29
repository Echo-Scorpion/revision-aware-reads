import assert from 'node:assert/strict';
import test from 'node:test';
import {decodeBalance} from '../consumer/balance.ts';

test('balance v1 rejects a new field before conversion can strip it and preserves zero text', () => {
  const zero = {on_hand:'0.00', held:0};
  assert.equal(decodeBalance(zero),'0.00');
  for (const broken of [
    {...zero,zone:'red'}, {...zero,held:-1}, {...zero,held:1.2},
    {...zero,on_hand:0}, {on_hand:'0.00'}, {held:0}, null, Object.create(zero),
  ]) assert.throws(()=>decodeBalance(broken),TypeError);
});
