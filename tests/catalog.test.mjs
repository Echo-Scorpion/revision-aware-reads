import assert from 'node:assert/strict';
import test from 'node:test';
import {fixtureKey} from '../dist/testing.js';
import {verifySnapshot} from '../dist/use-revision-read.js';
import {sampleReply,decodeDesk,supplierEntity} from '../demo/catalog.ts';

test('a receipt is distinct from clearance, and its quantity keeps text precision', () => {
  const key={...fixtureKey('supplier-history'),snapshot:'41',entity:supplierEntity('S7','0007','90')};
  const raw=sampleReply(key,7);
  const data=verifySnapshot(key,raw,decodeDesk(key));
  assert.equal(data.request,7);
  assert.equal(data.receipts.length,3);
  assert.equal(data.receipts[0].clearedOn,null);
  assert.equal(data.receipts[0].quantity,'8.00');
  assert.equal(data.receipts[2].quantity,'0');
  for(const invalid of [undefined,1,false,'']) {
    const changed=structuredClone(raw);
    if(invalid===undefined) delete changed.data.receipts[0].clearedOn;
    else changed.data.receipts[0].clearedOn=invalid;
    assert.throws(() => verifySnapshot(key,changed,decodeDesk(key)),/incompatible/);
  }
  for (const bad of [8,'',null,'eight']) {
    const changed=structuredClone(raw);
    changed.data.receipts[0].quantity=bad;
    assert.throws(() => verifySnapshot(key,changed,decodeDesk(key)),/incompatible/);
  }
  for (const mode of ['invalid','old','unsupported']) {
    assert.throws(() => verifySnapshot(key,sampleReply(key,7,mode),decodeDesk(key)),/incompatible|does not match/);
  }
});

test('plant, workspace, part, window and supplier change fictional receipts independently', () => {
  const key={...fixtureKey('supplier-history'),snapshot:'41',entity:supplierEntity('S7','0007','30')};
  const rows = delta => sampleReply({...key,...delta},4).data.receipts;
  const base = rows({});
  assert.equal(base.length,2);
  for(const delta of [{plant:'east'},{workspace:'lab'},
    {entity:supplierEntity('S8','0007','30')},{entity:supplierEntity('S7','0012','30')},
    {entity:supplierEntity('S7','0007','90')}]) assert.notDeepEqual(rows(delta),base);
});

test('unsupported representations fail for drawings and search, even with matching keys', () => {
  for(const view of ['drawing','search']) {
    const key={...fixtureKey(view),snapshot:'41'};
    const reply=sampleReply(key,7);
    const data=verifySnapshot(key,reply,decodeDesk(key));
    if(view==='drawing') assert.equal(data.quantity,'4');
    else assert.deepEqual(data.matches.map(x => x.code),['0007','0012']);
    assert.throws(() => verifySnapshot(key,sampleReply(key,7,'invalid'),decodeDesk(key)),/incompatible/);
    assert.throws(() => verifySnapshot(key,{key,data:{...reply.data,kind:'other'}},decodeDesk(key)),/incompatible/);
  }
});

test('each displayed field belongs to its payload and each result occupies a real row',()=>{
  for(const view of ['drawing','search','supplier-history']){
    const key={...fixtureKey(view),snapshot:'41'};
    if(view==='supplier-history')key.entity=supplierEntity('S7','0007','90');
    const {data}=sampleReply(key,7);
    const verify=body=>verifySnapshot(key,{key,data:body},decodeDesk(key));
    function inherited(row,wrap){
      for(const field of Object.keys(row)){
        const changed=Object.assign(Object.create({[field]:row[field]}),row);
        delete changed[field];
        assert.throws(()=>verify(wrap(changed)),/incompatible/,view+' inherited '+field);
      }
    }
    inherited(data,body=>body);
    if(view==='drawing')continue;
    const list=view==='search'?'matches':'receipts';
    const row=data[list][0];
    inherited(row,body=>({...data,[list]:[body]}));
    const hole=[row,,row];
    const fromPrototype=Object.setPrototypeOf([row,,row],Object.assign([],{1:row}));
    for(const rows of [hole,fromPrototype]){
      assert.throws(()=>verify({...data,[list]:rows}),/incompatible/);
    }
    assert.deepEqual(verify({...data,[list]:[]})[list],[]);
  }
});
