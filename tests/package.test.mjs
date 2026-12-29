import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile,access} from 'node:fs/promises';

test('local ESM archive exposes the readers, verifier, DOM driver and original runner', async () => {
  const pkg=JSON.parse(await readFile('package.json','utf8'));
  assert.equal(pkg.private,true);
  assert.equal(pkg.license,'Apache-2.0');
  for (const name of ['LICENSE','NOTICE','THIRD_PARTY.md']) assert.ok(pkg.files.includes(name));
  assert.match(pkg.version,/^\d+\.\d+\.\d+-local\./);
  assert.deepEqual(Object.keys(pkg.exports).sort(),['.','./query','./testing','./testing/react','./trace']);
  for (const {types,import:entry} of Object.values(pkg.exports)) {
    assert.match(entry,/^\.\/dist\/[a-z-]+\.js$/);
    assert.equal(types,entry.replace(/\.js$/,'.d.ts'));
    await access(entry);
    await access(types);
  }
  for(const peer of ['react','react-dom','@tanstack/react-query']) {
    assert.equal(pkg.peerDependenciesMeta[peer].optional,true);
    assert.equal(pkg.dependencies?.[peer],undefined);
  }
  const plain = await import('revision-aware-reads/testing');
  assert.equal(plain.cachedBom().length,8);
  assert.equal(typeof (await import('revision-aware-reads')).useSnapshotRead,'function');
  assert.equal(typeof (await import('revision-aware-reads/query')).useQuerySnapshotRead,'function');
});
