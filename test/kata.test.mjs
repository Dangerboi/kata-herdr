import {test} from 'node:test';
import assert from 'node:assert/strict';
import {run, parse, classify, listAll, showArgs} from '../mods/kata-herdr/lib/kata.js';
import {visibleRows, reveal, nest, flatten} from '../mods/kata-herdr/lib/tree.js';
import {resolveFolder, canRecover, recoveredFolder} from '../mods/kata-herdr/lib/folder.js';
import {age, when, dateBadge} from '../mods/kata-herdr/lib/format.js';

test('runner adds JSON before separator and preserves location', async () => {
  let call; await run(async (...args) => { call = args; return {code:0, stdout:'{"kata_api_version":1}'}; }, showArgs('-ref'), {folder:'/fixture',machine:'box',kata_home:'/tmp/a b'});
  assert.deepEqual(call, ['env',['KATA_HOME=/tmp/a b','kata','show','--json','--','-ref'],{cwd:'/fixture',on:'box'}]);
});
test('duplicate refusal exposes safe candidate refs', () => {
  assert.throws(() => parse({code:5, stderr:JSON.stringify({error:{code:'duplicate_candidates', message:'Existing issue', hint:'pass --force-new', data:{candidates:[{qualified_id:'other#abcd'}, {qualified_id:'雪 team#abcd'}, {qualified_id:'a#team#abcd'}, {qualified_id:'bad\nref'}, {qualified_id:'bad\u0085#abcd'}, {qualified_id:''}, {qualified_id:42}]}}})}), error => {
    assert.equal(error.message, 'Existing issue'); assert.deepEqual(error.candidates, ['other#abcd','雪 team#abcd','a#team#abcd']); return true;
  });
});
test('list uses the expected argv and rejects incomplete responses without a cursor', async () => {
  let call;
  await listAll(async (_, args) => { call = args; return {code:0,stdout:'{"kata_api_version":1,"issues":[],"complete":true}'}; }, {}, ['list','--all']);
  assert.deepEqual(call, ['list','--all','--sort','created','--limit','0','--json']);
  await assert.rejects(listAll(async () => ({code:0,stdout:'{"kata_api_version":1,"issues":[],"complete":false}'}), {}), {message:'Incomplete kata list: cursor pagination unavailable'});
});
test('only cap-sized undecodable pages retry and retain reduced size', async () => {
  const calls = [];
  const exec = async (_, args) => {
    const limit = Number(args[args.indexOf('--limit') + 1]); calls.push(limit);
    if (limit === 0 || limit > 16) return {code:0, stdout:'é'.repeat(4194303) + '\ufffd'};
    return {code:0,stdout:JSON.stringify({kata_api_version:1,issues:[{uid:calls.length}],complete:calls.length === 5,next_cursor:'next'})};
  };
  const page = {limit:0};
  assert.equal((await listAll(exec, {}, ['list','--all'], page)).length, 2);
  assert.deepEqual(calls, [0,64,32,16,16]);
  assert.equal(page.limit, 16);
  await assert.rejects(listAll(async () => ({code:0,stdout:'broken'}), {}), {message:'Invalid kata JSON output'});
  const attempts = [], oversized = async (_, args) => { attempts.push(Number(args[args.indexOf('--limit') + 1])); return {code:0,stdout:'x'.repeat(8388608)}; };
  const single = {limit:0};
  await assert.rejects(listAll(oversized, {}, undefined, single), {message:'Kata list output exceeds the 8 MiB transport limit for a single issue', limit:true});
  assert.deepEqual(attempts, [0,64,32,16,8,4,2,1]);
});
test('learned page size persists across calls while fresh callers start unlimited', async () => {
  const calls = [], clipped = 'x'.repeat(8388608);
  const exec = async (_, args) => {
    const limit = Number(args[args.indexOf('--limit') + 1]);
    const cursor = args[args.indexOf('--cursor') + 1];
    calls.push({limit, args});
    if (limit === 0) return {code:0, stdout:clipped};
    return {code:0, stdout:JSON.stringify({kata_api_version:1, issues:[{uid:cursor === 'opaque / +=' ? 'b' : 'a'}], complete:cursor === 'opaque / +=', next_cursor:'opaque / +='})};
  };
  const page = {limit:0}, query = ['list','--status','open'];
  for (const state of [page, page, {limit:0}]) assert.deepEqual((await listAll(exec, {}, query, state)).map(i => i.uid), ['a','b']);
  assert.deepEqual(calls.map(c => c.limit), [0,64,64,64,64,0,64,64]);
  assert.ok(calls.every(c => c.args.slice(0,3).join(' ') === 'list --status open'));
  assert.ok(calls.some(c => c.args.includes('opaque / +=')));
});
test('structured errors preserve causes', () => {
  for (const [code,kind] of [['project_not_initialized','unbound'],['daemon_unavailable','unreachable'],['issue_not_found','other']]) assert.throws(() => parse({code:1,stderr:JSON.stringify({error:{code,message:'/not found/repo'}})}), {kind,code});
  const message = 'paginated list requires daemon API 0.27.0 or newer; this daemon reports 0.26.0; upgrade the daemon';
  assert.throws(() => parse({code:2, stderr:JSON.stringify({error:{code:'daemon_api_too_old', message}})}), {kind:'other', code:'daemon_api_too_old', message});
  assert.throws(() => parse({code:0,stdout:'{"kata_api_version":2}'}), {kind:'other'});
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
test('folded selection picks visible ancestor without changing folds; reveal is explicit', () => {
  const issues = [{uid:'p',qualified_id:'p'}, {uid:'c',qualified_id:'c',parent:{qualified_id:'p'}}, {uid:'g',qualified_id:'g',parent:{qualified_id:'c'}}, {uid:'o',qualified_id:'o',parent:{qualified_id:'missing'}}];
  const folded = new Set(['p','c']);
  let rows = flatten(nest(issues), folded);
  assert.deepEqual(visibleRows(issues,rows,'g').rows.map(r => [r.issue.uid,r.depth]), [['p',0],['o',0]]);
  assert.equal(visibleRows(issues,rows,'g').selected, 'p'); assert.deepEqual([...folded], ['p','c']);
  reveal(issues,issues[2],folded); assert.equal(folded.size,0);
  rows = flatten(nest(issues), folded);
  assert.equal(visibleRows(issues,rows,'deleted').selected,'p');
});
test('folder and machine are paired and explicit null stays local', () => {
  const f={space:'s',tab:'t',pane:'mod'}, panes=[{pane:'remote/p1',tab:'t',terminal:'remote/t1',cwd:'/terminal'}], spaces=[{id:'s',folder:'/space',machine:'space'}];
  assert.deepEqual(resolveFolder({},f,panes,spaces),{folder:'/terminal',machine:'remote'});
  assert.deepEqual(resolveFolder({folder:'/override',machine:null},f,panes,spaces),{folder:'/override',machine:null});
  assert.deepEqual(resolveFolder({folder:'/override'},f,panes,spaces),{folder:'/override',machine:null});
  assert.deepEqual(resolveFolder({machine:'box'},f,panes,spaces),{folder:'',machine:'box'});
  assert.deepEqual(resolveFolder({},f,[{pane:'local',tab:'t',terminal:true,cwd:'/other',machine:'box'}],spaces),{folder:'/other',machine:'box'});
  assert.deepEqual(resolveFolder({}, {...f,cwd:'/focused',terminal:'box/t'},panes,spaces),{folder:'/focused',machine:'box'});
  assert.equal(canRecover({}, f, []), true);
  assert.equal(canRecover({folder:'/explicit'}, f, []), false);
  assert.equal(canRecover({machine:null}, f, []), false);
  assert.equal(canRecover({}, f, panes), false);
  assert.deepEqual(recoveredFolder({},f,panes,spaces), {folder:'/terminal',machine:'remote'});
  assert.equal(recoveredFolder({}, {...f,tab:'unrelated'},panes,spaces), null);
});
test('date formatting', () => {
  const now=new Date(2026,10,27,12,30).getTime();
  assert.equal(age(new Date(now-240000).toISOString(),now),'4m ago'); assert.equal(when(new Date(now).toISOString(),now),'12:30');
  assert.deepEqual(dateBadge(new Date(2026,10,25).toISOString(),null,now),{kind:'overdue',days:2});
});

test('named daemon is passed only on the selected invocation', async () => {
  const calls=[]; const exec=async (cmd,args) => {calls.push({cmd,args}); return {code:0,stdout:JSON.stringify({kata_api_version:1})};};
  await run(exec,['tokens','list'],{folder:'/fixture',daemon:'beta'});
  await run(exec,['tokens','list'],{folder:'/fixture'});
  assert.deepEqual(calls[0].args,['--daemon=beta','tokens','list','--json']);
  assert.deepEqual(calls[1].args,['tokens','list','--json']);
});
