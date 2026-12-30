import assert from 'node:assert/strict';
import test from 'node:test';
import * as reads from '../dist/use-revision-read.js';
import * as source from '../src/snapshot.ts';

const key = {view: 'drawing', workspace: 'draft', plant: 'west', entity: '0007', revision: 'A',
  source: 'catalog', snapshot: '9007199254740993', contract: 'parts.v1', accessEpoch: 'operator-1'};
const field = (value) => {
  if (typeof value !== 'string') throw new Error('Wrong type');
  return value;
};

test('readTextField requires own text and distinguishes null, omission and an empty value', () => {
  const {readTextField} = source;
  assert.equal(typeof readTextField, 'function');
  const receipt = {quantity:'000.00', clearedOn:null, other:3};
  assert.equal(readTextField(receipt, 'quantity'), '000.00');
  assert.equal(readTextField(receipt, 'clearedOn', 'nullable'), null);
  assert.equal(readTextField({label:''}, 'label', 'nullable'), '');
  assert.equal(readTextField({part:'0007'}, 'part'), '0007');
  assert.throws(() => readTextField(receipt, 'clearedOn'), TypeError);
  for (const raw of [null, 'text', {}, {quantity:undefined}, {quantity:0}, {quantity:false},
    Object.create(receipt), Object.assign([],receipt)]) {
    assert.throws(() => readTextField(raw, 'quantity'), TypeError);
    assert.throws(() => readTextField(raw, 'quantity', 'nullable'), TypeError);
  }
});

test('a field decoder only sees matching replies and reads each requested value once', () => {
  let reads = 0;
  const body = Object.defineProperty({quantity:'0'}, 'clearedOn', {
    get() { return ++reads === 1 ? null : 'changed'; },
  });
  const display = raw => source.readTextField(raw, 'quantity') + ' · ' +
    (source.readTextField(raw, 'clearedOn', 'nullable') ?? 'Pending');
  assert.throws(() => source.verifySnapshot(key, {key:{...key, snapshot:'9'}, data:body}, display),
    /does not match/);
  assert.equal(reads, 0);
  assert.equal(source.verifySnapshot(key, {key, data:body}, display), '0 · Pending');
  assert.equal(reads, 1);
  const broken = Object.defineProperty({quantity:'0'}, 'clearedOn', {
    get() { throw Error('unverified transport details'); },
  });
  for (const data of [{quantity:'0'}, broken]) {
    assert.throws(() => source.verifySnapshot(key, {key, data}, display),
      {message:'The response is incompatible with this reader. Check the data contract.'});
  }
});

test('a revised offer cannot borrow the saved draft or a previous cut of the same revision', async () => {
  const live = {...key, view:'supplier-quote', entity:'["S7","0007","Q-17"]',
    source:'offers', revision:'B', snapshot:'42', contract:'quote.v1'};
  const draft = {...live, source:'drafts', entity:'["D-9","S7","0007","Q-17"]',
    revision:'A', snapshot:'07'};
  const data = {price:'120.000', currency:'EUR', per:'10', terms:'Net 45'};
  const sent = [];
  const offer = (echo, body = data) => source.snapshotPlan({
    key:live, access:'granted',
    async load(request) {
      sent.push(request);
      return {key:echo, data:body};
    },
    decode: raw => ['price','currency','per','terms'].map(name => source.readTextField(raw,name)),
  }).load(new AbortController().signal);
  for (const echo of [draft, {...live, revision:'A'}, {...live, snapshot:'41'}]) {
    await assert.rejects(offer(echo), /does not match/);
  }
  const {terms, ...missing} = data;
  await assert.rejects(offer(live,missing), /incompatible/);
  assert.deepEqual(await offer(live), ['120.000','EUR','10','Net 45']);
  assert.deepEqual(sent, Array(5).fill(live));
});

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
