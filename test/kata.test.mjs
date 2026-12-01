import {test} from 'node:test';
import assert from 'node:assert/strict';
import {run, parse, classify, showArgs, projectArgs, issueRef} from '../mods/kata-herdr/lib/kata.js';
import {resolveFolder} from '../mods/kata-herdr/lib/folder.js';

test('runner adds JSON before separator and preserves location', async () => {
  let call; await run(async (...args) => { call = args; return {code:0, stdout:'{"kata_api_version":1}'}; }, showArgs('-ref'), {folder:'/fixture',machine:'box',kata_home:'/tmp/a b'});
  assert.deepEqual(call, ['env',['KATA_HOME=/tmp/a b','kata','show','--json','--','-ref'],{cwd:'/fixture',on:'box'}]);
});
test('structured errors preserve causes', () => {
  for (const [code,kind] of [['project_not_initialized','unbound'],['daemon_unavailable','unreachable'],['issue_not_found','other']]) assert.throws(() => parse({code:1,stderr:JSON.stringify({error:{code,message:'/not found/repo'}})}), {kind,code});
  const message = 'paginated list requires daemon API 0.27.0 or newer; this daemon reports 0.26.0; upgrade the daemon';
  assert.throws(() => parse({code:2, stderr:JSON.stringify({error:{code:'daemon_api_too_old', message}})}), {kind:'other', code:'daemon_api_too_old', message});
  assert.throws(() => parse({code:0,stdout:'{"kata_api_version":2}'}), {kind:'other'});
  assert.throws(() => parse({code:0,stdout:'broken'}), {message:'Invalid kata JSON output'});
});
test('native missing-program launch error is classified without masking other failures', async () => {
  const native = new Error('`herdr.exec`: cannot run kata-fixture-deliberately-missing-program: No such file or directory (os error 2)');
  await assert.rejects(run(async () => { throw native; }, ['list'], {}), {kind:'missing', message:String(native)});
  // Retain compatibility with the older supported error form.
  assert.equal(classify(new Error('cannot start kata: program not found'), true), 'missing');
  assert.equal(classify(new Error('cannot start kata: invalid cwd'), true), 'other');
  assert.equal(classify(new Error('`herdr.exec`: cannot run kata: Permission denied (os error 13)'), true), 'other');
  assert.equal(classify(new Error('`herdr.exec`: invalid cwd: No such file or directory (os error 2)'), true), 'other');
});
test('folder and machine are paired and explicit null stays local', () => {
  const f={space:'s',tab:'t',pane:'mod'}, panes=[{pane:'remote/p1',tab:'t',terminal:'remote/t1',cwd:'/terminal'}], spaces=[{id:'s',folder:'/space',machine:'space'}];
  assert.deepEqual(resolveFolder({},f,panes,spaces),{folder:'/terminal',machine:'remote'});
  assert.deepEqual(resolveFolder({folder:'/override',machine:null},f,panes,spaces),{folder:'/override',machine:null});
  assert.deepEqual(resolveFolder({folder:'/override'},f,panes,spaces),{folder:'/override',machine:null});
  assert.deepEqual(resolveFolder({machine:'box'},f,panes,spaces),{folder:'',machine:'box'});
  assert.deepEqual(resolveFolder({},f,[{pane:'local',tab:'t',terminal:true,cwd:'/other',machine:'box'}],spaces),{folder:'/other',machine:'box'});
  assert.deepEqual(resolveFolder({}, {...f,cwd:'/focused',terminal:'box/t'},panes,spaces),{folder:'/focused',machine:'box'});
});
test('named daemon is passed only on the selected invocation', async () => {
  const calls=[]; const exec=async (cmd,args) => {calls.push({cmd,args}); return {code:0,stdout:JSON.stringify({kata_api_version:1})};};
  await run(exec,['tokens','list'],{folder:'/fixture',daemon:'beta'});
  await run(exec,['tokens','list'],{folder:'/fixture'});
  assert.deepEqual(calls[0].args,['--daemon=beta','tokens','list','--json']);
  assert.deepEqual(calls[1].args,['tokens','list','--json']);
});

test('the dialog opens an Issue by its Project name and short id, which kata show alone does not give', async () => {
  const answers = {show: {kata_api_version: 1, issue: {short_id: '78p1', project_id: 22}}, projects: {kata_api_version: 1, project: {id: 22, name: 'tern kata'}}};
  const calls = [];
  const exec = async (_cmd, args) => { calls.push(args); return {code: 0, stdout: JSON.stringify(answers[args[0]])}; };
  const shown = await run(exec, showArgs('#78p1'.slice(1)), {folder: '/fixture'});
  assert.equal(issueRef(shown, await run(exec, projectArgs(shown.issue.project_id), {folder: '/fixture'})), 'tern kata#78p1');
  assert.deepEqual(calls[1], ['projects', 'show', '--json', '--', '22']);
  assert.throws(() => issueRef(shown, {}), {message: /no Project/});
});
