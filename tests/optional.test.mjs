import assert from 'node:assert/strict';
import test from 'node:test';
import * as reads from '../dist/use-revision-read.js';
import {searchPreview} from '../dist/preview.js';
import {fixtureKey} from '../dist/testing.js';

test('only explicitly requested exploratory search can use a recent identical snapshot', () => {
  const search = fixtureKey('search');
  const cached = {key:search, value:'0007', observedAt:200};
  assert.equal(typeof searchPreview, 'function');
  assert.deepEqual(searchPreview(search, cached, 100, 299), {
    label:'Preview · Previous search', value:'0007', observedAt:200, expiresAt:300,
  });
  for (const field in search) {
    assert.equal(searchPreview({...search,[field]:search[field]+'*'}, cached, 100, 225), null);
  }
  for (const key of [fixtureKey('supplier-history'),fixtureKey()]) {
    assert.equal(searchPreview(key, {...cached,key}, 100, 225), null);
  }
  for (const ttl of [undefined, null, -1, 0, Infinity, NaN]) {
    assert.equal(searchPreview(search, cached, ttl, 225),null);
  }
  for (const now of [199,300,301,NaN]) assert.equal(searchPreview(search,cached,100,now),null);
});

test('an invalidation is only a request to recheck locally and close is idempotent', () => {
  assert.equal(typeof reads.connectReadInvalidation, 'function');
  const messages = [];
  let receive, checks=0, closed=0;
  const connect = () => ({
    set onmessage(fn) {receive=fn;},
    postMessage: v => messages.push(v),
    close() {closed++;},
  });
  const channel = reads.connectReadInvalidation('sample', () => checks++, connect);
  assert.equal(channel.supported, true);
  channel.notify();
  assert.deepEqual(messages,['revision-reads:check:v1']);
  assert.equal(checks,0);
  for(const data of [{key:'sample',payload:'forged'},'wrong version',null]) receive({data});
  assert.equal(checks,0);
  receive({data:messages[0]});
  assert.equal(checks,1);
  const late=receive;
  channel.close();
  channel.close();
  late({data:messages[0]});
  channel.notify();
  assert.equal(checks,1);
  assert.equal(messages.length,1);
  assert.equal(closed,1);
  const unsupported = reads.connectReadInvalidation('sample', () => checks++, () => { throw Error(); });
  assert.equal(unsupported.supported,false);
  unsupported.notify();
  unsupported.close();
  assert.equal(checks,1);
});
