import {test} from 'node:test';
import assert from 'node:assert/strict';
import {run, parse, showArgs, projectArgs, issueRef} from '../mods/kata-herdr/lib/kata.js';
import {resolveFolder} from '../mods/kata-herdr/lib/folder.js';

test('runner adds JSON before separator and preserves location', async () => {
  let call; await run(async (...args) => { call = args; return {code:0, stdout:'{"kata_api_version":1}'}; }, showArgs('-ref'), {folder:'/fixture',machine:'box',kata_home:'/tmp/a b'});
  assert.deepEqual(call, ['env',['KATA_HOME=/tmp/a b','kata','show','--json','--','-ref'],{cwd:'/fixture',on:'box'}]);
});
test('a failure reads as kata\'s own first line, a launch failure as the error', async () => {
  assert.throws(() => parse({code:1,stderr:JSON.stringify({error:{code:'issue_not_found',message:'issue not found\nmore'}})}), {message:'issue not found'});
  assert.throws(() => parse({code:1,stderr:JSON.stringify({error:{code:'daemon_api_too_old',kind:'usage',message:'m'}})}), {code:'daemon_api_too_old', kind:'usage'});
  assert.throws(() => parse({code:2,stderr:'plain failure'}), {message:'plain failure'});
  assert.throws(() => parse({code:0,stdout:'{"kata_api_version":2}'}), {message:/Unsupported kata JSON version: 2/});
  assert.throws(() => parse({code:0,stdout:'broken'}), {message:'Invalid kata JSON output'});
  const native = new Error('`herdr.exec`: cannot run kata: No such file or directory (os error 2)');
  await assert.rejects(run(async () => { throw native; }, ['list'], {}), {message:String(native)});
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
test('a pane opened by another Herdr client of the same core runs where its space is, as this client names it', () => {
  // The Windows app names the Linux core's space ubuntu-coder/sp1; the Linux app on that machine names it sp1, on this computer.
  const onWindows = [{id:'ubuntu-coder/sp1', folder:'/home/me', machine:'ubuntu-coder'}, {id:'sp9', folder:'C:/Users/me', machine:null}];
  const onLinux = [{id:'sp1', folder:'/home/me', machine:null}];
  const fromLinux = {folder:'/home/me/repo', machine:null, space:'sp1', issue:'web#ab12'};
  const fromWindows = {folder:'/home/me/repo', machine:'ubuntu-coder', space:'ubuntu-coder/sp1', issue:'web#ab12'};
  const windowsMachines = [{name:null}, {name:'ubuntu-coder'}], linuxMachines = [{name:null}];
  assert.deepEqual(resolveFolder(fromLinux, null, [], onWindows, windowsMachines), {folder:'/home/me/repo', machine:'ubuntu-coder'});
  assert.deepEqual(resolveFolder(fromWindows, null, [], onLinux, linuxMachines), {folder:'/home/me/repo', machine:null});
  // No folder (a terminal with no cwd): the space's.
  assert.deepEqual(resolveFolder({machine:'ubuntu-coder', space:'ubuntu-coder/sp1'}, null, [], onWindows, windowsMachines), {folder:'/home/me', machine:'ubuntu-coder'});
  // A terminal running on ubuntu-coder in a space of this computer: the machine the opener named, which this client knows.
  assert.deepEqual(resolveFolder({folder:'/srv', machine:'ubuntu-coder', space:'sp9'}, null, [], onWindows, windowsMachines), {folder:'/srv', machine:'ubuntu-coder'});
  // No space this client lists: a machine it doesn't list is this computer.
  assert.deepEqual(resolveFolder({folder:'/x', machine:'ubuntu-coder'}, null, [], [], linuxMachines), {folder:'/x', machine:null});
  assert.deepEqual(resolveFolder({folder:'/x', machine:'vps'}, null, [], [], [{name:null}, {name:'vps'}]), {folder:'/x', machine:'vps'});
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
