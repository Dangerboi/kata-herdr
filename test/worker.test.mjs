import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
const gpui = new URL('./stubs/gpui.mjs', import.meta.url).href;
registerHooks({resolve: (specifier, context, next) => specifier === 'gpui-kit' || specifier === 'gpui-base' ? {url:gpui, shortCircuit:true} : next(specifier, context)});
const {workerState, runningCount, workerLine} = await import('../mods/kata-herdr/view/worker.js');

test('worker terminals respect machine and live state', () => {
  const terminals = [{address:'remote/a',state:'live',labels:{'kata.worker':'herdr-kata-123'}}, {address:'local',state:'live',labels:{'kata.worker':'herdr-kata-456'}}, {address:'remote/dead',state:'finished',labels:{'kata.worker':'herdr-kata-dead'}}, {address:'remote/other',state:'live',labels:{'kata.worker':'other'}}];
  assert.equal(workerState(terminals,'remote').live.length,1);
  assert.equal(workerState(terminals,null).live.length,1);
  assert.equal(workerState([],null).state,'none');
  assert.equal(workerState(null).state,'error');
  assert.equal(workerLine(workerState(null),null).text,'unknown');
});

test('running count includes only running records', () => {
  assert.equal(runningCount({runs:[{status:'running'},{status:'failed'}]}).count,1);
  assert.equal(runningCount({runs:[]}).count,0);
});

test('worker summary distinguishes machine terminals and project runs', () => {
  const runs = runningCount({runs:[{status:'running'}, {status:'failed'}]});
  assert.equal(workerLine({state:'live'},runs).text,'worker terminal live · 1 running in project');
  assert.equal(workerLine({state:'none'},runs).text,'no worker terminal · 1 running in project');
});
