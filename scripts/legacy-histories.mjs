import {readdir, readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const json = async path => JSON.parse(await readFile(path,'utf8'));

/** Expected states come exclusively from the original answers. A second call on
 * a settled JS promise and a cleanup are observation points. The CLI separately
 * checks that the reducer classifies these callbacks at the exact positions. */
export async function legacyHistories() {
  const names = (await readdir('examples')).sort();
  assert.equal(names.length,10);
  return Promise.all(names.map(async name => {
    const {actions} = await json(`examples/${name}/input.json`);
    const {history, ignored} = await json(`expected/${name}.json`);
    assert.equal(actions.length,history.length);
    const requests = new Map();
    const delivered = new Set();
    let selection;
    const steps = actions.map(([event,id,...params], i) => {
      const [,phase,content] = history[i];
      const expected = {phase, value:phase === 'ready' ? content : null, error:phase === 'error' ? content : null};
      let action;
      if (event === 'read') {
        const [view,plant,entity,revision] = params;
        const key = {view,plant,entity,revision,workspace:'studio',source:'examples',snapshot:'1',contract:'v1',accessEpoch:'local'};
        action = selection === JSON.stringify(key) ? {type:'refresh'} : {type:'select',key};
        selection = JSON.stringify(key);
        assert(!requests.has(id));
        requests.set(id,requests.size+1);
      } else if (event === 'finally' || delivered.has(id)) {
        action = {type:'observe'};
      } else if (event === 'ok' || event === 'error') {
        assert(requests.has(id));
        action = {type:'reply',request:requests.get(id),outcome:event,text:params[0]};
        delivered.add(id);
      } else {
        assert(['unmount','cancel'].includes(event));
        action = {type:event};
      }
      return {
        event: [name,i+1,event].join(' '), action, expected, starts:requests.size,
        requireCommit:action.type !== 'observe' && event !== 'unmount' && !ignored.includes(i+1),
      };
    });
    return {name,steps};
  }));
}
