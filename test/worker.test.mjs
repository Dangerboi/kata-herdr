import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
const gpui = new URL('./stubs/gpui.mjs', import.meta.url).href;
registerHooks({resolve: (specifier, context, next) => specifier === 'gpui-kit' || specifier === 'gpui-base' ? {url:gpui, shortCircuit:true} : next(specifier, context)});
const {workerState, runningCount, workerLine, refusedStatus, pausedFrom, statusFallbackActive, shortTime, overflowNote, pauseLines} = await import('../mods/kata-herdr/view/worker.js');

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

test('filtered count pages, stale runs and pause show in the line', () => {
  const more = runningCount({runs:[{status:'running'}], next_before_uid:'x'}, true);
  assert.equal(workerLine({state:'none'}, more).text, 'no worker terminal · 100+ running in project');
  const moreStale = runningCount({runs:[{status:'running',staleness:{stale:true}}], next_before_uid:'x'}, true);
  assert.equal(workerLine({state:'none'}, moreStale).text, 'no worker terminal · 100+ running in project (1+ stale)');
  const stale = runningCount({runs:[{status:'running',staleness:{stale:true}},{status:'running'}]}, true);
  assert.equal(stale.stale, 1);
  assert.equal(workerLine({state:'live'}, stale).text, 'worker terminal live · 2 running in project (1 stale)');
  assert.equal(workerLine({state:'live'}, stale, {reason:'x'}).text, 'worker terminal live · cron paused · 2 running in project (1 stale)');
});

test('refusedStatus recognises an old kata', () => {
  assert.equal(refusedStatus({code:'daemon_api_too_old'}), true);
  assert.equal(refusedStatus({kind:'usage', message:'unknown flag: --status'}), true);
  assert.equal(refusedStatus({code:'issue_not_found'}), false);
});

test('pausedFrom reads project_pause', () => {
  assert.equal(pausedFrom({project_pause:null}), null);
  assert.equal(pausedFrom({}), null);
  const p = {paused_by:'a'};
  assert.equal(pausedFrom({project_pause:p}), p);
});

test('a refused --status is retried after the retry interval', () => {
  assert.equal(statusFallbackActive(null, 1e9), false);
  assert.equal(statusFallbackActive(1000, 1000 + 60000), true);
  assert.equal(statusFallbackActive(1000, 1000 + 5 * 60 * 1000), false);
});

test('overflow note does not undercount a full page', () => {
  const running = Array.from({length: 100}, () => ({status: 'running'}));
  assert.equal(overflowNote(runningCount({runs: running, next_before_uid: 'x'}, true)), '100+ running, 6 shown');
  assert.equal(overflowNote(runningCount({runs: running.slice(0, 8)}, true)), '2 more running');
  assert.equal(overflowNote(runningCount({runs: running.slice(0, 6)}, true)), null);
});

test('shortTime formats local minutes and passes junk through', () => {
  const d = new Date(2026, 11, 7, 9, 5, 30, 123);
  assert.equal(shortTime(d.toISOString()), '2026-12-07 09:05');
  assert.equal(shortTime('soon'), 'soon');
  assert.equal(shortTime(undefined), undefined);
});

test('pauseLines names an unreadable pause', () => {
  assert.deepEqual(pauseLines({reason: '', invalid: true}), ["Pause unreadable in kata; pause or resume the Project's cron again"]);
  assert.deepEqual(pauseLines({paused_by: 'me', reason: 'why'}), ['Paused by me', 'why']);
});
