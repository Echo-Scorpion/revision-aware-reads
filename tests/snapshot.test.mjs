import assert from 'node:assert/strict';
import test from 'node:test';
import * as reads from '../dist/use-revision-read.js';

const key = {view: 'drawing', workspace: 'draft', plant: 'west', entity: '0007', revision: 'A',
  source: 'catalog', snapshot: '9007199254740993', contract: 'parts.v1', accessEpoch: 'operator-1'};
const field = (value) => {
  if (typeof value !== 'string') throw new Error('Wrong type');
  return value;
};

test('an echoed revision is insufficient when the selection, source cut or decoder changed', () => {
  assert.equal(typeof reads.verifySnapshot, 'function');
  assert.equal(reads.verifySnapshot(key, {key, data: ''}, field), '');
  for (const name of Object.keys(key)) {
    const other = {...key, [name]: name === 'snapshot' ? '9007199254740992' : 'other'};
    assert.throws(() => reads.verifySnapshot(key, {key:other, data:'old'}, field), /does not match/);
  }
  assert.throws(() => reads.verifySnapshot(key, {key, data:0}, field), /incompatible/);
});

test('the selection tuple has no implicit dimensions, lossy separators or accepted missing fields', () => {
  assert.notEqual(reads.snapshotIdentity({...key, plant:'a,b', entity:'c'}),
    reads.snapshotIdentity({...key, plant:'a', entity:'b,c'}));
  assert.throws(() => reads.snapshotIdentity({...key,range:'90 days'}), /complete/);
  assert.throws(() => reads.snapshotIdentity({...key,snapshot:42}), /complete/);
  assert.throws(() => reads.verifySnapshot(key, {key:{...key,range:90},data:'A'}, field), /does not match/);
  assert.throws(() => reads.verifySnapshot(key, Object.create({key,data:'A'}), field), /does not match/);
  assert.throws(() => reads.verifySnapshot(key, {key}, () => 'guessed'), /incompatible/);
  assert.throws(() => reads.verifySnapshot(key, {key, data:'A'}, () => undefined), /incompatible/);
  assert.equal(reads.verifySnapshot(key, {key, data:null, extra:'v1'}, x => x), null);
  assert.equal(reads.verifySnapshot(key, {key, data:0}, x => x), 0);
});

test('a synchronous decoder cannot return a promise that bypasses validation', () => {
  assert.throws(() => reads.verifySnapshot(key,{key,data:2},async value=>value), /incompatible/);
  assert.throws(() => reads.verifySnapshot(key,{key,data:null},()=>({then(){}})), /incompatible/);
});

test('a throwing reply key is an unusable echo and cannot disclose an arbitrary diagnostic',()=>{
  const fail=()=>{throw Error('unverified diagnostic')};
  const badKey=Object.defineProperty({...key},'plant',{get:fail});
  for(const reply of [Object.defineProperty({data:''},'key',{get:fail}),{key:badKey,data:''}]){
    let decoded=false;
    assert.throws(()=>reads.verifySnapshot(key,reply,()=>{decoded=true;return 'wrong'}),
      {message:'The response does not match the requested snapshot. Refresh the selection.'});
    assert.equal(decoded,false);
  }
});
