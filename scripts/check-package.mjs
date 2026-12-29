import assert from 'node:assert/strict';
import {copyFile, cp, mkdir, readFile, readdir, writeFile} from 'node:fs/promises';
import {join, relative} from 'node:path';
import {createHash} from 'node:crypto';
import {scratch,npm,node,install,tsc} from './local.mjs';
import {fixture} from './fixture.mjs';

const work = await scratch('package');
const entry = 'revision-aware-reads';
const json = async path => JSON.parse(await readFile(path,'utf8'));
const pkg = await json('package.json');
assert.equal(pkg.private,true);
assert.equal(pkg.license,'Apache-2.0');
const modules = ['read','legacy','intent','snapshot','invalidation','preview','query','use-revision-read',
  'testing','histories','testing-react'];
const original = (await readdir('expected')).sort();
assert.equal(original.length,10);
const expected = [
  ...original.flatMap(file=>['expected/'+file,'examples/'+file.slice(0,-5)+'/input.json']),
  'README.md','package.json','SPEC.md','cli.mjs','docs/usage.md','docs/cases.md',
  'LICENSE','NOTICE','THIRD_PARTY.md','SECURITY.md','CONTRIBUTING.md','CODE_OF_CONDUCT.md',
  'docs/revision-desk.png',
  ...modules.flatMap(name=>['.js','.d.ts'].map(ext=>'dist/'+name+ext)),
].sort();

const [pack] = JSON.parse(await npm(process.cwd(),[
  'pack','--json','--ignore-scripts','--offline','--pack-destination',work,
],{capture:true}));
assert.deepEqual(pack.files.map(file=>file.path).sort(),expected,'Unexpected archive contents');
const tar = join(work,pack.filename);
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const report = {
  file:pack.filename, sha256:digest(await readFile(tar)), bytes:pack.size, files:expected,
  node:process.version, react:[],
};
console.log('Audited',expected.length,'files in',relative('.',tar));

async function fresh(name) {
  const cwd=join(work,name);
  await mkdir(cwd);
  await writeFile(join(cwd,'package.json'),JSON.stringify({name:'local-'+name,private:true,type:'module'}));
  await copyFile('consumer/imports.mjs',join(cwd,'imports.mjs'));
  return cwd;
}

const plain = await fresh('verifier');
await install(plain,['file:../'+pack.filename]);
await node(plain,['imports.mjs','pure']);
const installed = join(plain,'node_modules',entry);
for(const file of expected) {
  const bytes = await readFile(join(installed,file));
  assert.equal(digest(bytes),digest(await readFile(file)),file+' changed in transit');
  if (!file.endsWith('.png')) {
    assert.doesNotMatch(bytes.toString('utf8'),/(?:[a-z]:[\\/]Users[\\/]|\/(?:home|Users)\/[^/]+\/|file:\/\/)/i);
  }
}
const output = JSON.parse(await node(plain,[join(installed,'cli.mjs'),join(process.cwd(),'examples','01-a-b-a')],{capture:true}));
assert.deepEqual(output,await json('expected/01-a-b-a.json'));
console.log('Verifier only and packed CLI passed with no React installed');
// Supply just React from the locked source checkout. This test must fail if
// either of the other optional peers is resolved through an ancestor.
await cp('node_modules/react',join(plain,'node_modules','react'),{recursive:true});
await node(plain,['imports.mjs','react']);
console.log('React reader loads without React DOM or Query');

const versions = process.argv.includes('--smoke') ? [pkg.devDependencies.react] :
  ['19.2.4','19.3.0',pkg.devDependencies.react];
for (const version of versions) {
  const cwd = await fresh('matrix-'+version);
  for (const file of ['package.json','package-lock.json']) {
    await copyFile(join('consumer','peers',version,file),join(cwd,file));
  }
  await npm(cwd,['ci','--ignore-scripts','--no-fund','--no-audit']);
  await install(cwd,['file:../'+pack.filename]);
  await node(cwd,['imports.mjs','full']);
  for (const file of ['typed.ts','matrix.mjs','priority.ts']) await copyFile('consumer/'+file,join(cwd,file));
  const examples=[];
  for (const doc of ['README.md','docs/usage.md']) {
    const body=await readFile(join(cwd,'node_modules',entry,doc),'utf8');
    for(const [,snippet] of body.matchAll(/```ts\r?\n([\s\S]*?)```/g)) {
      const file=snippet.includes('function checkDrawing(') ? 'guide-drawing.ts' : 'guide-'+examples.length+'.ts';
      examples.push(file);
      await writeFile(join(cwd,file),snippet);
    }
  }
  assert.equal(examples.length,4);
  await writeFile(join(cwd,'tsconfig.json'),JSON.stringify({
    compilerOptions:{target:'ES2022',module:'NodeNext',noEmit:true,strict:true,
      exactOptionalPropertyTypes:true,types:[],lib:['ES2022','DOM','DOM.Iterable']},
    files:['typed.ts','priority.ts',...examples],
  }));
  await node(cwd,[tsc,'-p','tsconfig.json','--pretty','false']);
  const data = await fixture(join(cwd,'matrix.mjs'),async (page,chrome) => ({
    ...await page.evaluate(()=>window.audit()), chrome,
  }));
  assert.equal(data.version,version,'React resolved from wrong consumer');
  const {example}=data;
  assert.deepEqual([example.timingAllowed,example.checked,example.starts],[true,26,11]);
  assert.equal(data.reports.length,12);
  assert.deepEqual(data.reports.slice(0,4),data.reports.slice(4,8));
  assert.deepEqual(data.reports.slice(0,4),data.reports.slice(8));
  assert.deepEqual(data.priority,Array(2).fill({cases:22,starts:54,samples:44}));
  report.react.push({version,chrome:data.chrome,passes:data.reports.length,
    example:{steps:example.checked,starts:example.starts},priority:data.priority});
  console.log('Passed React and DOM',version,'with Query, rollback, declarations and negative type tests');
}
await writeFile(join(work,'result.json'),JSON.stringify(report,null,2)+'\n');
console.log('Package evidence',relative('.',join(work,'result.json')));
