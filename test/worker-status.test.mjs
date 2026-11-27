import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

// main.js imports Herdr's runtime modules; give node inert stand-ins so the pure helpers load.
const stub = 'export class View {} export const div = () => null, h_flex = () => null, v_flex = () => null, exec = (...args) => globalThis.workerRuntime.exec(...args), spaces = () => globalThis.workerRuntime.spaces, terminals = () => globalThis.workerRuntime.terminals, theme = () => ({}), props = () => globalThis.workerRuntime.props, checking = () => false, openOverlay = null, closeOverlay = null;';
registerHooks({resolve: (s, c, next) => ['gpui-kit', 'gpui-base', 'herdr'].includes(s) ? {url: 'data:text/javascript,' + encodeURIComponent(stub), shortCircuit: true} : next(s, c)});
globalThis.workerRuntime = {spaces: [], terminals: [], props: {}, exec: () => { throw Error("unexpected exec"); }};
const {default: KataWorker, resolveContext, machineOf, workerTerminals, runSummary, runListCall, workerText, runsText, statusLine} = await import('../mods/kata-herdr-worker/main.js');

// Shapes recorded from hc 0.1.22 (`hc get --json`) and kata v0.24.0 (`kata cron run list --json`) in a temp fixture.
const worker = {address: 't1', name: 'herdr-kata-0badc0de', labels: {'kata.worker': 'herdr-kata-0badc0de'}, state: 'live'};
const shell = {address: 't2', labels: {'herdr.space': 's1', 'herdr.tab': 'a'}, state: 'live'};
const run = (n, status) => ({id: n, uid: `01M8F4C00000000000000000${String(n).padStart(2, '0')}`, project_id: 2, status, executor_label: 'fixture-executor', workflow_name: 'fixture-wf'});
const mixed = {kata_api_version: 1, runs: ['cancelled', 'failed', 'succeeded', 'unknown', 'running', 'running'].map((s, i) => run(6 - i, s))};
const ok = body => ({code: 0, stdout: JSON.stringify({kata_api_version: 1, ...body}), stderr: ''});

test('worker terminals: empty, labeled live, finished, other machines, bad labels', () => {
  assert.equal(workerTerminals([]).state, 'none');
  assert.equal(workerTerminals([shell]).state, 'none');
  assert.equal(workerTerminals([shell, worker]).state, 'live');
  assert.equal(workerTerminals([{...worker, state: 'finished'}]).state, 'finished');
  assert.equal(workerTerminals([{...worker, state: 'finished'}, {...worker, address: 't3'}]).live.length, 1);
  assert.equal(workerTerminals([{...worker, address: 'vps/t1'}]).state, 'none');
  assert.equal(workerTerminals([{...worker, address: 'vps/t1'}], 'vps').state, 'live');
  assert.equal(machineOf({address: 'vps/t9'}), 'vps');
  assert.equal(machineOf({address: 't9'}), null);
  for (const value of ['herdr-kata-', 'herdr-kata-XYZ12345', 'other', 'herdr-kata-0badc0de0']) assert.equal(workerTerminals([{...worker, labels: {'kata.worker': value}}]).state, 'none', value);
  assert.equal(workerTerminals([{address: 't1', name: 'herdr-kata-0badc0de', state: 'live'}]).state, 'none', 'name alone is not the label');
  assert.equal(workerTerminals(undefined).state, 'error');
});

test('run summaries: counts, empty, paging and errors stay distinct', () => {
  const r = runSummary(ok(mixed));
  assert.deepEqual(r.counts, {running: 2, succeeded: 1, failed: 1, cancelled: 1, unknown: 1});
  assert.equal(r.total, 6);
  assert.equal(r.more, false);
  assert.deepEqual(r.open.map(x => x.status), ['unknown', 'running', 'running']);
  assert.equal(runSummary(ok({...mixed, runs: [run(1, 'queued')]})).other, 1);
  assert.equal(runSummary(ok({...mixed, next_before_uid: 'x'})).more, true);
  const empty = runSummary(ok({kata_api_version: 1, runs: []}));
  assert.equal(empty.state, 'ok');
  assert.equal(empty.total, 0);
  const notInit = {code: 4, stdout: '{"error":{"kind":"not_found","code":"project_not_initialized","message":"no .kata.toml ancestor and no git ancestor","exit_code":4}}', stderr: ''};
  assert.deepEqual(runSummary(notInit), {state: 'error', error: 'no .kata.toml ancestor and no git ancestor'});
  assert.equal(runSummary({code: 1, stdout: '', stderr: 'daemon unreachable\nmore'}).error, 'daemon unreachable');
  assert.equal(runSummary({code: 0, stdout: 'not json', stderr: ''}).state, 'error');
  assert.equal(runSummary({code: 0, stdout: '{"kata_api_version":1}', stderr: ''}).state, 'error');
  assert.equal(runSummary(null).state, 'error');
  assert.match(runSummary(ok({kata_api_version: 2, runs: []})).error, /Unsupported/);
  assert.match(runSummary({code:0, stdout:'{"runs":[]}'}).error, /missing/);
});

test('copy reports visible facts only', () => {
  const live = workerTerminals([worker]);
  const none = workerTerminals([]);
  assert.equal(statusLine(live, runSummary(ok(mixed))), '● worker terminal live · 2 running · 1 unknown');
  assert.equal(statusLine(none, runSummary(ok({runs: []}))), '○ no worker terminal · no runs recorded');
  assert.equal(statusLine(workerTerminals([{...worker, state: 'finished'}]), runSummary(ok({runs: [run(1, 'succeeded')]}))), '○ worker terminal finished · none running');
  assert.equal(statusLine(workerTerminals(null), {state: 'error', error: 'x'}), '? terminals unavailable · runs unavailable');
  assert.equal(workerText(workerTerminals([worker, {...worker, address: 't4'}])).text, '2 worker terminals live');
  assert.equal(runsText({state: 'loading'}).text, 'runs …');
  assert.equal(runsText({state: 'unset'}).text, 'no project folder');
  assert.equal(runsText(runSummary(ok({runs: [run(1, 'running')], next_before_uid: 'x'}))).text, '1 running (newest 100)');
  for (const w of [live, none]) for (const r of [runSummary(ok(mixed)), {state: 'error'}]) assert.doesNotMatch(statusLine(w, r), /held|hold|stopped|daemon|pid/i);
});

test('run list call: argv only, cwd, project, machine and fixture home', () => {
  assert.deepEqual(runListCall({folder: '/repo'}), {command: 'kata', args: ['cron', 'run', 'list', '--json', '--limit', '100'], options: {timeout: 10000, cwd: '/repo'}});
  assert.deepEqual(runListCall({folder: '/r', project: 'p; rm -rf /', machine: 'vps'}).args.slice(-2), ['--project', 'p; rm -rf /']);
  assert.equal(runListCall({folder: '/r', machine: 'vps'}).options.on, 'vps');
  assert.deepEqual(runListCall({folder: '/r', kata_home: '/tmp/k'}).args.slice(0, 3), ['KATA_HOME=/tmp/k', 'kata', 'cron']);
  assert.equal(runListCall({folder: '/r', kata_home: '/tmp/k'}).command, 'env');
});


test('active space supplies folder and machine together; explicit locations stay fixed', () => {
  const spaces = [{active: true, folder: '/remote', machine: 'vps'}];
  assert.deepEqual(resolveContext({}, spaces), {folder: '/remote', machine: 'vps'});
  assert.deepEqual(resolveContext({folder: '/fixture'}, spaces), {folder: '/fixture', machine: null});
  assert.deepEqual(resolveContext({machine: null}, spaces), {folder: undefined, machine: null});
  assert.deepEqual(resolveContext({folder: '/popup', machine: 'other', detail: true}, spaces), {folder: '/popup', machine: 'other', detail: true});
  assert.deepEqual(resolveContext({}, []), {folder: undefined, machine: null});
});

test('context switches clear old results and discard out-of-order requests', async () => {
  const pending = [];
  const calls = [];
  const rt = globalThis.workerRuntime;
  rt.props = {};
  rt.spaces = [{active: true, folder: '/one', machine: null}];
  rt.terminals = [worker, {...worker, address: 'vps/t1'}];
  rt.exec = (...args) => { calls.push(args); return new Promise(resolve => pending.push(resolve)); };
  const tasks = [];
  const cx = {timer: {every: () => {}}, spawn: fn => { const task = fn(cx); tasks.push(task); return task; }, notify: () => {}, sleep: async () => {}};
  const view = new KataWorker();
  view.init({}, cx);
  assert.equal(calls[0][2].cwd, '/one');
  assert.equal(view.worker().live[0].address, 't1');
  rt.spaces = [{active: true, folder: '/two', machine: 'vps'}];
  assert.equal(view.syncContext(), true);
  assert.equal(view.runs.state, 'loading');
  assert.equal(view.worker().live[0].address, 'vps/t1');
  view.refresh(cx);
  assert.equal(calls[1][2].cwd, '/two');
  assert.equal(calls[1][2].on, 'vps');
  pending[1](ok({runs: [run(1, 'running')]}));
  await tasks[1];
  pending[0](ok({runs: []}));
  await tasks[0];
  assert.equal(view.runs.counts.running, 1);
  rt.spaces = [];
  assert.equal(view.syncContext(), true);
  assert.equal(view.runs.state, 'unset');
  view.refresh(cx);
  assert.equal(calls.length, 2);
});

test('initially absent space recovers and a switch before completion starts a fresh query', async () => {
  const rt = globalThis.workerRuntime;
  rt.props = {};
  rt.spaces = [];
  const pending = [];
  rt.exec = (...args) => new Promise(resolve => pending.push({args, resolve}));
  const tasks = [];
  const cx = {timer: {every: () => {}}, spawn: fn => { const task = fn(cx); tasks.push(task); return task; }, notify: () => {}};
  const view = new KataWorker();
  view.init({}, cx);
  assert.equal(view.runs.state, 'unset');
  rt.spaces = [{active: true, folder: '/one', machine: null}];
  view.refresh(cx);
  rt.spaces = [{active: true, folder: '/two', machine: null}];
  pending[0].resolve(ok({runs: []}));
  await tasks[0];
  assert.equal(pending[1].args[2].cwd, '/two');
  assert.equal(view.runs.state, 'loading');
  pending[1].resolve(ok({runs: [run(1, 'unknown')]}));
  await tasks[1];
  assert.equal(view.runs.counts.unknown, 1);
});
