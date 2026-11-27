import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
const gpui = new URL('./stubs/gpui.mjs', import.meta.url).href;
const herdr = new URL('./stubs/herdr.mjs', import.meta.url).href;
registerHooks({resolve: (specifier, context, next) => specifier === 'herdr' ? {url:herdr, shortCircuit:true} :
  specifier === 'gpui-kit' || specifier === 'gpui-base' ? {url:gpui, shortCircuit:true} : next(specifier, context)});
const {default: Kata} = await import('../mods/kata-herdr/main.js');

test('edit conflict keeps the draft, then retries against the newly observed revisions', async () => {
  const calls = [], notices = [], signals = [], closed = [];
  const latest = {uid:'u', revision:1, content_revision:2, body:'theirs'};
  globalThis.herdrFixture = {
    exec: async (_cmd, args) => { calls.push(args); return {code:0, stdout: JSON.stringify({kata_api_version:1, issue: latest})}; },
    notify: n => notices.push(n), setShared: (...args) => signals.push(args), closeOverlay: id => closed.push(id),
  };
  const pane = new Kata();
  pane.context = {folder:'/fixture'};
  pane.card = {kind:'edit', invalid:() => null, values:() => ({ref:'p#id', body:'draft'})};
  pane.cardProps = {overlay:'overlay', issue:{short_id:'id'}};
  pane.cardStatus = {busy:false, loading:false, error:null, conflict:false};
  pane.openedIssue = {revision:1, content_revision:1, body:'old'};
  let task;
  const cx = {notify(){}, spawn(fn) { task = fn(cx); }};
  pane.saveCard(cx);
  pane.saveCard(cx);
  await task;
  assert.equal(calls.length, 1);
  assert.equal(pane.cardStatus.conflict, true);
  assert.equal(pane.card.values().body, 'draft');
  assert.deepEqual(closed, []);
  pane.saveCard(cx);
  await task;
  assert.deepEqual(calls[2], ['edit','--body=draft','--json','--','p#id']);
  assert.deepEqual(closed, ['overlay']);
  assert.equal(signals[0][0], 'kata-herdr.changed');
  assert.equal(notices[0].level, 'success');
});

test('close conflict acknowledges a new snapshot and rechecks it on retry', async () => {
  const calls = [], closed = [], signals = [];
  let latest = {revision:1, content_revision:1, body:'old', priority:1};
  globalThis.herdrFixture = {exec: async (_cmd, args) => {
    calls.push(args); return {code:0, stdout:JSON.stringify({kata_api_version:1, issue:latest})};
  }, notify(){}, setShared:(...x) => signals.push(x), closeOverlay:id => closed.push(id)};
  let revision = 1;
  const pane = new Kata(); pane.context = {}; pane.cardProps = {overlay:'o'};
  pane.card = {kind:'close', seed: issue => {revision = issue.revision;}, invalid:() => null,
    values:() => ({ref:'foreign#id', reason:'wontfix', message:'retained draft', revision})};
  pane.cardStatus = {busy:false,loading:false}; pane.openedIssue = latest;
  let task; const cx = {notify(){},spawn(fn){task=fn(cx);}};
  latest = {...latest, content_revision:2, body:'new'};
  pane.saveCard(cx); await task;
  assert.equal(pane.cardStatus.conflict, true); assert.equal(pane.card.values().message, 'retained draft');
  latest = {...latest, revision:2};
  pane.saveCard(cx); await task; assert.equal(pane.cardStatus.conflict, true); assert.equal(revision, 2);
  pane.saveCard(cx); await task;
  assert.ok(calls.at(-1).includes('--if-match=2')); assert.equal(pane.cardStatus.conflict, false);
  assert.deepEqual(closed, ['o']); assert.equal(signals.length, 1);
});

test('keys and buttons share qualified targets and action guards', () => {
  const pane = new Kata(), opened = [], writes = [];
  pane.state = {selected:'u', detail:{issue:{uid:'u',short_id:'same',status:'open',owner:''},comments:[{uid:'c'}]}, issues:[{uid:'u',qualified_id:'foreign#same',short_id:'same'}], focus:'detail',tab:'comments',commentIndex:0};
  pane.openCard = (kind, target) => opened.push([kind, target]); pane.quickWrite = (...args) => writes.push(args);
  const cx = {notify(){}};
  pane.key({keystroke:'shift-n'}, cx); pane.act('comment',cx); pane.key({keystroke:'r'},cx); pane.key({keystroke:'t'},cx);
  assert.equal(opened[0][1].parent.qualified_id, 'foreign#same');
  assert.equal(opened[1][1].issue.qualified_id, 'foreign#same');
  assert.equal(writes.length, 1); assert.equal(writes[0][1].qualified_id, 'foreign#same');
  pane.state.detail.issue.status = 'closed'; pane.key({keystroke:'x'},cx); pane.act('claim',cx); pane.act('reopen',cx);
  assert.equal(opened.length, 2); assert.equal(writes.length, 2);
});

test('a second quick action reports that a write is already running', () => {
  const notices=[]; globalThis.herdrFixture={notify:n => notices.push(n)};
  const pane=new Kata(); pane.writeBusy=true;
  pane.quickWrite('claim',{qualified_id:'p#id'},{});
  assert.match(notices[0].title,/still running/);
});

test('failed initial read retries without closing the card', async () => {
  let count = 0, seeded;
  globalThis.herdrFixture = {exec:async () => ++count === 1 ? {code:1,stderr:'offline'} : {code:0,stdout:JSON.stringify({kata_api_version:1,issue:{body:'old'}})}};
  const pane = new Kata(); pane.context = {}; pane.cardProps = {issue:{qualified_id:'p#id'}};
  pane.card = {kind:'edit',seed:i => seeded = i}; pane.cardStatus = {busy:false,loading:false};
  let task; const cx = {notify(){},spawn(fn){task=fn(cx);}};
  pane.readCard(cx); await task; assert.equal(pane.cardStatus.retryRead, true);
  pane.saveCard(cx); await task; assert.equal(pane.cardStatus.retryRead, false); assert.equal(seeded.body, 'old');
});

test('successful asynchronous save does not discard a later draft', async () => {
  let finish, draft = 'first'; const closed = [];
  globalThis.herdrFixture = {exec:() => new Promise(resolve => finish = resolve), setShared(){}, notify(){},closeOverlay:id => closed.push(id)};
  const pane = new Kata(); pane.context={}; pane.cardProps={overlay:'o'}; pane.cardStatus={};
  pane.card={kind:'comment',invalid:()=>null,values:()=>({ref:'p#i',body:draft})};
  let task; const cx={notify(){},spawn(fn){task=fn(cx);}};
  pane.saveCard(cx); draft='later'; finish({code:0,stdout:'{"kata_api_version":1}'}); await task;
  assert.deepEqual(closed, []); assert.equal(draft, 'later');
});

test('an edit made after a conflict still checks the originally displayed field', async () => {
  const shown = {revision:1,content_revision:1,body:'old',priority:1};
  const latest = {...shown,body:'theirs',priority:2};
  globalThis.herdrFixture = {exec:async () => ({code:0,stdout:JSON.stringify({kata_api_version:1,issue:latest})})};
  const pane = new Kata(); pane.context={}; pane.cardProps={}; pane.cardStatus={}; pane.openedIssue=shown;
  let data={ref:'p#id',body:'draft'};
  pane.card={kind:'edit',invalid:()=>null,values:()=>data};
  let task; const cx={notify(){},spawn(fn){task=fn(cx);}};
  pane.saveCard(cx); await task; assert.equal(pane.cardStatus.conflict,true);
  data={...data,priority:0}; pane.saveCard(cx); await task;
  assert.equal(pane.cardStatus.conflict,true);
});

test('close CAS refusal keeps Kata error and draft while adopting the new revision', async () => {
  const old={revision:1,content_revision:1,body:'old'}, latest={...old,revision:2};
  let calls=0, revision=1;
  globalThis.herdrFixture={exec:async () => {
    calls++;
    if (calls === 2) return {code:1,stderr:JSON.stringify({error:{code:'conflict',message:'issue revision is 2'}})};
    return {code:0,stdout:JSON.stringify({kata_api_version:1,issue:calls === 1 ? old : latest})};
  }};
  const pane=new Kata(); pane.context={}; pane.cardProps={}; pane.cardStatus={}; pane.openedIssue=old;
  pane.card={kind:'close',invalid:()=>null,seed:i => revision=i.revision,values:()=>({ref:'p#id',reason:'wontfix',message:'the draft',revision})};
  let task; const cx={notify(){},spawn(fn){task=fn(cx);}};
  pane.saveCard(cx); await task;
  assert.equal(pane.cardStatus.error,'issue revision is 2'); assert.equal(pane.cardStatus.conflict,true);
  assert.equal(revision,2); assert.equal(pane.card.values().message,'the draft');
});
