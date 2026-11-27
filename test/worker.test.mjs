import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
const gpui = new URL('./stubs/gpui.mjs', import.meta.url).href;
registerHooks({resolve: (specifier, context, next) => specifier === 'gpui-kit' || specifier === 'gpui-base' ? {url:gpui, shortCircuit:true} : next(specifier, context)});
const {workerState, runningCount, workerLine} = await import('../mods/kata-herdr/view/worker.js');
import {run} from '../mods/kata-herdr/lib/kata.js';

test('worker terminals respect machine and live state', () => {
  const terminals = [{address:'remote/a',state:'live',labels:{'kata.worker':'herdr-kata-123'}}, {address:'local',state:'live',labels:{'kata.worker':'herdr-kata-456'}}];
  assert.equal(workerState(terminals,'remote').live.length,1);
  assert.equal(workerState(terminals,null).live.length,1);
  assert.equal(workerState([],null).state,'none');
  assert.equal(workerState(null).state,'error');
  assert.equal(workerLine(workerState(null),null).text,'unknown');
});

test('running count uses the shared version checked parser', async () => {
  const exec = async () => ({code:0,stdout:JSON.stringify({kata_api_version:1,runs:[{status:'running'},{status:'failed'}]})});
  assert.equal(runningCount(await run(exec,['cron','run','list'],{})).count,1);
  assert.equal(runningCount({runs:[]}).count,0);
  await assert.rejects(run(async () => ({code:0,stdout:JSON.stringify({kata_api_version:2,runs:[]})}),[],{}), error => /Unsupported/.test(error.message));
});
