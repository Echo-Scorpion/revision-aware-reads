import {registerHooks} from 'node:module';
import {pathToFileURL} from 'node:url';
import {resolve,sep} from 'node:path';
import {existsSync} from 'node:fs';
import assert from 'node:assert/strict';

// Fail if the source repository or a parent installation would mask a missing dependency.
const prefix = pathToFileURL(resolve('.') + sep).href;
registerHooks({
  resolve(specifier,context,next) {
    const value = next(specifier,context);
    if (value.url.startsWith('file:') && !value.url.startsWith(prefix)) {
      throw new Error('Unexpected import outside isolated consumer for ' + specifier);
    }
    return value;
  },
});
const mode = process.argv[2];
const kit = await import('revision-aware-reads/testing');
const trace = await import('revision-aware-reads/trace');
assert.equal(kit.cachedBom().length,8);
assert.equal(trace.runTrace({actions:[['cancel']]}).history.length,1);
if (mode !== 'full') {
  assert.equal(existsSync('node_modules/@tanstack/react-query'),false);
  assert.equal(existsSync('node_modules/react-dom'),false);
}
if (mode === 'pure') {
  assert.equal(existsSync('node_modules/react'),false);
} else {
  assert.equal(typeof (await import('revision-aware-reads')).useSnapshotRead,'function');
}
if (mode === 'full') {
  assert.equal(typeof (await import('revision-aware-reads/query')).useQuerySnapshotRead,'function');
  assert.equal(typeof (await import('revision-aware-reads/testing/react')).replayReact,'function');
}
