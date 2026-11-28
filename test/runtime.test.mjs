import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
const gpui = new URL('./stubs/gpui.mjs', import.meta.url).href;
const herdr = new URL('./stubs/herdr.mjs', import.meta.url).href;
registerHooks({resolve: (specifier, context, next) => specifier === 'herdr' ? {url:herdr, shortCircuit:true} :
  specifier === 'gpui-kit' || specifier === 'gpui-base' ? {url:gpui, shortCircuit:true} : next(specifier, context)});
const {default: Kata} = await import('../mods/kata-herdr/main.js');
const {openCard, cardProps} = await import('../mods/kata-herdr/cards/index.js');
const {agentTask} = await import('../mods/kata-herdr/view/agent-picker.js');
const {renderConnectionWarning} = await import('../mods/kata-herdr/view/chrome.js');
const {renderDetail} = await import('../mods/kata-herdr/view/detail.js');
const {OpenIssueCard} = await import('../mods/kata-herdr/cards/open-issue.js');
const ok = issue => ({code:0, stdout:JSON.stringify({kata_api_version:1,issue})});
const refusal = (code, message, candidates) => ({code:1,stderr:JSON.stringify({error:{code,message,data:{candidates}}})});
function setup(card, exec) {
  const calls=[], closed=[], notices=[], changes=[];
  globalThis.herdrFixture={exec:async (_, args) => {calls.push(args); return exec(args);},notify:n=>notices.push(n),setShared:(...args)=>changes.push(args),closeOverlay:id=>closed.push(id)};
  const pane=new Kata(); Object.assign(pane,{card,context:{folder:'/fixture'},cardProps:{overlay:'o', issue:{short_id:'id'}},cardStatus:{}});
  let task; const cx={notify(){},spawn(fn){task=fn(cx);}};
  return {pane,calls,closed,notices,changes,save:async()=>{pane.saveCard(cx); await task;}};
}
const cardCx={focus_handle:()=>({focus(){},release(){}}),timer:{after(){}}};
test('a create changed in flight asks before creating another issue', async () => {
  const card=openCard(cardProps('create',{}),cardCx), type=text=>card.texts.get('title').state.set_value(text);
  let finish, posts=0; const issue={qualified_id:'p#new',short_id:'new'};
  const t=setup(card,()=>++posts===1 ? new Promise(r=>finish=r) : Promise.resolve(ok(issue)));
  type('first'); const pending=t.save(); type('later'); finish(ok(issue)); await pending;
  assert.equal(card.values().title,'later'); assert.match(t.pane.cardStatus.notice,/created/i);
  await t.save(); assert.equal(posts,1); assert.match(t.pane.cardStatus.remedy,/new issue/i);
  type('later again'); await t.save(); assert.equal(posts,1);
  await t.save(); assert.equal(posts,2); assert.deepEqual(t.closed,['o']);
});
test('a changed create draft requires explicit confirmation before uncertain replay', async () => {
  const card=openCard(cardProps('create',{}),cardCx), type=text=>card.texts.get('title').state.set_value(text);
  let attempts=0; const t=setup(card,async()=>{if (++attempts===1) throw Error('lost response'); return ok({short_id:'new'});});
  type('first'); await t.save(); type('later'); await t.save();
  assert.equal(attempts,1); assert.match(t.pane.cardStatus.remedy,/retry previous/i);
  type('edited again'); t.pane.render({}); type('later'); await t.save(); assert.equal(attempts,1);
  await t.save();
  assert.deepEqual(t.calls[1],t.calls[0]); assert.deepEqual(t.closed,[]);
  assert.match(t.pane.cardStatus.notice,/created/i); await t.save(); assert.equal(attempts,2);
});
test('a close changed in flight remains available for copying without another close', async () => {
  const issue={qualified_id:'p#id',short_id:'id',revision:1,content_revision:1};
  const card=openCard(cardProps('close',{issue}),cardCx);
  card.reason='wontfix'; const type=text=>card.texts.get('message').state.set_value(text);
  let finish, started; const writing=new Promise(r=>started=r);
  const t=setup(card,args=>args[0]==='show' ? Promise.resolve(ok(issue)) : new Promise(r=>{finish=()=>r(ok({...issue,status:'closed'})); started();}));
  type('first explanation'); const pending=t.save(); await writing; type('later explanation'); finish(); await pending;
  assert.equal(card.values().message,'later explanation'); assert.equal(t.pane.cardStatus.completed,true);
  assert.match(t.pane.cardStatus.notice,/closed/i); assert.deepEqual(t.closed,[]);
  await t.save(); type('another explanation'); await t.save(); assert.equal(t.calls.filter(args=>args[0]==='close').length,1);
});
test('a changed close draft requires explicit confirmation before uncertain replay', async () => {
  const issue={qualified_id:'p#id',short_id:'id',revision:1,content_revision:1};
  const card=openCard(cardProps('close',{issue}),cardCx); card.reason='wontfix';
  const type=text=>card.texts.get('message').state.set_value(text); let attempts=0;
  const t=setup(card,async args=>{if (args[0]==='show') return ok(issue); if (++attempts===1) throw Error('lost'); return ok({...issue,status:'closed'});});
  type('first explanation'); await t.save(); type('later explanation'); await t.save();
  assert.equal(attempts,1); assert.match(t.pane.cardStatus.remedy,/retry previous/i); await t.save();
  const writes=t.calls.filter(args=>args[0]==='close'); assert.deepEqual(writes[1],writes[0]);
  assert.equal(card.values().message,'later explanation'); assert.equal(t.pane.cardStatus.completed,true);
  await t.save(); assert.equal(attempts,2);
});
test('a known failed Kata launch does not replay the old create draft', async () => {
  const card=openCard(cardProps('create',{}),cardCx), type=text=>card.texts.get('title').state.set_value(text);
  let attempts=0; const t=setup(card,async()=>{if (++attempts===1) throw Error('`herdr.exec`: cannot run kata: No such file or directory (os error 2)'); return ok({short_id:'new'});});
  type('old'); await t.save(); type('corrected'); await t.save();
  assert.ok(t.calls[1].includes('corrected')); assert.deepEqual(t.closed,['o']);
});
test('a known failed Kata launch does not replay the old close draft', async () => {
  const issue={qualified_id:'p#id',short_id:'id',revision:1,content_revision:1};
  const card=openCard(cardProps('close',{issue}),cardCx); card.reason='wontfix';
  const type=text=>card.texts.get('message').state.set_value(text); let attempts=0;
  const t=setup(card,async args=>{if (args[0]==='show') return ok(issue); if (++attempts===1) throw Error('`herdr.exec`: cannot run kata: No such file or directory (os error 2)'); return ok(issue);});
  type('old explanation'); await t.save(); type('corrected explanation'); await t.save();
  const writes=t.calls.filter(args=>args[0]==='close'); assert.ok(writes[1].includes('--message=corrected explanation')); assert.deepEqual(t.closed,['o']);
});
test('detail actions use matching fresh detail while list actions use the row', () => {
  const p=new Kata(), row={uid:'i',qualified_id:'p#id',status:'open',owner:'stale',title:'row'}, detail={uid:'i',status:'closed',owner:'',title:'fresh'};
  p.state={selected:'i',issues:[row],detail:{issue:detail},focus:'detail',tab:'comments'};
  const writes=[], opened=[]; p.quickWrite=(action,issue)=>writes.push([action,issue]); p.openCard=(action,target)=>opened.push([action,target.issue]);
  const cx={notify(){}};
  p.act('reopen',cx,null,true); assert.equal(writes[0]?.[0],'reopen'); assert.equal(writes[0]?.[1].qualified_id,'p#id');
  p.act('edit',cx,null,true); assert.equal(opened[0]?.[1].title,'fresh');
  p.state.detail.issue={...detail,status:'open'}; p.act('claim',cx,null,true); p.act('close',cx,null,true);
  assert.equal(writes[1]?.[0],'claim'); assert.equal(opened[1]?.[0],'close');
  p.act('claim',cx); assert.equal(writes.length,2);
  p.state.detail.issue={...detail,status:'closed'}; p.key({keystroke:'r'},cx); assert.equal(writes[2]?.[0],'reopen');
  p.state.detail.issue={...detail,uid:'other'}; p.act('reopen',cx,null,true); assert.equal(writes.length,3);
});
test('retained edit can revert to the opening text after its pending save', async () => {
  const issue={qualified_id:'p#id',short_id:'id',title:'old',body:'original',owner:'',priority:1};
  const card=openCard(cardProps('edit',{issue}),cardCx), type=text=>card.texts.get('body').state.set_value(text);
  let finish, started, body='original'; const writing=new Promise(r=>started=r);
  const t=setup(card,args=>{
    if (args[0]==='show') return Promise.resolve(ok({...issue,body}));
    if (!finish) return new Promise(r=>{finish=()=>{body='saved'; r(ok({...issue,body}));}; started();});
    body='original'; return Promise.resolve(ok({...issue,body}));
  });
  type('saved'); const pending=t.save(); await writing;
  type('original'); finish(); await pending;
  assert.equal(card.invalid(),null); await t.save();
  assert.equal(body,'original'); assert.deepEqual(t.closed,['o']);
});
test('reply after comments reorder targets the originally selected UID', async () => {
  const issue={uid:'i',qualified_id:'p#id',short_id:'id'}, b={uid:'b',body:'selected'};
  const t=setup(null,async args=>args[0]==='show' ? {code:0,stdout:JSON.stringify({kata_api_version:1,issue,comments:[{uid:'new'}, {uid:'a'}, b]})} : ok(issue));
  const p=t.pane; p.state={issues:[issue],selected:'i',detail:{comments:[{uid:'a'},b]},commentIndex:1,focus:'detail',tab:'comments'};
  let task; const cx={notify(){},spawn(fn){task=fn(cx);}};
  p.reloadDetail(cx); await task;
  p.openCard=(kind,target)=>{p.card=openCard(cardProps(kind,target),cardCx); p.cardProps={overlay:'o',issue}; p.cardStatus={};};
  p.key({keystroke:'shift-r'},cx); p.card.texts.get('body').state.set_value('reply');
  await t.save(); assert.ok(t.calls.at(-1).includes('--reply=b'));
});
test('real comment card keeps a changed draft and asks before posting it again', async () => {
  let finish; const issue={qualified_id:'p#id',short_id:'id'};
  const card=openCard(cardProps('comment',{issue}),cardCx);
  const type=text=>card.texts.get('body').state.set_value(text);
  type('first');
  let posts=0;
  const t=setup(card,()=>++posts===1 ? new Promise(r=>finish=r) : Promise.resolve(ok(issue)));
  const pending=t.save(); type('first plus more'); finish(ok(issue)); await pending;
  assert.equal(card.values().body,'first plus more'); assert.match(t.pane.cardStatus.notice,/sent/i);
  await t.save(); assert.equal(t.calls.length,1); assert.match(t.pane.cardStatus.remedy,/new comment/i);
  type('another draft'); await t.save(); assert.equal(t.calls.length,1);
  await t.save(); assert.equal(t.calls.length,2); assert.ok(t.calls[1].includes('--body=another draft')); assert.deepEqual(t.closed,['o']);
});
test('lost daemon reply replays the exact comment and refreshes after an ambiguous mutation', async () => {
  const issue={qualified_id:'p#id',short_id:'id'}, card=openCard(cardProps('comment',{issue}),cardCx);
  const type=text=>card.texts.get('body').state.set_value(text), applied=new Set();
  const t=setup(card,async args=>{
    const key=args.find(arg=>arg.startsWith('--idempotency-key='));
    applied.add(key);
    return t.calls.length===1 ? refusal('daemon_unavailable','mutation result may be unknown') : ok(issue);
  });
  type('earlier'); await t.save();
  assert.equal(t.changes.length,1); assert.equal(applied.size,1);
  type('later'); await t.save();
  assert.equal(t.calls.length,1); assert.match(t.pane.cardStatus.remedy,/retry previous/i);
  assert.match(t.pane.cardStatus.notice,/earlier/i);
  await t.save(); assert.deepEqual(t.calls[1],t.calls[0]); assert.equal(applied.size,1);
  assert.equal(card.values().body,'later'); assert.match(t.pane.cardStatus.notice,/sent/i);
  await t.save(); assert.equal(t.calls.length,2); assert.match(t.pane.cardStatus.remedy,/new comment/i);
  await t.save(); assert.equal(t.calls.length,3); assert.ok(t.calls[2].includes('--body=later'));
  assert.equal(applied.size,2); assert.equal(t.changes.length,3);
});
test('definitive comment refusal uses the changed draft and a new key', async () => {
  const issue={qualified_id:'p#id',short_id:'id'}, card=openCard(cardProps('comment',{issue}),cardCx);
  const type=text=>card.texts.get('body').state.set_value(text);
  const t=setup(card,async()=>t.calls.length===1 ? refusal('validation_error','invalid') : ok(issue));
  type('earlier'); await t.save(); assert.equal(t.changes.length,0);
  type('later'); await t.save(); assert.ok(t.calls[1].includes('--body=later'));
  assert.notEqual(t.calls[0].find(a=>a.startsWith('--idempotency-key=')),t.calls[1].find(a=>a.startsWith('--idempotency-key=')));
});
test('an unparseable successful write refreshes other panes', async () => {
  const card=openCard(cardProps('comment',{issue:{qualified_id:'p#id',short_id:'id'}}),cardCx);
  card.texts.get('body').state.set_value('draft');
  const t=setup(card,async()=>({code:0,stdout:'garbage'}));
  await t.save(); assert.match(t.pane.cardStatus.error,/Invalid kata JSON/); assert.equal(t.changes.length,1);
});
test('real edit card guards the patch captured before the read', async () => {
  const issue={qualified_id:'p#id',short_id:'id',title:'old',body:'old body',owner:'',priority:1};
  const card=openCard(cardProps('edit',{issue}),cardCx);
  const type=(name,text)=>card.texts.get(name).state.set_value(text);
  type('body','draft');
  let finish; const t=setup(card,args=>args[0]==='show' ? new Promise(r=>finish=r) : Promise.resolve(ok(issue)));
  const pending=t.save(); type('title','new title');
  finish(ok({...issue,title:'teammate title'})); await pending;
  assert.ok(t.calls.at(-1).includes('--body=draft')); assert.ok(!t.calls.at(-1).some(arg=>arg.startsWith('--title=')));
  assert.deepEqual(t.closed,[]);
});
test('edit conflict keeps draft and acknowledges only touched fields', async () => {
  let data={ref:'p#id',body:'draft'};
  const card={kind:'edit', shown:{body:'old',owner:''}, invalid:()=>null, values:()=>data, guard:()=>Object.keys(data).filter(k=>k!=='ref')};
  const t=setup(card,async()=>ok({body:'theirs',owner:'someone'}));
  await t.save(); assert.match(t.pane.cardStatus.notice,/body/); assert.equal(card.shown.owner,'');
  data={...data,owner:'mine'}; await t.save(); assert.match(t.pane.cardStatus.notice,/owner/);
  await t.save(); assert.ok(t.calls.at(-1).includes('--body=draft')); assert.ok(t.calls.at(-1).includes('--owner=mine'));
  assert.deepEqual(t.closed,['o']);
});
test('uncertain edit retry detects an intervening change and retains the draft', async () => {
  let body='old', edits=0;
  const card={kind:'edit',issue:{short_id:'id'},shown:{body:'old'},guard:()=>['body'],invalid:()=>null,values:()=>({ref:'p#id',body:'my draft'})};
  const t=setup(card,async args=>{
    if (args[0]==='show') return ok({body});
    edits++; body='my draft';
    if (edits===1) throw Error('lost response');
    return ok({body});
  });
  await t.save(); assert.equal(body,'my draft');
  body='someone else';
  await t.save();
  assert.equal(body,'someone else'); assert.equal(edits,1);
  assert.match(t.pane.cardStatus.notice,/body/); assert.deepEqual(t.closed,[]);
  await t.save(); assert.equal(body,'my draft'); assert.equal(edits,2); assert.deepEqual(t.closed,['o']);
});
test('close guards content and replays uncertain request without another read', async () => {
  let attempts=0;
  const card={kind:'close', issue:{short_id:'id'}, shown:{revision:1,content_revision:1}, guard:()=>['revision','content_revision'],invalid:()=>null,values:()=>({ref:'foreign#id',reason:'wontfix',message:'draft'})};
  const t=setup(card,async args=>{if(args[0]==='show') return ok({revision:2,content_revision:2}); if(++attempts===1) throw Error('lost'); return ok({});});
  await t.save(); assert.match(t.pane.cardStatus.notice,/body/);
  await t.save(); assert.equal(t.calls.length,3); assert.ok(t.calls[2].includes('--if-match=2'));
  await t.save(); assert.deepEqual(t.calls[3],t.calls[2]); assert.equal(t.calls.length,4); assert.deepEqual(t.closed,['o']);
});
test('refused close rereads and uses a new key', async () => {
  let attempts=0; const card={kind:'close',issue:{short_id:'id'},shown:{revision:1,content_revision:1},guard:()=>['revision','content_revision'],invalid:()=>null,values:()=>({ref:'p#id',reason:'wontfix',message:'draft'})};
  const t=setup(card,async args=>args[0]==='show'?ok({revision:1,content_revision:1}):++attempts===1?refusal('revision_conflict','changed'):ok({}));
  await t.save(); await t.save(); assert.equal(t.calls.filter(a=>a[0]==='show').length,2); assert.notDeepEqual(t.calls[1],t.calls[3]);
});
test('duplicate remedy only applies to unchanged confirmed draft', async () => {
  let title='same', count=0; const card={kind:'create',invalid:()=>null,values:()=>({title})};
  const t=setup(card,async()=>++count===1?refusal('duplicate_candidates','duplicate',[{qualified_id:'p#id'}]):ok({}));
  await t.save(); assert.equal(t.pane.cardStatus.remedy,'Create anyway'); title='changed'; await t.save(); assert.ok(!t.calls[1].includes('--force-new'));
  title='same'; count=0; await t.save(); await t.save(); assert.ok(t.calls.at(-1).includes('--force-new')); assert.notEqual(t.calls.at(-1).find(a=>a.startsWith('--idempotency-key=')),t.calls.at(-2).find(a=>a.startsWith('--idempotency-key=')));
});
test('selected row retains qualified ref and action guards', () => {
  const p=new Kata(), opened=[], writes=[]; p.state={selected:'foreign',issues:[{uid:'local',qualified_id:'local#same',short_id:'same',status:'open'},{uid:'foreign',qualified_id:'foreign#same',short_id:'same',status:'open'}],detail:{issue:{uid:'foreign',short_id:'same',status:'closed'}},focus:'detail',tab:'comments'};
  p.openCard=(...x)=>opened.push(x); p.quickWrite=(...x)=>writes.push(x); const cx={notify(){}};
  p.act('edit',cx); p.act('reopen',cx); p.act('claim',cx); assert.equal(opened[0][1].issue.qualified_id,'foreign#same'); assert.equal(writes.length,1);
  assert.equal(writes[0][0],'claim'); assert.equal(writes[0][1].qualified_id,'foreign#same');
  p.state.issues[1].status='closed'; p.act('close',cx); p.act('reopen',cx); assert.equal(opened.length,1); assert.equal(writes.length,2);
  assert.equal(writes[1][0],'reopen'); assert.equal(writes[1][1].qualified_id,'foreign#same');
});
test('a second quick write reports busy without running Kata', () => {
  const t=setup(null,()=>ok({}));
  t.pane.writeBusy=true; t.pane.quickWrite('claim',{qualified_id:'p#id'},{}); assert.match(t.notices.at(-1).title,/still running/);
  assert.deepEqual(t.calls,[]);
});

test('layout context changes coalesce outside render and use the latest location for both views', () => {
  const fixture = globalThis.herdrFixture = {focused:{space:'s'}, spaces:[{id:'s',folder:'/one',machine:'m1'}], panes:[], terminals:[]};
  const board = new Kata(), worker = new Kata(), timers = [], calls = [];
  board.instance = 'board'; board.changed = null; board.layoutBoard = true; board.explicitLocation = false; board.context = {folder:'',machine:null};
  board.state = {size:{},issues:[],rows:[],filters:{status:'',owner:'',labels:[]},focus:'list'};
  board.board = {enabled:true}; board.handlers = {}; board.generation = 0; board.detailVersion = 0;
  board.consumeOpenMessage = () => {}; board.readSharedViews = () => {}; board.reloadList = cx => { cx.notify(); calls.push(['board',board.context]); };
  worker.workerProps = {view:'worker'}; worker.workerContext = {folder:'',machine:null}; worker.workerVersion = 0;
  worker.refreshWorker = cx => { cx.notify(); calls.push(['worker',worker.workerContext]); };
  let rendering = true;
  const cx = {notify(){ assert.equal(rendering,false); }, timer:{after(_ms,fn){timers.push(fn);}}, spawn(fn){fn(cx);}};
  board.render(cx); worker.render(cx); board.render(cx); worker.render(cx);
  assert.equal(timers.length,2); assert.deepEqual(calls,[]);
  fixture.spaces = [{id:'s',folder:'/two',machine:'m2'}]; rendering = false;
  for (const fn of timers) fn(cx);
  assert.deepEqual(calls.map(([kind,ctx]) => [kind,ctx.folder,ctx.machine]), [['board','/two','m2'],['worker','/two','m2']]);

});

test('saved view writes re-read shared state and reject malformed data', () => {
  let current = {version: 1, views: []};
  const closed = [];
  globalThis.herdrFixture = {shared: () => current, setShared: (key, value) => { if (key === 'kata-herdr.views') current = value; }, closeOverlay: id => closed.push(id)};
  const pane = new Kata();
  const view = {name: 'Mine', base: {view: 'all-open'}, filters: {status: '', owner: '', labels: []}, text: ''};
  pane.card = {kind: 'view', invalid: () => null, values: () => ({view, previousName: null})};
  pane.cardProps = {target: 'pane', overlay: 'card'};
  pane.cardStatus = {busy: false, loading: false};
  const cx = {notify() {}};
  pane.saveCard(cx);
  assert.equal(current.views[0].name, 'Mine');
  const reopened = new Kata(); reopened.state = {}; reopened.readSharedViews();
  assert.equal(reopened.state.views[0].name, 'Mine');
  assert.deepEqual(closed, ['card']);
  current = {version: 2, views: []};
  pane.saveCard(cx);
  assert.match(pane.cardStatus.error, /Unsupported/);
  assert.deepEqual(current, {version: 2, views: []});
  assert.deepEqual(closed, ['card']);
});

test('create resolves the selected project immediately before writing and refuses a missing UID', async () => {
  const calls = [];
  let projects = [{uid:'other', name:'other', active:true}];
  globalThis.herdrFixture = {exec: async (_cmd, args) => {
    calls.push(args);
    return {code: 0, stdout: JSON.stringify(args[0] === 'projects' ? {kata_api_version:1, projects} : {kata_api_version:1, issue:args[0] === 'show' ? {project_uid:'foreign'} : {short_id:'a'}})};
  }, setShared() {}, notify() {}, closeOverlay() {}};
  const pane = new Kata(); pane.context = {folder:'/fixture'};
  pane.card = {kind:'create', invalid:() => null, values:() => ({title:'Fixture'})};
  pane.cardProps = {projectUid:'other', overlay:'card'}; pane.cardStatus = {busy:false, loading:false};
  let task; const cx = {notify() {}, spawn(fn) { task = fn(cx); }};
  pane.saveCard(cx); await task;
  assert.ok(calls[1].includes('--project=other'));
  projects = []; pane.saveCard(cx); await task;
  assert.match(pane.cardStatus.error, /no longer active/);
  assert.equal(calls.length, 3);
  projects = [{uid:'foreign', name:'other', active:true}];
  pane.card = {kind:'create', invalid:()=>null, values:()=>({title:'Child',parent:'other#parent'})};
  pane.cardProps = {overlay:'card'};
  pane.saveCard(cx); await task;
  assert.deepEqual(calls.slice(3).map(args => args[0]), ['show','projects','create']);
  assert.ok(calls[5].includes('--project=other'));
});

test('open menu isolates character keys from pane actions', () => {
  const pane = new Kata(); let actions = 0;
  pane.state = {menu:{open:true, level:'top', highlight:0, query:{value:() => ''}}, issues:[{uid:'a'}], selected:'a', collection:{view:'all-open'}};
  pane.handlers = {}; pane.openCard = () => actions++; pane.quickWrite = () => actions++;
  for (const keystroke of ['n', 't', 'r', 'c', 'shift-i']) pane.key({keystroke}, {notify(){}, stop_propagation(){}});
  assert.equal(actions, 0);
  assert.equal(pane.state.collection.view, 'all-open');
});

test('switch clears actionable rows and preserves deadline order', () => {
  const pane = new Kata();
  pane.state = {views:[], filters:{status:'', owner:'', labels:[]}, text:'', issues:[{uid:'old'}], rows:[{issue:{uid:'old'}}], groups:[], selected:'old', folded:new Set(), counts:{shown:1,total:1}};
  pane.reloadList = () => {}; pane.generation = 0; pane.detailVersion = 0;
  pane.openCollection({view:'deadlines'}, {notify(){}});
  assert.deepEqual(pane.state.rows, []); assert.equal(pane.state.selected, null);
  pane.state.groups = [{id:'0-overdue', title:'Overdue', issues:[{uid:'early', qualified_id:'p#early', updated_at:'1'}, {uid:'late', qualified_id:'p#late', updated_at:'2'}]}];
  pane.rebuild();
  assert.deepEqual(pane.state.rows.filter(r => r.issue).map(r => r.issue.uid), ['early','late']);
});

test('tweaking a saved view clears its active name', () => {
  const pane = new Kata(); pane.generation = 0; pane.reloadList = () => {};
  pane.state = {activeView:'Mine', views:[{name:'Mine', filters:{status:'', owner:'', labels:[]}, text:''}], filters:{status:'open', owner:'', labels:[]}, text:''};
  pane.invalidate({}); assert.equal(pane.state.activeView, null);
});

test('shared saved-view changes clear a stale active name but retain the current filters', () => {
  const filters = {status:'', owner:'alice', labels:['bug']};
  const original = {name:'Mine',base:{view:'all-open'},filters,text:'first'};
  let current = {version:1,views:[original]};
  globalThis.herdrFixture = {shared:()=>current};
  const pane = new Kata(); pane.state = {activeView:'Mine',collection:{view:'all-open'},filters,text:'first'};
  pane.readSharedViews(); assert.equal(pane.state.activeView,'Mine');
  for (const changed of [{...original,text:'second'}, {...original,base:{view:'today'}}, {...original,filters:{...filters,owner:'bob'}}, {...original,name:'Renamed'}, null]) {
    pane.state.activeView = 'Mine'; current = {version:1,views:changed ? [changed] : []};
    pane.readSharedViews();
    assert.equal(pane.state.activeView,null); assert.deepEqual(pane.state.filters,filters); assert.equal(pane.state.text,'first');
  }
});

test('foreign detail navigation retains the qualified parent reference', () => {
  const pane = new Kata(), opened = [];
  pane.state = {foreign:{qualified_id:'other#1234'}, detail:{issue:{uid:'parent', short_id:'1234',project_uid:'foreign'}}, issues:[]};
  pane.openCard = (...args) => opened.push(args);
  pane.act('child', {});
  assert.equal(opened[0][1].parent.qualified_id, 'other#1234');
});

test('leaving an active saved view resets its filters, while ad-hoc and saved view choices persist', () => {
  const pane = new Kata(); pane.generation = 0; pane.reloadList = () => {};
  const filters = {status:'', owner:'alice', labels:['bug']};
  pane.state = {activeView:'Mine', views:[], collection:{view:'all-open'}, filters, text:'first'};
  pane.openCollection({view:'project', projectUid:'p'}, {notify(){}});
  assert.deepEqual(pane.state.filters, {status:'', owner:'', labels:[]}); assert.equal(pane.state.text, '');
  pane.state.filters = filters; pane.state.text = 'ad-hoc';
  pane.openCollection({view:'inbox'}, {notify(){}});
  assert.deepEqual(pane.state.filters, filters); assert.equal(pane.state.text, 'ad-hoc');
  pane.state.activeView = 'Mine'; pane.state.filters = filters; pane.state.text = 'other view';
  pane.openCollection({view:'all-open'}, {notify(){}}, 'Other');
  assert.deepEqual(pane.state.filters, filters); assert.equal(pane.state.text, 'other view');
});

test('reopening an existing saved view preserves an incompatible status without broadening it', () => {
  const pane = new Kata(); pane.generation = 0; pane.reloadList = () => {};
  const view = {name:'Closed work',base:{view:'all-open'},filters:{status:'closed',owner:'',labels:[]},text:''};
  pane.state = {activeView:null,views:[view],collection:{view:'project',projectUid:'p'},filters:view.filters,text:''};
  pane.openCollection(view.base, {notify(){}}, view.name);
  assert.equal(pane.state.filters.status,'closed'); assert.equal(pane.state.activeView,'Closed work');
});

test('open issue save splits at supplied pane and space, or retains a refusal', async () => {
  const t=setup({kind:'open-issue',invalid:()=>null,values:()=>({ref:'other#abc4'})},async()=>ok({uid:'u'}));
  const commands=[]; globalThis.herdrFixture.run=(...args)=>commands.push(args);
  t.pane.context.machine=null; t.pane.cardProps={pane:'source-pane',space:'source-space',overlay:'o'};
  await t.save();
  assert.equal(t.calls.length,1); assert.equal(t.calls[0][0],'show');
  assert.deepEqual(commands,[['pane.split',{pane:'source-pane',direction:'right',mod:'kata-herdr',props:{folder:'/fixture',machine:null,space:'source-space',issue:'other#abc4'}}]]);
  assert.deepEqual(t.closed,['o']);
  const failed=setup({kind:'open-issue',invalid:()=>null,values:()=>({ref:'bad'})},async()=>refusal('not_found','No such Issue'));
  failed.pane.cardProps={pane:'source',overlay:'o'}; await failed.save();
  assert.match(failed.pane.cardStatus.error,/No such Issue/); assert.deepEqual(failed.closed,[]);
});

test('agent launch passes the original space and uses the reread issue', async () => {
  const commands=[], closed=[];
  const agent={key:'fixture',installed:true,run:['/tmp/fixture-agent','--fixture']};
  globalThis.herdrFixture={exec:async()=>ok({uid:'u',short_id:'abc4',title:'Updated fixture title',status:'open'}),knownAgents:async()=>[agent],run:(...a)=>commands.push(a),closeOverlay:id=>closed.push(id)};
  const pane=new Kata(); pane.pickerProps={folder:'/fixture',machine:null,space:'original-space',overlay:'o'};
  pane.picker={issue:{uid:'u',short_id:'abc4',qualified_id:"team's app#abc4",title:'Old title',status:'open'},agents:[agent],selected:'fixture'};
  let task; const cx={notify(){},spawn(fn){task=fn(cx);}};
  pane.startAgent('fixture',cx); await task;
  assert.equal(commands[0][0],'tab.new'); assert.equal(commands[0][1].space,'original-space');
  assert.deepEqual(commands[0][1].argv,agent.run); assert.match(commands[0][1].task,/Updated fixture title/);
  assert.deepEqual(closed,['o']);
});

test('agent task safely quotes references and escapes title backticks', () => {
  const task=agentTask({qualified_id:"team's app#abc4",title:'fix `parser`'});
  assert.ok(task.includes("team'\\''s app#abc4"));
  assert.ok(task.includes('fix \\`parser\\`'));
});

test('linked startup selects resolved detail, survives a stale read, and retains foreign detail', async () => {
  for (const stale of [false,true]) {
    const calls=[], notices=[]; let release, shows=0;
    const row={uid:'target',short_id:'abc4',qualified_id:'other#abc4',project_uid:'other-uid',status:'open'};
    globalThis.herdrFixture={notify:n=>notices.push(n),exec:async (_cmd,args)=>{
      calls.push(args);
      if (args[0]==='show' && ++shows===1 && stale) await new Promise(r=>release=r);
      const value=args[0]==='projects'?{projects:[{uid:'other-uid',name:'other',active:true}]}:
        args[0]==='show'?{issue:{uid:'target',short_id:'abc4',project_uid:'other-uid',status:'open'}}:
        {issues:args.includes('--project=other')?[row]:[],complete:true};
      return {code:0,stdout:JSON.stringify({kata_api_version:1,...value})};
    }};
    const p=new Kata(); p.context={folder:'/fixture'}; p.link='other#abc4'; p.generation=0; p.detailVersion=0;
    p.state={issues:[],groups:[],rows:[],selected:null,foreign:null,detail:null,detailError:null,folded:new Set(),filters:{status:'',owner:'',labels:[]},text:'',collection:{view:'folder'},lastOk:null,listScroll:{scroll_to_item(){}},commentIndex:0};
    const tasks=[]; const cx={notify(){},spawn(fn){tasks.push(fn(cx));}};
    p.reloadList(cx);
    if (stale) { p.generation++; p.reloadList(cx,true); release(); }
    for(let i=0;i<tasks.length;i++) await tasks[i];
    assert.deepEqual(p.state.collection,{view:'project',projectUid:'other-uid'}); assert.equal(p.state.selected,'target'); assert.equal(p.state.focus,'detail'); assert.equal(p.link,null);
    assert.equal(shows,stale?2:1); assert.equal(p.state.detail.issue.uid,'target');
    assert.ok(calls.some(a=>a.includes('--project=other'))); assert.equal(notices.length,0);
    p.state.selected=null; p.state.foreign={qualified_id:'else#abcd'}; p.state.detail={issue:{uid:'foreign'}};
    const before=calls.length; p.reloadList(cx); for(let i=0;i<tasks.length;i++) await tasks[i];
    assert.equal(p.state.foreign.qualified_id,'else#abcd'); assert.ok(calls.slice(before).some(a=>a.includes('else#abcd')));
    assert.equal(p.state.selected,null);
  }
});

test('broadcast palette delivery ignores unproven stored identity and fails closed when ambiguous', () => {
  let focus={pane:'one',tab:'t',space:'s'};
  let hostPanes=[{pane:'one',tab:'t',mod:'kata-herdr'},{pane:'two',tab:'t',mod:'kata-herdr'}];
  globalThis.herdrFixture={focused:()=>focus,panes:()=>hostPanes};
  const a=new Kata(), b=new Kata(), opened=[];
  const cx={notify(){}};
  for (const p of [a,b]) { p.handle={focus(){},is_focused:()=>false}; p.recoverable=false; p.state={}; }
  a.paletteCommand('focus',cx);
  focus={pane:'two',tab:'t',space:'s'}; b.paletteCommand('focus',cx);
  assert.equal(a.ownPane,'one'); assert.equal(b.ownPane,'two');
  focus={pane:'one',tab:'t',space:'s'};
  a.openAgentPicker=()=>opened.push('one'); b.openAgentPicker=()=>opened.push('two');
  for (const p of [a,b]) p.paletteCommand('agent',cx);
  assert.deepEqual(opened,[]);
  assert.match(a.state.paletteNotice,/Use W/); assert.match(b.state.paletteNotice,/Use W/);
  for (const p of [a,b]) p.paletteCommand('open-issue',cx);
  assert.match(a.state.paletteNotice,/Close other Kata panes/); assert.match(b.state.paletteNotice,/Close other Kata panes/);
  hostPanes=[hostPanes[0]]; a.paletteCommand('agent',cx); assert.deepEqual(opened,['one']); assert.equal(a.state.paletteNotice,null);
  focus={pane:'terminal',tab:'t',space:'s'}; a.paletteCommand('open-issue',cx); assert.match(a.state.paletteNotice,/Focus the Kata pane/); assert.deepEqual(opened,['one']);
});

test('linked detail survives a failed catalog or project list and keeps retry available', async () => {
  for (const failed of ['projects','list']) {
    let fail=true, shows=0;
    globalThis.herdrFixture={notify(){},exec:async (_cmd,args)=>{
      if (args[0]===failed && fail) return {code:1,stderr:'fixture list failure'};
      if (args[0]==='show') { shows++; return ok({uid:'chosen',short_id:'abc4',project_uid:'u',status:'open',title:'Chosen issue'}); }
      const value=args[0]==='projects'?{projects:[{uid:'u',name:'other'}]}:{issues:[{uid:'chosen',short_id:'abc4',qualified_id:'other#abc4',project_uid:'u',status:'open'}],complete:true};
      return {code:0,stdout:JSON.stringify({kata_api_version:1,...value})};
    }};
    const p=new Kata(); p.context={folder:'/fixture'}; p.link='other#abc4'; p.generation=0; p.detailVersion=0;
    p.state={issues:[],groups:[],rows:[],selected:null,foreign:null,detail:null,detailError:null,folded:new Set(),filters:{status:'',owner:'',labels:[]},text:'',collection:{view:'folder'},lastOk:null,listScroll:{scroll_to_item(){}},commentIndex:0};
    const tasks=[]; const cx={notify(){},spawn(fn){tasks.push(fn(cx));}};
    p.reloadList(cx); for(let i=0;i<tasks.length;i++) await tasks[i];
    assert.equal(p.state.detail?.issue?.uid,'chosen'); assert.equal(p.state.foreign?.qualified_id,'other#abc4');
    assert.equal(p.state.focus,'detail'); assert.ok(p.state.error); assert.equal(p.link,null); assert.equal(shows,1);
    const rendered = () => {
      const text=[];
      globalThis.__element=()=>new Proxy({}, {get:(_,key)=>(...args)=>{ if(key==='child' && typeof args[0]==='string') text.push(args[0]); const el=globalThis.__element(); if(key==='when' && args[0]) args[1](el); return el; }});
      try { renderDetail({...p.state, size:{width:800}, tab:'comments'}, {}, {}); } finally { delete globalThis.__element; }
      return text;
    };
    assert.ok(rendered().includes('Chosen issue'));
    const labels=[]; let retry;
    globalThis.__element=()=>new Proxy({}, {get:(_,key)=>(...args)=>{ if(key==='child' && typeof args[0]==='string') labels.push(args[0]); if(key==='on_click') retry=args[0]; const el=globalThis.__element(); if(key==='when' && args[0]) args[1](el); return el; }});
    let retries=0; renderConnectionWarning(p.state,{blocked:'',border:''},{refresh:()=>retries++});
    delete globalThis.__element;
    assert.ok(labels.some(label=>label.includes('Issue list'))); retry(null,cx); assert.equal(retries,1);
    fail=false; p.reloadList(cx,true); for(let i=0;i<tasks.length;i++) await tasks[i];
    assert.equal(p.state.error,null); assert.equal(p.state.detail.issue.uid,'chosen');
    assert.ok(rendered().includes('Chosen issue'));
    assert.equal(p.state.foreign,null); assert.equal(p.state.selected,'chosen');
    p.back(cx); assert.equal(p.state.focus,'list'); assert.equal(p.state.selected,'chosen');
    assert.equal(p.state.detail.issue.uid,'chosen');
    let opened; p.openCard=(kind, props)=>{ opened={kind, ...props}; };
    p.act('edit',cx); assert.equal(opened.issue.qualified_id,'other#abc4');
  }
});


test('linked selection scrolls its virtual row into view and Back does not reread it', async () => {
  const calls=[], scrolled=[];
  const rows=Array.from({length:80},(_,i)=>({uid:`id${i}`,short_id:`a${String(i).padStart(3,'0')}`,qualified_id:`other#a${String(i).padStart(3,'0')}`,project_uid:'u',status:'open',title:`Issue ${i}`}));
  const target=rows[75];
  globalThis.herdrFixture={notify(){},exec:async (_cmd,args)=>{
    calls.push(args);
    if (args[0]==='show') return ok(target);
    const value=args[0]==='projects'?{projects:[{uid:'u',name:'other'}]}:{issues:rows,complete:true};
    return {code:0,stdout:JSON.stringify({kata_api_version:1,...value})};
  }};
  const p=new Kata(); p.context={folder:'/fixture'}; p.link=target.qualified_id; p.generation=0; p.detailVersion=0;
  p.state={issues:[],groups:[],rows:[],selected:null,foreign:null,detail:null,detailError:null,folded:new Set(),filters:{status:'',owner:'',labels:[]},text:'',collection:{view:'folder'},lastOk:null,listScroll:{scroll_to_item:i=>scrolled.push(i)},commentIndex:0};
  const tasks=[]; const cx={notify(){},spawn(fn){tasks.push(fn(cx));}};
  p.reloadList(cx); for(let i=0;i<tasks.length;i++) await tasks[i];
  const index=p.state.rows.findIndex(row=>row.issue?.uid===target.uid);
  assert.ok(index>0); assert.deepEqual(scrolled,[index]);
  p.back(cx); assert.equal(p.state.focus,'list'); assert.equal(p.state.selected,target.uid);
  assert.equal(calls.filter(a=>a[0]==='show').length,1);
});


test('explicit collection choice cancels a pending startup link', async () => {
  let release; const calls=[];
  globalThis.herdrFixture={notify(){},exec:async (_cmd,args)=>{
    calls.push(args);
    if (args[0]==='show') { if (calls.filter(a=>a[0]==='show').length === 1) await new Promise(r=>release=r); return ok({uid:'linked',short_id:'abc4',project_uid:'u'}); }
    const value=args[0]==='projects'?{projects:[{uid:'u',name:'other'}]}:{issues:[],complete:true};
    return {code:0,stdout:JSON.stringify({kata_api_version:1,...value})};
  }};
  const p=new Kata(); p.context={folder:'/fixture'}; p.link='other#abc4'; p.generation=0; p.detailVersion=0;
  p.state={issues:[],groups:[],rows:[],selected:null,foreign:null,detail:null,detailError:null,folded:new Set(),filters:{status:'',owner:'',labels:[]},text:'',collection:{view:'folder'},views:[],lastOk:null,listScroll:{scroll_to_item(){}},commentIndex:0};
  const tasks=[]; const cx={notify(){},spawn(fn){tasks.push(fn(cx));}};
  p.reloadList(cx); p.openCollection({view:'all-open'},cx); release();
  for(let i=0;i<tasks.length;i++) await tasks[i];
  assert.deepEqual(p.state.collection,{view:'all-open'}); assert.equal(p.link,null);
  assert.equal(calls.filter(a=>a[0]==='show').length,1);
});

test('open issue retains edits made during validation', async () => {
  const card=new OpenIssueCard({},cardCx), type=text=>card.texts.get('ref').state.set_value(text);
  let finish, calls=0; const t=setup(card,()=>++calls === 1 ? new Promise(r=>finish=r) : Promise.resolve(ok({uid:'second'})));
  const commands=[]; globalThis.herdrFixture.run=(...args)=>commands.push(args);
  t.pane.cardProps={pane:'source',space:'space',overlay:'o'};
  type('first#abc4'); const pending=t.save(); type('second#def4'); finish(ok({uid:'first'})); await pending;
  assert.equal(commands[0][1].props.issue,'first#abc4'); assert.deepEqual(t.closed,[]);
  assert.equal(card.values().ref,'second#def4'); assert.match(t.pane.cardStatus.notice,/open/i);
  await t.save(); assert.equal(commands[1][1].props.issue,'second#def4'); assert.deepEqual(t.closed,['o']);
});

test('open issue preserves a changed reference after a refused validation', async () => {
  const card=new OpenIssueCard({},cardCx), type=text=>card.texts.get('ref').state.set_value(text);
  let finish; const t=setup(card,()=>new Promise(r=>finish=r));
  type('first#abc4'); const pending=t.save(); type('second#def4'); finish(refusal('not_found','No such Issue')); await pending;
  assert.deepEqual(t.closed,[]); assert.equal(card.values().ref,'second#def4');
  assert.match(t.pane.cardStatus.notice,/first#abc4.*No such Issue/); assert.equal(t.pane.cardStatus.error,null);
});

test('Done opens Close from the keyboard and cancellation clears a drag', () => {
  const overlays = [], pane = new Kata();
  const issue = {uid:'a',qualified_id:'p#a',short_id:'a',status:'open',labels:['waiting']};
  pane.state = {issues:[issue],selected:'a',project:'p',projectRow:{uid:'p1'},collection:{view:'project',projectUid:'p1'}};
  pane.board = {enabled:true,empty:null,pending:new Set(),notice:null,drag:null};
  pane.handle = {focus(){}}; pane.openCard = (kind,target) => overlays.push({kind,target});
  const cx = {notify(){}};
  pane.boardMove(issue,'waiting',' done',cx);
  pane.boardKey('>',{is_held:false},cx);
  assert.deepEqual(overlays.map(o => [o.kind,o.target.issue.qualified_id]),[['close','p#a'],['close','p#a']]);
  const h = pane.boardIntents(); h.drag({uid:'a',lane:'waiting',position:{x:0,y:0}},cx); h.cancel({},cx);
  assert.equal(pane.board.drag,null);
});

test('empty board lane clears every action target', () => {
  const pane = new Kata(), calls = [];
  const a = {uid:'a', qualified_id:'p#a', status:'open', labels:['waiting']};
  pane.state = {issues:[a], rows:[{issue:a}], selected:'a', project:'p', projectRow:{uid:'p1'}, collection:{view:'project',projectUid:'p1'}, lastOk:1, focus:'list', menu:{open:false}, filters:{status:'',owner:'',labels:[]}};
  pane.board = {enabled:true,empty:null,drag:null,pending:new Set(),notice:null};
  pane.handle = {focus(){}}; pane.detailVersion = 0; pane.openCard = (...x) => calls.push(x); pane.quickWrite = (...x) => calls.push(x);
  const cx = {notify(){}};
  pane.boardIntents().choose('', cx);
  for (const key of ['>', 'enter', 'e', 'x', 'c', 't', 'r', 'shift-n']) pane.key({keystroke:key}, cx);
  assert.equal(pane.state.selected, null); assert.deepEqual(calls, []);
});

test('move follows authoritative lane after success and partial failure; invalid rules never write', async () => {
  let labels = ['waiting'], fail = false, calls = [];
  globalThis.herdrFixture = {exec: async (_cmd,args) => {
    calls.push(args); if (args[0] === 'label') {
      if (args[1] === 'rm' && fail) return {code:1,stderr:'remove failed'};
      labels = args[1] === 'add' ? [...labels,args.at(-1)] : labels.filter(x => x !== args.at(-1));
    }
    return {code:0,stdout:JSON.stringify({kata_api_version:1,issue:{uid:'a',project_uid:'p1',qualified_id:'p#a',status:'open',labels:[...labels]}})};
  }, setShared(){}};
  const pane = new Kata(), issue = {uid:'a',qualified_id:'p#a',status:'open',labels};
  pane.context = {folder:'/fixture'}; pane.generation = 0; pane.detailVersion = 0;
  pane.state = {issues:[issue],rows:[{issue}],selected:'a',project:'p',projectRow:{uid:'p1',metadata:{'tern.lanes':{labels:['waiting','next']}}},collection:{view:'project',projectUid:'p1'},lastOk:1};
  pane.board = {enabled:true,empty:null,drag:null,pending:new Set(),notice:null};
  pane.reloadList = () => {}; pane.reloadDetail = () => {};
  let task; const cx = {notify(){},spawn(fn){ task=fn(cx); }};
  pane.boardMove(issue,'waiting','next',cx); await task;
  assert.equal(pane.boardCursor().lane,'next'); assert.equal(pane.state.selected,'a');
  labels = ['waiting']; pane.state.issues[0].labels = labels; fail = true;
  pane.boardMove(pane.state.issues[0],'waiting','next',cx); await task;
  assert.equal(pane.boardCursor().lane,'waiting'); assert.match(pane.board.notice,/Move failed/);
  calls = []; pane.state.projectRow.metadata['tern.lanes'] = {labels:'invalid'}; pane.boardMove(pane.state.issues[0],'waiting','next',cx);
  assert.deepEqual(calls,[]); assert.match(pane.board.notice,/labels is not a list/);
});

test('layout context preserves an explicit location', () => {
  globalThis.herdrFixture = {focused:{space:'s'},spaces:[{id:'s',folder:'/other',machine:'remote'}]};
  const pane = new Kata(); pane.explicitLocation = true; pane.context = {folder:'/explicit',machine:null,kata_home:undefined};
  assert.equal(pane.syncBoardContext({notify(){}}),false);
  assert.deepEqual(pane.context,{folder:'/explicit',machine:null,kata_home:undefined});
});

test('pending move publishes after navigation without changing the new state', async () => {
  let release; const gate = new Promise(r => { release = r; }); const shared = [];
  let labels = ['waiting'];
  globalThis.herdrFixture = {exec: async (_cmd,args) => {
    if (args[0] === 'label') { if (args[1] === 'add') { await gate; labels.push(args.at(-1)); } else labels = labels.filter(x => x !== args.at(-1)); }
    return {code:0,stdout:JSON.stringify({kata_api_version:1,issue:{uid:'a',project_uid:'p1',status:'open',labels:[...labels]}})};
  }, setShared:(...args) => shared.push(args)};
  const a = {uid:'a',project_uid:'p1',qualified_id:'p#a',status:'open',labels:['waiting']};
  const b = {uid:'b',project_uid:'p1',qualified_id:'p#b',status:'open',labels:[]};
  const pane = new Kata(); pane.context = {}; pane.generation = 0; pane.state = {issues:[a,b],selected:'a',project:'p',projectRow:{uid:'p1'},collection:{view:'project',projectUid:'p1'}};
  pane.board = {enabled:true,pending:new Set()}; pane.reloadList = () => {};
  let task; const cx = {notify(){},spawn(fn){task=fn(cx);}};
  pane.boardMove(a,'waiting','needs-info',cx); await new Promise(r => setImmediate(r));
  pane.state.selected = 'b'; pane.generation++; release(); await task;
  assert.equal(pane.state.selected,'b'); assert.deepEqual(pane.state.issues[0].labels,['waiting']);
  assert.equal(shared.length,1);
});

test('project mismatch refuses lane writes and stale project hides board', async () => {
  const calls = [];
  globalThis.herdrFixture = {exec:async (_cmd,args) => {calls.push(args); return {code:0,stdout:JSON.stringify({kata_api_version:1,issue:{uid:'a',project_uid:'other',status:'open',labels:['waiting']}})};},setShared(){}};
  const issue = {uid:'a',qualified_id:'p#a',status:'open',labels:['waiting']};
  const pane = new Kata(); pane.context={}; pane.generation=0; pane.state={issues:[issue],selected:'a',project:'p',projectRow:{uid:'p1'},collection:{view:'project',projectUid:'p1'}}; pane.board={enabled:true,pending:new Set()}; pane.reloadList=()=>{};
  let task; const cx={notify(){},spawn(fn){task=fn(cx);}};
  pane.boardMove(issue,'waiting','needs-info',cx); await task;
  assert.deepEqual(calls.map(args => args[0]),['show','show']); assert.match(pane.board.notice,/stale project/);
  pane.state.collection={view:'project',projectUid:'other'}; assert.equal(pane.boardVisible(),false);
});


test('partial move with unreadable refresh reports unknown labels until recovery', async () => {
  let labels = ['waiting'], shows = 0, fail = true;
  globalThis.herdrFixture = {exec: async (_cmd,args) => {
    if (args[0] === 'show' && ++shows === 2 && fail) return {code:1,stderr:'read failed'};
    if (args[0] === 'label') {
      if (args[1] === 'rm' && fail) return {code:1,stderr:'remove failed'};
      labels = args[1] === 'add' ? [...labels,args.at(-1)] : labels.filter(x => x !== args.at(-1));
    }
    return {code:0,stdout:JSON.stringify({kata_api_version:1,issue:{uid:'a',project_uid:'p1',qualified_id:'p#a',status:'open',labels:[...labels]}})};
  },setShared(){}};
  const pane = new Kata(), issue = {uid:'a',qualified_id:'p#a',status:'open',labels:['waiting']};
  pane.context = {}; pane.generation = 0; pane.state = {issues:[issue],project:'p',projectRow:{uid:'p1'},collection:{view:'project',projectUid:'p1'}};
  pane.board = {enabled:true,pending:new Set()}; pane.reloadList = () => {};
  let task; const cx = {notify(){},spawn(fn){task=fn(cx);}};
  pane.boardMove(issue,'waiting','needs-info',cx); await task;
  assert.match(pane.board.notice,/Labels: unknown/); assert.match(pane.board.notice,/read failed/);
  assert.deepEqual(labels,['waiting','needs-info']);
  fail = false; pane.boardMove(issue,'needs-info','waiting',cx); await task;
  assert.equal(pane.board.notice,null); assert.deepEqual(labels,['waiting']);
});

test('layout Board binds its project to the same committed catalog as its issue read', async () => {
  const project = {uid:'p1',name:'alpha',metadata:{'tern.lanes':{labels:['waiting']}}};
  const issue = {uid:'a',project_uid:'p1',short_id:'a',status:'open',labels:['waiting']};
  const calls = [];
  globalThis.herdrFixture = {exec: async (_cmd,args) => { calls.push(args); return {code:0,stdout:JSON.stringify(args[0] === 'projects' ? {kata_api_version:1,projects:[project]} : args[0] === 'daemon' ? {kata_api_version:1,project_uid:'p1'} : {kata_api_version:1,issues:[issue],complete:true})}; }};
  const pane = new Kata(); pane.layoutBoard = true; pane.board = {enabled:true,empty:null}; pane.context = {}; pane.generation = 0; pane.detailVersion = 0;
  pane.state = {collection:{view:'folder'},filters:{status:'',owner:'',labels:[]},text:'',issues:[],groups:[],rows:[],selected:null,folded:new Set(),lastOk:null,listScroll:{scroll_to_item(){}}};
  pane.reloadDetail = () => {};
  let task; const cx = {notify(){},spawn(fn){task=fn(cx);}};
  pane.reloadList(cx); await task;
  assert.deepEqual(pane.state.collection,{view:'project',projectUid:'p1'});
  assert.deepEqual(pane.state.projectRow,project); assert.equal(pane.boardVisible(),true);
  assert.equal(pane.boardCursor().lane,'waiting');
  assert.equal(calls.filter(args => args[0] === 'list').length,1);
});

test('layout Board preserves unknown total after a narrowed oversized folder read', async () => {
  const {countLine} = await import('../mods/kata-herdr/view/collections.js');
  const project={uid:'p1',name:'alpha'}, issue={uid:'a',project_uid:'p1',short_id:'a',status:'open',labels:['waiting']}, calls=[];
  globalThis.herdrFixture={exec:async (_cmd,args)=>{ calls.push(args); if(args[0] === 'projects') return {code:0,stdout:JSON.stringify({kata_api_version:1,projects:[project]})}; if(args[0] === 'list' && args.includes('all')) return {code:0,stdout:'x'.repeat(8*1024*1024)}; return {code:0,stdout:JSON.stringify({kata_api_version:1,issues:[issue],complete:true})}; }};
  const pane=new Kata(); pane.layoutBoard=true; pane.board={enabled:true,empty:null}; pane.context={}; pane.generation=0; pane.detailVersion=0;
  pane.state={collection:{view:'folder'},filters:{status:'open',owner:'',labels:[]},text:'',issues:[],groups:[],rows:[],selected:null,folded:new Set(),lastOk:null,listScroll:{scroll_to_item(){}}}; pane.reloadDetail=()=>{};
  let task; const cx={notify(){},spawn(fn){task=fn(cx);}}; pane.reloadList(cx); await task;
  assert.equal(pane.state.error,null); assert.equal(pane.boardVisible(),true); assert.equal(pane.boardCursor().lane,'waiting');
  assert.equal(pane.state.counts.total,null); assert.equal(countLine(pane.state),'1 Issue shown; total unknown');
  assert.equal(calls.filter(args=>args[0]==='list' && args.includes('open')).length,1);
});

test('layout Board resolves a remote folder from unfiltered list rows without diagnosing', async () => {
  const project = {uid:'p1',name:'alpha'}, issue = {uid:'a',project_uid:'p1',short_id:'a',status:'open',labels:['waiting']}, calls = [];
  globalThis.herdrFixture = {exec:async (_cmd,args,options) => { calls.push({args,options}); return {code:0,stdout:JSON.stringify(args[0] === 'projects' ? {kata_api_version:1,projects:[project]} : args[0] === 'daemon' ? {kata_api_version:1} : {kata_api_version:1,issues:[issue],complete:true})}; }};
  const pane = new Kata(); pane.layoutBoard=true; pane.board={enabled:true,empty:null}; pane.context={folder:'/remote',machine:'remote'}; pane.generation=0; pane.detailVersion=0;
  pane.state={collection:{view:'folder'},filters:{status:'closed',owner:'',labels:[]},text:'',issues:[],groups:[],rows:[],selected:null,folded:new Set(),lastOk:null,listScroll:{scroll_to_item(){}}}; pane.reloadDetail=()=>{};
  let task; const cx={notify(){},spawn(fn){task=fn(cx);}}; pane.reloadList(cx); await task;
  assert.equal(pane.state.error,null); assert.equal(pane.state.projectRow?.uid,'p1'); assert.equal(pane.boardVisible(),true); assert.deepEqual(pane.state.issues,[]);
  assert.equal(calls.filter(c => c.args[0] === 'list').length,1); assert.equal(calls.filter(c => c.args[0] === 'daemon').length,0);
  assert.equal(calls.find(c => c.args[0] === 'list').options.on,'remote');
});

test('layout Board falls back to All Open when folder list is unbound', async () => {
  const calls=[];
  globalThis.herdrFixture={exec:async (_cmd,args) => {calls.push(args); if(args[0] === 'list' && !args.includes('--all')) return {code:1,stderr:JSON.stringify({error:{code:'project_not_initialized',message:'unbound'}})}; return {code:0,stdout:JSON.stringify(args[0] === 'projects' ? {kata_api_version:1,projects:[]} : args[0] === 'daemon' ? {kata_api_version:1} : {kata_api_version:1,issues:[],complete:true})};}};
  const pane=new Kata(); pane.layoutBoard=true; pane.board={enabled:true,empty:null}; pane.context={}; pane.generation=0; pane.detailVersion=0;
  pane.state={collection:{view:'folder'},filters:{status:'',owner:'',labels:[]},text:'',issues:[],groups:[],rows:[],selected:null,folded:new Set(),lastOk:null,listScroll:{scroll_to_item(){}}}; pane.reloadDetail=()=>{};
  let task; const cx={notify(){},spawn(fn){task=fn(cx);}}; pane.reloadList(cx); await task;
  assert.equal(pane.state.error,null); assert.equal(pane.state.collection.view,'all-open'); assert.equal(pane.unboundContext,true); assert.equal(calls.filter(args => args[0] === 'daemon').length,0);
});

test('empty remote folder without a diagnosed UID stays empty and unbound to any project', async () => {
  const calls=[];
  globalThis.herdrFixture={exec:async (_cmd,args) => {calls.push(args); return {code:0,stdout:JSON.stringify(args[0] === 'projects' ? {kata_api_version:1,projects:[{uid:'other',name:'other'}]} : args[0] === 'daemon' ? {kata_api_version:1} : {kata_api_version:1,issues:[],complete:true})};}};
  const pane=new Kata(); pane.layoutBoard=true; pane.board={enabled:true,empty:null}; pane.context={machine:'remote'}; pane.generation=0; pane.detailVersion=0;
  pane.state={collection:{view:'folder'},filters:{status:'',owner:'',labels:[]},text:'',issues:[],groups:[],rows:[],selected:null,folded:new Set(),lastOk:null,listScroll:{scroll_to_item(){}}}; pane.reloadDetail=()=>{};
  let task; const cx={notify(){},spawn(fn){task=fn(cx);}}; pane.reloadList(cx); await task;
  assert.equal(pane.state.error,null); assert.equal(pane.state.collection.view,'folder'); assert.equal(pane.state.projectRow,null); assert.equal(pane.state.folderProject,null); assert.deepEqual(pane.state.issues,[]);
  assert.equal(calls.filter(args => args[0] === 'list').length,1); assert.equal(calls.filter(args => args[0] === 'daemon').length,1);
});

test('empty folder with a diagnosed UID binds Board without a second list', async () => {
  const calls=[]; const project={uid:'p1',name:'alpha'};
  globalThis.herdrFixture={exec:async (_cmd,args) => {calls.push(args); return {code:0,stdout:JSON.stringify(args[0] === 'projects' ? {kata_api_version:1,projects:[project]} : args[0] === 'daemon' ? {kata_api_version:1,project_uid:'p1'} : {kata_api_version:1,issues:[],complete:true})};}};
  const pane=new Kata(); pane.layoutBoard=true; pane.board={enabled:true,empty:null}; pane.context={}; pane.generation=0; pane.detailVersion=0;
  pane.state={collection:{view:'folder'},filters:{status:'',owner:'',labels:[]},text:'',issues:[],groups:[],rows:[],selected:null,folded:new Set(),lastOk:null,listScroll:{scroll_to_item(){}}}; pane.reloadDetail=()=>{};
  let task; const cx={notify(){},spawn(fn){task=fn(cx);}}; pane.reloadList(cx); await task;
  assert.equal(pane.state.error,null); assert.equal(pane.state.projectRow?.uid,'p1'); assert.equal(pane.boardVisible(),true); assert.deepEqual(pane.state.issues,[]);
  assert.equal(calls.filter(args => args[0] === 'list').length,1); assert.equal(calls.filter(args => args[0] === 'daemon').length,1);
});

test('Board never acts on a selected issue excluded from Done', () => {
  const old = {uid:'old',qualified_id:'p#old',status:'closed',closed_at:'2000-01-01T12:00:00Z',labels:[]};
  const pane = new Kata(), writes = [], cards = [], overlays = [];
  globalThis.herdrFixture = {openOverlay: value => overlays.push(value)};
  pane.state = {issues:[old],rows:[{issue:old}],selected:'old',foreign:null,detail:null,project:'p',projectRow:{uid:'p1'},collection:{view:'project',projectUid:'p1'},focus:'list',menu:{open:false}};
  pane.board = {enabled:false,empty:null,drag:null,pending:new Set(),notice:null}; pane.context = {}; pane.handle = {focus(){}};
  pane.reloadList = () => {}; pane.quickWrite = (...args) => writes.push(args); pane.openCard = (...args) => cards.push(args);
  const cx = {notify(){}};
  for (const key of ['b','r','e','w','enter']) pane.key({keystroke:key,is_held:false},cx);
  assert.deepEqual(writes,[]); assert.deepEqual(cards,[]);
  assert.equal(overlays.at(-1)?.props.issue,null);
  assert.equal(pane.state.focus,'list');
});

test('layout Board retries a failed project read without committing a partial project', async () => {
  let fail = true;
  const project = {uid:'p1',name:'alpha'}, issue = {uid:'a',project_uid:'p1',status:'open',labels:[]};
  globalThis.herdrFixture = {exec:async (_cmd,args) => {
    if (args[0] === 'list' && fail) return {code:1,stderr:'fixture read failed'};
    return {code:0,stdout:JSON.stringify(args[0] === 'projects' ? {kata_api_version:1,projects:[project]} : args[0] === 'daemon' ? {kata_api_version:1,project_uid:'p1'} : {kata_api_version:1,issues:[issue],complete:true})};
  }};
  const pane = new Kata(); pane.layoutBoard=true; pane.board={enabled:true,empty:null}; pane.context={}; pane.generation=0; pane.detailVersion=0;
  pane.state={collection:{view:'folder'},filters:{status:'',owner:'',labels:[]},text:'',issues:[],groups:[],rows:[],selected:null,folded:new Set(),lastOk:null,listScroll:{scroll_to_item(){}}}; pane.reloadDetail=()=>{};
  let task; const cx={notify(){},spawn(fn){task=fn(cx);}};
  pane.reloadList(cx); await task;
  assert.equal(pane.state.collection.view,'folder'); assert.equal(pane.state.projectRow,undefined); assert.match(pane.state.error.message,/fixture read failed/);
  fail=false; pane.reloadList(cx,true); await task;
  assert.equal(pane.state.error,null); assert.equal(pane.state.projectRow.uid,'p1'); assert.equal(pane.state.issues[0].uid,'a');
});

test('worker refresh sends its query through transport and surfaces an unsupported version', async () => {
  const calls=[]; let version=1;
  globalThis.herdrFixture = {exec:async (_cmd,args,options) => { calls.push({args,options}); return {code:0,stdout:JSON.stringify({kata_api_version:version,runs:[{status:'running'}]})}; }};
  const pane = new Kata(); pane.workerContext={folder:'/fixture',machine:'remote'}; pane.workerVersion=0;
  let task; const cx={notify(){},spawn(fn){task=fn(cx);}};
  pane.refreshWorker(cx); await task;
  assert.deepEqual(calls[0],{args:['cron','run','list','--limit','100','--json'],options:{cwd:'/fixture',on:'remote'}});
  assert.equal(pane.workerRuns.count,1);
  version=2; pane.refreshWorker(cx); await task;
  assert.match(pane.workerRuns.error.message,/Unsupported/);
});

test('Board shortcut reopens the project after menu navigation to Inbox', () => {
  const pane = new Kata(), project = {uid:'p1',name:'alpha'};
  pane.context={}; pane.generation=0; pane.detailVersion=0;
  pane.board={enabled:true,empty:null,drag:null,pending:new Set(),notice:null};
  pane.state={collection:{view:'project',projectUid:'p1'},folderProject:project,projectRow:project,issues:[],rows:[],groups:[],selected:null,focus:'list',menu:{open:false},views:[],filters:{status:'',owner:'',labels:[]},text:''};
  pane.reloadList=()=>{}; pane.handlers={openCollection:(key,cx)=>pane.openCollection(key,cx)};
  const cx={notify(){}};
  pane.handlers.openCollection({view:'inbox'},cx);
  assert.equal(pane.boardVisible(),false);
  pane.key({keystroke:'b',is_held:false},cx);
  assert.deepEqual(pane.state.collection,{view:'project',projectUid:'p1'});
  assert.equal(pane.boardVisible(),true);
  pane.key({keystroke:'5',is_held:false},cx);
  assert.equal(pane.boardVisible(),false);
});

test('operator page navigation preserves pane state and daemon switches apply only after validation', async () => {
  const pane = new Kata();
  pane.context = {folder:'/fixture', daemon:'old'}; pane.generation = 0; pane.detailVersion = 0; pane.navigationVersion = 0;
  pane.state = {issues:[{uid:'i'}], rows:[{issue:{uid:'i'}}], selected:'i', collection:{view:'all-open'}, filters:{status:'',owner:'',labels:[]}, text:'', projects:[], views:[]};
  pane.state.projectRow = {uid:'old'}; pane.board = {empty:'old', drag:{}, notice:'old'};
  pane.handle = {focus(){}}; let manualReload = false; pane.reloadList = (_cx, manual) => {manualReload = manual;};
  let finish; const staged = new Promise(resolve => {finish = resolve;});
  pane.operator = {stageSwitch: () => staged, setContext(ctx) { this.context = ctx; }, refresh(){}, leave(){}, input:()=>({rows:[],cursor:0})};
  const tasks=[]; const cx={notify(){},spawn(fn){ tasks.push(fn(cx)); }};
  pane.operatorPages = []; pane.operatorPage = 'daemons'; pane.pageAction('switch', {name:'bad'}, cx);
  finish({ok:false,error:{message:'unreachable'}}); await tasks.pop();
  assert.equal(pane.context.daemon,'old'); assert.equal(pane.state.selected,'i');
  pane.operator.stageSwitch = async () => ({ok:true,context:{folder:'/fixture',daemon:'new'}});
  pane.pageAction('switch',{name:'new'},cx); await tasks.pop();
  assert.equal(pane.context.daemon,'new'); assert.equal(manualReload,true); assert.equal(pane.state.selected,null); assert.deepEqual(pane.state.issues,[]);
  assert.equal(pane.state.projectRow, null); assert.equal(pane.board.empty,null); assert.equal(pane.board.drag,null); assert.equal(pane.board.notice,null);
  pane.closePage(cx); assert.equal(pane.operatorPage,null);
});


test('credential revoke signals consumers and other panes refresh', async () => {
  let sharedValue=null, sharedKey=null, tokens=[{id:1,actor:'fixture'}];
  globalThis.herdrFixture={shared:()=>sharedValue,setShared:(key,value)=>{sharedKey=key; sharedValue=value;},
    exec:async (_cmd,args)=>({code:0,stdout:JSON.stringify(args[1]==='revoke' ? (tokens=[], {kata_api_version:1,token:{id:1}}) : {kata_api_version:1,tokens})})};
  const first=new Kata(); first.context={folder:'/fixture'}; const cx={notify(){},spawn(fn){return fn(cx);}};
  first.operator=first.makeOperator(cx); await first.operator.open('credentials'); first.operator.ask(first.operator.input().rows[0]); await first.operator.confirm();
  assert.equal(sharedKey,'kata-herdr.changed'); assert.ok(sharedValue);
  const {createOperatorSession}=await import('../mods/kata-herdr/lib/operator-session.js');
  tokens=[{id:1,actor:'fixture'}]; const deps={exec:async()=>({code:0,stdout:''}),run:async()=>({tokens}),readTextFile:async()=>null,readViews:async()=>null};
  const other=new Kata(); other.operator=createOperatorSession(deps,first.context); await other.operator.open('credentials');
  tokens=[]; other.changed=null; other.operatorPage='credentials'; other.state={wide:false}; other.handle={}; other.readSharedViews=()=>{}; other.reloadList=()=>{};
  const tasks=[]; const renderCx={notify(){},timer:{after(_ms, fn){fn(renderCx);}},spawn(fn){tasks.push(fn(renderCx));}};
  other.render(renderCx); await Promise.all(tasks); assert.deepEqual(other.operator.input().rows,[]);
});


test('page history, held keys, and context changes protect actions', async () => {
  const {createOperatorSession}=await import('../mods/kata-herdr/lib/operator-session.js');
  const calls=[]; let finishSwitch;
  const deps={exec:async()=>({code:0,stdout:'/fixture'}),readTextFile:async()=>"[[daemon]]\nname='beta'\nlocal=true",readViews:async()=>null,
    run:async (_e,args,ctx)=>{calls.push({args,ctx}); if(args[0]==='tokens') return {tokens:[{id:2},{id:3}]}; if(args[0]==='daemon' && ctx.daemon==='beta') return new Promise(r=>finishSwitch=r); return {state:'ready',profile:'alpha'};}};
  const pane=new Kata(); pane.context={folder:'/a',daemon:'alpha'}; pane.board={}; pane.state={issues:[],selected:null}; pane.operatorPages=[]; pane.operatorPage=null; pane.handle={focus(){}}; pane.operator=createOperatorSession(deps,pane.context); pane.reloadList=()=>{};
  const tasks=[]; const cx={notify(){},stop_propagation(){},spawn(fn){tasks.push(fn(cx));}}; let cards=0; pane.openCard=()=>cards++;
  const key=(keystroke,is_held=false)=>pane.key({keystroke,is_held},cx);
  key('shift-c'); await Promise.all(tasks.splice(0)); key('n'); key('n',true); assert.equal(cards,1);
  key('j',true); assert.equal(pane.operator.input().cursor,1);
  key('x'); key('shift-d'); assert.equal(pane.operatorPage,'credentials');
  pane.operator.cancel();
  key('shift-d',true); assert.equal(pane.operatorPage,'credentials');
  pane.operator.select(1); key('shift-d'); await Promise.all(tasks.splice(0)); assert.equal(pane.operatorPage,'daemons');
  key('enter'); key('enter',true); assert.equal(calls.filter(c=>c.args[0]==='daemon' && c.ctx.daemon==='beta').length,1);
  pane.context={folder:'/changed'}; finishSwitch({state:'ready',profile:'beta'}); await Promise.all(tasks.splice(0)); assert.equal(pane.context.folder,'/changed');
  key('escape'); await Promise.all(tasks.splice(0)); assert.equal(pane.operatorPage,'credentials'); assert.equal(pane.operator.input().cursor,1);
  key('escape'); assert.equal(pane.operatorPage,null);
});

test('token card creates once and retains draft on safe refusal', async () => {
  const calls=[], signals=[], closed=[]; let fail=true;
  globalThis.herdrFixture={exec:async (_c,args)=>{calls.push(args); return fail ? {code:1,stderr:JSON.stringify({error:{message:'file exists private'}})} : {code:0,stdout:JSON.stringify({kata_api_version:1,token:{id:1}})};},setShared:(...x)=>signals.push(x),closeOverlay:x=>closed.push(x)};
  const pane=new Kata(); pane.context={folder:'/fixture'}; const data={actor:'a',issue:'p#1',expiresIn:'1h',tokenFile:'/fixture/path'};
  pane.card={kind:'token',invalid:()=>null,values:()=>data}; pane.cardStatus={}; pane.cardProps={overlay:'card'};
  let task; const cx={notify(){},spawn(fn){task=fn(cx);}};
  pane.saveCard(cx); await task; assert.match(pane.cardStatus.error,/already exists/); assert.equal(pane.card.values(),data); assert.equal(closed.length,0);
  fail=false; pane.saveCard(cx); await task; assert.equal(calls.length,2); assert(calls.every(a=>a[0]==='tokens' && a[1]==='create')); assert.equal(signals[0][0],'kata-herdr.changed'); assert.deepEqual(closed,['card']);
});


test('followed Board keeps daemon at the same location and clears context on a location change', () => {
  const pane = new Kata(); pane.context = {folder:'/same', machine:null, daemon:'alpha'}; pane.layoutBoard=true; pane.explicitLocation=false;
  pane.board={empty:'old',drag:{},notice:'old'}; pane.state={projectRow:{uid:'old'}, collection:{view:'project',projectUid:'old'}};
  pane.generation=0; pane.detailVersion=0; pane.operatorPage='credentials'; let contexts=0, refreshes=0;
  pane.operator={setContext(){contexts++;},refresh(){refreshes++;}};
  globalThis.herdrFixture={focused:{pane:'t',tab:'tab'},panes:[{pane:'t',tab:'tab',terminal:'t',cwd:'/same'}]};
  const cx={notify(){}}; assert.equal(pane.syncBoardContext(cx),false); assert.equal(pane.context.daemon,'alpha');
  globalThis.herdrFixture.panes[0].cwd='/different'; assert.equal(pane.syncBoardContext(cx),true);
  assert.equal(pane.context.daemon,undefined);
  assert.equal(contexts,1); assert.equal(refreshes,1); assert.equal(pane.navigationVersion,1);
});

test('ambiguous token creation signals consumers, preserves draft, and blocks blind resubmission', async () => {
  for (const result of [{code:0,stdout:'not json secret'}, {code:0,stdout:'{\"kata_api_version\":1}'}, {throws:true}]) {
    const calls=[], signals=[]; const data={actor:'worker',issue:'p#id',expiresIn:'1h',tokenFile:'/fixture/token'};
    globalThis.herdrFixture={exec:async()=>{calls.push(1); if(result.throws) throw Error('lost secret'); return result;},setShared:(...args)=>signals.push(args),closeOverlay:()=>assert.fail('must retain draft')};
    const pane=new Kata(); pane.context={folder:'/fixture'}; pane.card={kind:'token',invalid:()=>null,values:()=>data}; pane.cardStatus={}; pane.cardProps={overlay:'card'};
    let task; const cx={notify(){},spawn(fn){task=fn(cx);}}; pane.saveCard(cx); await task;
    assert.equal(signals.length,1); assert.match(pane.cardStatus.error,/may have been created/i); assert(!pane.cardStatus.error.includes('secret')); assert.equal(pane.card.values(),data);
    pane.saveCard(cx); assert.equal(calls.length,1);
  }
});

test('token success retains a changed draft and does not duplicate the completed request', async () => {
  let finish; let data={actor:'a',issue:'p#1',expiresIn:'1h',tokenFile:'/fixture/one'};
  const t=setup({kind:'token',invalid:()=>null,values:()=>data},()=>new Promise(r=>finish=r));
  const pending=t.save(); data={...data,tokenFile:'/fixture/two'}; finish({code:0,stdout:JSON.stringify({kata_api_version:1,token:{id:1}})}); await pending;
  assert.deepEqual(t.closed,[]); assert.match(t.pane.cardStatus.notice,/created/i); assert.equal(data.tokenFile,'/fixture/two');
  const next=t.save(); assert.equal(t.calls.length,2); finish({code:0,stdout:JSON.stringify({kata_api_version:1,token:{id:2}})}); await next;
  assert.deepEqual(t.closed,['o']);
});

test('switch ready diagnosis followed by failed project read preserves old context and rows', async () => {
  const pane=new Kata(); pane.context={folder:'/fixture',daemon:'old'}; pane.generation=0; pane.detailVersion=0;
  pane.state={issues:[{uid:'old'}],rows:[{issue:{uid:'old'}}],selected:'old',collection:{view:'folder'}};
  globalThis.herdrFixture={exec:async (_cmd,args)=>{
    if(args.includes('diagnose')) return {code:0,stdout:JSON.stringify({kata_api_version:1,selected:{state:'ready',profile:'new'}})};
    return {code:1,stderr:JSON.stringify({error:{message:'unavailable'}})};
  }};
  const cx={notify(){},spawn(fn){task=fn(cx);}}; let task;
  pane.operator=pane.makeOperator(cx); await pane.operator.open('daemons');
  // Supply a configured candidate without relying on a real config file.
  pane.operator.stageSwitch=async (_name,read)=>{ try { if (read) await read({folder:'/fixture',daemon:'new'}); return {ok:true,context:{folder:'/fixture',daemon:'new'}}; } catch {return {ok:false};} };
  pane.pageAction('switch',{name:'new'},cx); await task;
  assert.equal(pane.context.daemon,'old'); assert.equal(pane.state.selected,'old'); assert.equal(pane.state.issues[0].uid,'old');
});

test('switch initial read accepts unbound folder only when all-open read succeeds', async () => {
  const pane=new Kata(); let failFallback=false; const calls=[];
  globalThis.herdrFixture={exec:async (_cmd,args)=>{
    calls.push(args);
    if(args.includes('projects')) return {code:0,stdout:JSON.stringify({kata_api_version:1,projects:[]})};
    if(args.includes('list') && !args.includes('--all')) return {code:1,stderr:JSON.stringify({error:{code:'project_not_initialized',message:'unbound'}})};
    if(failFallback) return {code:1,stderr:'failed'};
    return {code:0,stdout:JSON.stringify({kata_api_version:1,issues:[],complete:true})};
  }};
  await pane.readSwitchInitial({folder:'/fixture',daemon:'new'}); assert(calls.some(a=>a.includes('--all')));
  failFallback=true; await assert.rejects(pane.readSwitchInitial({folder:'/fixture',daemon:'new'}));
});

test('token card preserves whitespace edits and prevents resending the completed values', async () => {
  const card=openCard(cardProps('token',{}),cardCx);
  for (const [name,value] of Object.entries({actor:'worker',issue:'p#1',expiresIn:'1h',tokenFile:'/fixture/token'})) card.texts.get(name).state.set_value(value);
  let finish; const t=setup(card,()=>new Promise(r=>finish=r)); const pending=t.save();
  card.texts.get('actor').state.set_value('worker '); finish({code:0,stdout:JSON.stringify({kata_api_version:1,token:{id:1}})}); await pending;
  assert.deepEqual(t.closed,[]); assert.equal(card.texts.get('actor').state.value(),'worker '); assert.match(t.pane.cardStatus.notice,/created/i);
  await t.save(); assert.equal(t.calls.length,1); assert.match(t.pane.cardStatus.notice,/already created/i);
});

test('uncertain second token creation keeps the new draft and blocks another submission', async () => {
  let finish, count=0; let data={actor:'a',issue:'p#1',expiresIn:'1h',tokenFile:'/fixture/one'};
  const t=setup({kind:'token',invalid:()=>null,values:()=>data},()=>++count===1 ? new Promise(r=>finish=r) : Promise.reject(Error('lost secret')));
  const pending=t.save(); data={...data,tokenFile:'/fixture/two'}; finish({code:0,stdout:JSON.stringify({kata_api_version:1,token:{id:1}})}); await pending;
  await t.save(); assert.match(t.pane.cardStatus.error,/may have been created/i); assert.equal(data.tokenFile,'/fixture/two');
  await t.save(); assert.equal(t.calls.length,2); assert.deepEqual(t.closed,[]);
});

test('remote folder switch uses the scoped list project identity when diagnosis omits it', async () => {
  const pane=new Kata(); const project={uid:'remote-uid',id:7,name:'remote',active:true};
  globalThis.herdrFixture={exec:async (_cmd,args)=>{
    const data=args.includes('projects') ? {projects:[project]} : args.includes('diagnose') ? {state:'ready'} : {issues:[{uid:'i',project_uid:'remote-uid',project_id:7,project_name:'remote'}],complete:true};
    return {code:0,stdout:JSON.stringify({kata_api_version:1,...data})};
  }};
  await pane.readSwitchInitial({folder:'/fixture',daemon:'remote'});
});

test('credentials polling does not depend on keyboard focus and retains last rows on failure', async () => {
  const pane=new Kata(); let requests=0; pane.operatorPage='credentials'; pane.handle={is_focused:()=>false};
  pane.operator={refresh:async()=>{requests++;}}; pane.layoutBoard=false; pane.state={collection:{view:'none'}}; pane.lastAggregateRead=Date.now(); pane.minute=Math.floor(Date.now()/60000); pane.reloadList=()=>{};
  const tasks=[]; const cx={notify(){},spawn(fn){tasks.push(fn());}};
  pane.tick(cx); await Promise.all(tasks); assert.equal(requests,1);
});

test('Config treats discarded saved-view records as broken while collection reads remain tolerant', async () => {
  const pane=new Kata(); pane.context={folder:'/fixture',kata_home:'/fixture'};
  globalThis.herdrFixture={shared:()=>({version:1,views:[{name:'bad'},null]}),readTextFile:async()=>null,exec:async()=>({code:0,stdout:''})};
  const cx={notify(){}}; const session=pane.makeOperator(cx); await session.open('config');
  const row=session.input().rows.find(r=>r.label==='Saved views'); assert.equal(row.status,'broken'); assert(!JSON.stringify(row).includes('bad'));
  const {readViews}=await import('../mods/kata-herdr/lib/filters.js'); assert.deepEqual(readViews({version:1,views:[{name:'bad'},null]}).views,[]);
});

test('remote scoped rows resolve Board project without diagnosis and empty unknown stays unbound to a project', async () => {
  const project={uid:'remote-uid',id:7,name:'remote',active:true}; let rows=[{uid:'i',project_uid:'remote-uid',project_id:7,project_name:'remote',status:'open'}], diagnoses=0;
  globalThis.herdrFixture={exec:async (_cmd,args)=>{
    if(args.includes('diagnose')) diagnoses++;
    const data=args.includes('projects') ? {projects:[project]} : args.includes('diagnose') ? {state:'ready'} : {issues:rows,complete:true};
    return {code:0,stdout:JSON.stringify({kata_api_version:1,...data})};
  }};
  const pane=new Kata(); pane.context={folder:'/fixture',daemon:'remote'}; pane.generation=0; pane.detailVersion=0; pane.layoutBoard=true; pane.board={enabled:true,empty:null};
  pane.state={collection:{view:'folder'},filters:{status:'',owner:'',labels:[]},text:'',issues:[],groups:[],rows:[],selected:null,folded:new Set(),lastOk:null,listScroll:{scroll_to_item(){}}}; pane.reloadDetail=()=>{};
  let task; const cx={notify(){},spawn(fn){task=fn(cx);}}; pane.reloadList(cx); await task;
  assert.equal(pane.state.projectRow.uid,'remote-uid'); assert.equal(pane.state.collection.projectUid,'remote-uid'); assert.equal(diagnoses,0);
  rows=[]; pane.state.collection={view:'folder'}; pane.reloadList(cx); await task;
  assert.equal(diagnoses,1); assert.equal(pane.state.collection.view,'folder'); assert.equal(pane.state.projectRow,null); assert.equal(pane.state.error,null);
});

test('unfocused credentials polling sees external revocation and preserves rows on failed refresh', async () => {
  let revoked=false, fail=false;
  globalThis.herdrFixture={exec:async()=>fail ? {code:1,stderr:'unavailable'} : {code:0,stdout:JSON.stringify({kata_api_version:1,tokens:[{id:1,actor:'worker',revoked_at:revoked?'2026-01-01T00:00:00Z':null}]})}};
  const pane=new Kata(); pane.context={folder:'/fixture'}; pane.handle={is_focused:()=>false}; pane.operatorPage='credentials'; pane.layoutBoard=false; pane.state={collection:{view:'none'}}; pane.lastAggregateRead=Date.now(); pane.minute=Math.floor(Date.now()/60000); pane.reloadList=()=>{};
  const tasks=[]; const cx={notify(){},spawn(fn){tasks.push(fn(cx));}}; pane.operator=pane.makeOperator(cx); await pane.operator.open('credentials');
  revoked=true; pane.tick(cx); await Promise.all(tasks.splice(0)); assert.equal(pane.operator.input().rows[0].revoked_at,null); pane.lastCredentialRead=0; pane.tick(cx); await Promise.all(tasks.splice(0)); assert.ok(pane.operator.input().rows[0].revoked_at);
  fail=true; pane.lastCredentialRead=0; pane.tick(cx); await Promise.all(tasks.splice(0)); assert.equal(pane.operator.input().status,'error'); assert.ok(pane.operator.input().rows[0].revoked_at);
});

test('successful daemon switch reuses staged catalog and scoped list in committed pane', async () => {
  const calls=[]; const project={uid:'p',id:1,name:'fixture',active:true}; const issue={uid:'i',project_uid:'p',project_id:1,project_name:'fixture',status:'open'};
  globalThis.herdrFixture={exec:async (_cmd,args)=>{ calls.push(args); const data=args.includes('projects') ? {projects:[project]} : {issues:[issue],complete:true}; return {code:0,stdout:JSON.stringify({kata_api_version:1,...data})}; }};
  const pane=new Kata(); pane.context={folder:'/fixture',daemon:'old'}; pane.generation=0; pane.detailVersion=0; pane.layoutBoard=false; pane.board={enabled:false,empty:null};
  pane.state={collection:{view:'folder'},filters:{status:'',owner:'',labels:[]},text:'',issues:[],groups:[],rows:[],selected:null,folded:new Set(),lastOk:null,listScroll:{scroll_to_item(){}}}; pane.reloadDetail=()=>{}; pane.select=()=>{};
  pane.operator={stageSwitch:async (_name,read)=>{const context={folder:'/fixture',daemon:'new'}; return {ok:true,context,initial:await read(context)};},setContext(){},refresh(){}};
  const tasks=[]; const cx={notify(){},spawn(fn){tasks.push(fn(cx));}};
  pane.pageAction('switch',{name:'new'},cx); for(let i=0;i<tasks.length;i++) await tasks[i];
  assert.equal(pane.context.daemon,'new'); assert.equal(pane.state.issues[0].uid,'i');
  assert.equal(calls.filter(a=>a.includes('projects')).length,1); assert.equal(calls.filter(a=>a.includes('list')&&!a.includes('projects')).length,1);
});

test('staged switch seed survives an old list read and is discarded on another context reset', async () => {
  const pane=new Kata(); const project={uid:'p',id:1,name:'fixture',active:true}; const issue={uid:'i',project_uid:'p',project_id:1,project_name:'fixture',status:'open'}; let releaseOld; const calls=[];
  globalThis.herdrFixture={exec:async (_cmd,args)=>{calls.push(args); if(args.includes('--daemon=old') && args.includes('projects')) return new Promise(r=>releaseOld=r); const data=args.includes('projects') ? {projects:[project]} : {issues:[issue],complete:true}; return {code:0,stdout:JSON.stringify({kata_api_version:1,...data})};}};
  pane.context={folder:'/fixture',daemon:'old'}; pane.generation=0; pane.detailVersion=0; pane.layoutBoard=false; pane.board={enabled:false,empty:null};
  pane.state={collection:{view:'folder'},filters:{status:'',owner:'',labels:[]},text:'',issues:[],groups:[],rows:[],selected:null,folded:new Set(),lastOk:null,listScroll:{scroll_to_item(){}}}; pane.reloadDetail=()=>{}; pane.select=()=>{};
  pane.operator={stageSwitch:async (_name,read)=>{const context={folder:'/fixture',daemon:'new'}; return {ok:true,context,initial:await read(context)};},setContext(){},refresh(){}};
  const tasks=[]; const cx={notify(){},spawn(fn){tasks.push(fn(cx));}}; pane.reloadList(cx); pane.pageAction('switch',{name:'new'},cx); await tasks[1];
  releaseOld({code:0,stdout:JSON.stringify({kata_api_version:1,projects:[project]})}); for(let i=0;i<tasks.length;i++) await tasks[i];
  assert.equal(pane.state.issues[0].uid,'i'); assert.equal(calls.filter(a=>a.includes('--daemon=new') && a.includes('list')&&!a.includes('projects')).length,1);
  pane.switchSeed={generation:pane.generation,rowsByQuery:{}}; pane.resetContext({folder:'/other'}); assert.equal(pane.switchSeed,null);
});

test('remapped filter keys and operator page keys route separately', () => {
  const pane=new Kata(); let cleared=0, filter=0, page=''; pane.state={focus:'list',issues:[],selected:null,menu:{open:false}}; pane.handlers={clearFilters:()=>cleared++}; pane.openCollectionCard=()=>filter++; pane.openPage=name=>page=name;
  const cx={notify(){}}; const key=keystroke=>pane.key({keystroke,is_held:false},cx);
  key('shift-x'); key('shift-g'); assert.equal(cleared,1); assert.equal(filter,1);
  key('shift-c'); assert.equal(page,'credentials'); key('shift-f'); assert.equal(page,'federation'); assert.equal(cleared,1); assert.equal(filter,1);
});

test('enter on current daemon preserves collection and filters without running a switch', async () => {
  const {createOperatorSession}=await import('../mods/kata-herdr/lib/operator-session.js'); let runs=0;
  const deps={exec:async()=>({code:0,stdout:'/fixture'}),readTextFile:async()=>"[[daemon]]\nname='alpha'\nlocal=true",readViews:async()=>null,run:async()=>{runs++; return {state:'ready',profile:'alpha'};}};
  const pane=new Kata(); pane.context={folder:'/fixture',daemon:'alpha'}; pane.generation=0; pane.operatorPage='daemons'; pane.state={collection:{view:'all-open'},filters:{status:'open',owner:'worker',labels:[]},text:'needle',issues:[{uid:'i'}],selected:'i'};
  const tasks=[]; const cx={notify(){},spawn(fn){tasks.push(fn(cx));}}; pane.operator=createOperatorSession(deps,pane.context); await pane.operator.open('daemons'); const prior=runs;
  pane.pageAction('switch',pane.operator.input().rows[0],cx); await Promise.all(tasks); assert.equal(pane.state.text,'needle'); assert.equal(pane.state.filters.owner,'worker'); assert.equal(pane.state.selected,'i'); assert.equal(runs,prior); assert.equal(pane.context.daemon,'alpha');
});

test('folder discovery keeps the pinned daemon and Kata home in routed project and issue reads', async () => {
  const pane=new Kata(), calls=[]; pane.props={}; pane.context={folder:'',machine:null,kata_home:'/fixture/kata',daemon:'beta'}; pane.recoverable=true; pane.ownPane='pane'; pane.handle={is_focused:()=>false}; pane.generation=0; pane.detailVersion=0; pane.layoutBoard=false; pane.board={enabled:false,empty:null};
  pane.state={collection:{view:'folder'},filters:{status:'',owner:'',labels:[]},text:'',issues:[],groups:[],rows:[],selected:null,folded:new Set(),lastOk:null,listScroll:{scroll_to_item(){}}}; pane.select=()=>{}; pane.reloadDetail=()=>{};
  globalThis.herdrFixture={focused:()=>({pane:'pane',tab:'tab'}),panes:()=>[{pane:'terminal',tab:'tab',terminal:'t',cwd:'/fixture/repo'}],exec:async (cmd,args,options)=>{calls.push({cmd,args,options}); const data=args.includes('projects') ? {projects:[{uid:'p',id:1,name:'p'}]} : {issues:[{uid:'i',project_uid:'p',project_id:1,project_name:'p',status:'open'}],complete:true}; return {code:0,stdout:JSON.stringify({kata_api_version:1,...data})};}};
  let task; const cx={notify(){},spawn(fn){task=fn(cx);}}; pane.recoverContext(cx); await task;
  assert.deepEqual(pane.context,{folder:'/fixture/repo',machine:null,kata_home:'/fixture/kata',daemon:'beta'}); assert.equal(calls.length,2);
  for(const call of calls) {assert.equal(call.cmd,'env'); assert(call.args.includes('KATA_HOME=/fixture/kata')); assert(call.args.includes('--daemon=beta')); assert.equal(call.options.cwd,'/fixture/repo');}
});

test('Board preserves unknown total when narrowed scoped rows come from a switch seed', async () => {
  const project={uid:'p1',name:'alpha'}, issue={uid:'a',project_uid:'p1',short_id:'a',status:'open',labels:['waiting']}, calls=[];
  globalThis.herdrFixture={exec:async (_cmd,args)=>{calls.push(args); return {code:0,stdout:'x'.repeat(8*1024*1024)};}};
  const pane=new Kata(); pane.layoutBoard=true; pane.board={enabled:true,empty:null}; pane.context={}; pane.generation=0; pane.detailVersion=0;
  pane.switchSeed={generation:0,catalog:{projects:[project]},rowsByQuery:{[JSON.stringify(['list','--status','open'])]:[issue]}};
  pane.state={collection:{view:'folder'},filters:{status:'open',owner:'',labels:[]},text:'',issues:[],groups:[],rows:[],selected:null,folded:new Set(),lastOk:null,listScroll:{scroll_to_item(){}}}; pane.reloadDetail=()=>{};
  let task; const cx={notify(){},spawn(fn){task=fn(cx);}}; pane.reloadList(cx); await task;
  assert.equal(pane.state.error,null); assert.equal(pane.state.counts.total,null); assert.equal(pane.state.counts.shown,1); assert.equal(pane.boardVisible(),true);
  assert.equal(calls.some(args=>args[0]==='list' && args.includes('open')),false);
});
