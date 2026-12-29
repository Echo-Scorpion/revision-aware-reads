import {version} from 'react';
import {useSnapshotRead} from 'revision-aware-reads';
import {useQuerySnapshotRead} from 'revision-aware-reads/query';
import {cachedBom, adversarialHistory} from 'revision-aware-reads/testing';
import {replayReact} from 'revision-aware-reads/testing/react';
import {checkDrawing} from './guide-drawing.js';
import {checkPriority} from './priority.js';

window.audit = async function () {
  const reports = [];
  // Switch implementations at a mount boundary. Roll back by returning to the effect reader.
  for (const hook of [useSnapshotRead, useQuerySnapshotRead, useSnapshotRead]) {
    for (const steps of [cachedBom(),cachedBom(true),adversarialHistory(5),adversarialHistory(33)]) {
      const result = await replayReact(hook,steps);
      if (!result.timingAllowed) throw new Error(JSON.stringify(result.difference));
      reports.push([result.checked,result.starts]);
    }
  }
  const priority=[];
  for(const reader of [useSnapshotRead,useQuerySnapshotRead]) priority.push(await checkPriority(reader));
  return {version,reports,priority,example:await checkDrawing()};
};
