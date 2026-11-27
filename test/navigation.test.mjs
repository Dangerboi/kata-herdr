import {test} from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
register('./host-loader.mjs', import.meta.url);
const {default: Kata} = await import('../mods/kata-herdr/main.js');
const {message, renderConnectionWarning, collectionEmpty} = await import('../mods/kata-herdr/view/chrome.js');
const {renderList, titleRoom} = await import('../mods/kata-herdr/view/list.js');
const issues = [{uid:'p',qualified_id:'p#p'}, {uid:'c',qualified_id:'p#c',parent:{qualified_id:'p#p'}}];
const cx = {notify(){}};
test('shared changes coalesce and refresh after render', () => {
  const pane = new Kata(); pane.changed = null;
  pane.state = {lastOk:1, issues:[], loading:false, error:null, focus:'list', size:{}, rows:[]};
  pane.handlers = {}; pane.handle = {};
  let rendering = true, reloads = 0; const timers = [];
  const context = {notify(){ assert.equal(rendering, false); }, spawn(fn){ fn(this); }, timer:{after(_ms, fn){ timers.push(fn); }}};
  pane.reloadList = cx => { cx.notify(); reloads++; };
  globalThis.__checking = false; globalThis.__shared = 'one';
  try {
    pane.render(context); globalThis.__shared = 'two'; pane.render(context);
    assert.equal(timers.length, 1); assert.equal(reloads, 0);
    rendering = false; timers.shift()(context); assert.equal(reloads, 1);
    rendering = true; pane.render(context); assert.equal(timers.length, 0);
    globalThis.__shared = 'three'; pane.render(context); assert.equal(timers.length, 1);
    rendering = false; timers.shift()(context); assert.equal(reloads, 2);
  } finally { delete globalThis.__checking; delete globalThis.__shared; }
});
test('folding over selection and explicit navigation preserve visible selection', () => {
  const pane = new Kata(); pane.state = {issues, groups:[{id:'project',issues}], rows:[], selected:'c', folded:new Set(), focus:'list', tab:'links', detail:{}, listScroll:{scroll_to_item(){}}};
  pane.reloadDetail = () => {}; pane.rebuild(); pane.toggle(issues[0],cx);
  assert.equal(pane.state.selected, 'p'); assert.deepEqual([...pane.state.folded], ['p']);
  pane.follow(issues[1],cx); assert.equal(pane.state.selected,'c'); assert.equal(pane.state.folded.size,0);
  pane.follow({qualified_id:'other#id'},cx); assert.equal(pane.state.selected,'c');
});

test('late detail responses cannot overwrite a newer selection or a later return', async () => {
  const pane = new Kata(); pane.context = {}; pane.state = {issues, selected:'p', detail:null, detailError:null};
  let finish; globalThis.herdrFixture = {exec: () => new Promise(resolve => { finish = resolve; })};
  let task; const cx = {notify(){}, spawn(fn){ task = fn(this); }};
  pane.reloadDetail(cx); pane.state.selected = 'c';
  finish({code:0, stdout:JSON.stringify({kata_api_version:1,issue:issues[0]})});
  await task; assert.equal(pane.state.detail, null);
  pane.context = {folder:'/fixture'}; pane.generation = 1; pane.detailVersion = 1;
  pane.state = {issues:[{uid:'a', qualified_id:'p#a'}], selected:'a', foreign:null, detail:null, commentIndex:0};
  pane.reloadDetail(cx);
  pane.detailVersion += 2; // Select another issue, then return to this one.
  finish({code:0,stdout:JSON.stringify({kata_api_version:1,issue:{uid:'a',title:'stale'}})});
  await task; assert.equal(pane.state.detail, null);
  delete globalThis.herdrFixture;
});

test('recovery is tied to this pane even when the space was initialized', () => {
  const pane = new Kata(); pane.props = {}; pane.context = {folder:'/space',machine:null};
  pane.state = {error:null, issues, rows:issues, selected:'p', detail:{}, lastOk:1}; pane.recoverable = true; pane.ownPane = 'mine';
  pane.handle = {is_focused:()=>false}; let reloads = 0; pane.reloadList = () => reloads++;
  let focus = {pane:'other',tab:'other-tab'};
  const panes = [{pane:'other-terminal',tab:'other-tab',terminal:'t',cwd:'/wrong'}, {pane:'terminal',tab:'mine-tab',terminal:'t2',cwd:'/right'}];
  globalThis.herdrFixture = {focused:()=>focus, panes:()=>panes};
  pane.recoverContext(cx); assert.equal(pane.context.folder,'/space');
  focus = {pane:'mine',tab:'mine-tab'};
  pane.recoverContext(cx); assert.equal(pane.context.folder,'/right'); assert.equal(reloads,1);
  assert.deepEqual(pane.pages, {});
  assert.deepEqual(pane.state.issues, []); assert.equal(pane.state.detail, null); assert.equal(pane.state.lastOk, null);
  focus = {pane:'other',tab:'other-tab'}; pane.recoverContext(cx, true);
  assert.equal(pane.context.folder,'/right');
  delete globalThis.herdrFixture;
});

test('recovery resets the collection when the context was unbound', () => {
  const pane = new Kata(); pane.props = {}; pane.context = {folder:'/space',machine:null};
  pane.state = {error:null, collection:{view:'all-open'}}; pane.unboundContext = true;
  pane.recoverable = true; pane.ownPane = 'mine';
  pane.handle = {is_focused:()=>false}; pane.reloadList = () => {};
  globalThis.herdrFixture = {focused:()=>({pane:'mine',tab:'tab'}), panes:()=>[{pane:'terminal',tab:'tab',terminal:'t',cwd:'/repo'}]};
  pane.recoverContext(cx);
  assert.equal(pane.context.folder, '/repo'); assert.deepEqual(pane.state.collection, {view:'folder'});
  delete globalThis.herdrFixture;
});

test('implicit All Open retries binding until init, but an explicit choice stops retries', async () => {
  const pane = new Kata(); pane.context = {folder:'/fixture'}; pane.generation = 0; pane.detailVersion = 0;
  pane.state = {collection:{view:'folder'},filters:{status:'',owner:'',labels:[]},text:'',issues:[],groups:[],rows:[],selected:null,folded:new Set(),detail:null,listScroll:{scroll_to_item(){}}};
  let bound = false, folderReads = 0, task;
  globalThis.__kataExec = async (_cmd,args) => {
    if (args[0] === 'projects') return {code:0,stdout:JSON.stringify({kata_api_version:1,projects:[{uid:'p',name:'p'}]})};
    if (args[0] === 'daemon') return {code:0,stdout:JSON.stringify({kata_api_version:1,project_uid:'p'})};
    if (args[0] === 'list' && !args.includes('--all')) { folderReads++; if (!bound) return {code:1,stderr:JSON.stringify({error:{code:'project_not_initialized',message:'unbound'}})}; }
    return {code:0,stdout:JSON.stringify({kata_api_version:1,issues:[],complete:true})};
  };
  const context = {notify(){},spawn(fn){task=fn(this);}};
  pane.reloadList(context); await task; assert.equal(pane.state.collection.view,'all-open');
  bound = true; pane.tick(context); await task;
  assert.equal(pane.state.collection.view,'folder'); assert.equal(pane.state.folderProject.uid,'p');
  bound = false; pane.reloadList(context); await task; assert.equal(pane.state.collection.view,'all-open');
  pane.openCollection({view:'all-open'},context); await task;
  const reads = folderReads; bound = true; pane.refresh(context); await task;
  assert.equal(pane.state.collection.view,'all-open'); assert.equal(folderReads,reads);
  delete globalThis.__kataExec;
});

test('late unbound result cannot override an explicit collection choice', async () => {
  const pane = new Kata(); pane.context = {folder:'/fixture'}; pane.generation = 0; pane.detailVersion = 0;
  pane.state = {collection:{view:'folder'},filters:{status:'',owner:'',labels:[]},text:'',issues:[],groups:[],rows:[],selected:null,folded:new Set(),detail:null,views:[],listScroll:{scroll_to_item(){}}};
  let failFolder, tasks = [];
  globalThis.__kataExec = async (_cmd,args) => {
    if (args[0] === 'projects') return {code:0,stdout:JSON.stringify({kata_api_version:1,projects:[]})};
    if (args[0] === 'list' && !args.includes('--all')) return new Promise(resolve => {failFolder = resolve;});
    return {code:0,stdout:JSON.stringify({kata_api_version:1,issues:[],complete:true})};
  };
  const context = {notify(){},spawn(fn){tasks.push(fn(this));}};
  pane.reloadList(context); await Promise.resolve(); await Promise.resolve();
  pane.openCollection({view:'logbook'},context);
  failFolder({code:1,stderr:JSON.stringify({error:{code:'project_not_initialized',message:'unbound'}})});
  await tasks[0]; await tasks[1];
  assert.equal(pane.state.collection.view,'logbook'); assert.equal(Boolean(pane.unboundContext),false);
  delete globalThis.__kataExec;
});

test('dated collections reject old or unknown daemon APIs while other collections still work', async () => {
  const pane = new Kata(); pane.context = {folder:'/fixture'}; pane.generation = 0; pane.detailVersion = 0;
  pane.state = {collection:{view:'folder'},filters:{status:'',owner:'',labels:[]},text:'',issues:[],groups:[],rows:[],selected:null,folded:new Set(),detail:null,views:[],listScroll:{scroll_to_item(){}}};
  let version = '0.35.0', task;
  globalThis.__kataExec = async (_cmd,args) => {
    const body = args[0] === 'projects' ? {projects:[]} : args[0] === 'health' ? {api_schema_version:version} : {issues:[],complete:true};
    return {code:0,stdout:JSON.stringify({kata_api_version:1,...body})};
  };
  const context = {notify(){},spawn(fn){task=fn(this);}};
  for (const view of ['today','upcoming','deadlines']) {
    pane.openCollection({view},context); await task;
    assert.equal(pane.state.error?.code,'daemon_api_too_old'); assert.match(pane.state.error.message,/0\.36\.0/); assert.deepEqual(pane.state.issues,[]);
  }
  version = undefined; pane.openCollection({view:'today'},context); await task; assert.equal(pane.state.error?.code,'daemon_api_too_old');
  pane.openCollection({view:'all-open'},context); await task; assert.equal(pane.state.error,null);
  version = '0.36.0'; pane.openCollection({view:'today'},context); await task; assert.equal(pane.state.error,null);
  delete globalThis.__kataExec;
});

test('tick redraws on minute changes and always refreshes', () => {
  const pane = new Kata(); let notices = 0, reads = 0;
  pane.state = {collection:{view:'folder'}};
  pane.minute = Math.floor(Date.now() / 60000) - 2;
  pane.reloadList = () => reads++;
  const context = {notify(){ notices++; }};
  pane.tick(context); pane.tick(context);
  assert.equal(notices, 1); assert.equal(reads, 2);
});

test('keyboard folding uses the local toggle', () => {
  const pane = new Kata(); pane.state = {issues, groups:[{id:'folder',issues}], rows:[], selected:'p', folded:new Set(), focus:'list', menu:{open:false}, listScroll:{scroll_to_item(){}}};
  pane.rebuild(); pane.key({keystroke:'left'}, cx);
  assert.deepEqual([...pane.state.folded], ['p']);
  pane.key({keystroke:'right'}, cx); assert.equal(pane.state.folded.size, 0);
});

test('selecting another list row from detail routes keys to the list and selected click opens detail', () => {
  const pane = new Kata();
  pane.init({}, {focus_handle:()=>({focus(){}}), notify(){}});
  Object.assign(pane.state, {issues, groups:[{id:'folder',issues}], selected:'p', focus:'detail', wide:true});
  pane.reloadDetail = () => {}; pane.rebuild();
  let click;
  globalThis.__element = () => new Proxy({}, {get: (_, key) => (...args) => {
    if (key === 'on_item_click') click = args[0];
    return globalThis.__element();
  }});
  renderList(pane.state, {}, pane.handlers);
  click('c', cx);
  assert.equal(pane.state.focus, 'list'); assert.equal(pane.state.selected, 'c');
  pane.key({keystroke:'up'}, cx); assert.equal(pane.state.selected, 'p');
  click('p', cx); assert.equal(pane.state.focus, 'detail');
  delete globalThis.__element;
});

test('clicking a detail tab directs keyboard navigation to detail', () => {
  const pane = new Kata(); let focused = 0;
  pane.init({}, {focus_handle:()=>({focus(){ focused++; }}), notify(){}});
  Object.assign(pane.state, {issues, selected:'p', focus:'list', wide:true});
  pane.rebuild();
  pane.handlers.showTab('links', cx);
  assert.equal(focused, 1); assert.equal(pane.state.focus, 'detail'); assert.equal(pane.state.tab, 'links');
  pane.key({keystroke:'left'}, cx);
  assert.equal(pane.state.tab, 'comments'); assert.equal(pane.state.folded.size, 0);
});

test('list failures continue refreshing the selected readable detail', async () => {
  const pane = new Kata(); pane.context = {}; pane.pages = {'["list","--status","all"]':{limit:1}};
  pane.state = {collection:{view:'folder'}, filters:{status:'',owner:'',labels:[]}, text:'', issues, rows:[], selected:'p', folded:new Set(), detail:{comments:['before']}, detailError:null, lastOk:42, error:null, project:'p', listScroll:{scroll_to_item(){}}};
  let shows = 0;
  globalThis.__kataExec = async (_cmd, args) => args[0] === 'projects' ? {code:0,stdout:'{"kata_api_version":1,"projects":[]}'} : args[0] === 'list'
    ? {code:0, stdout:'x'.repeat(8388608)}
    : {code:0, stdout:JSON.stringify({kata_api_version:1, issue:issues[0], comments:[`after${++shows}`]})};
  const tasks = []; const context = {notify(){}, spawn(fn){ tasks.push(fn(this)); }};
  try {
    for (let n = 1; n <= 2; n++) {
      pane.reloadList(context); await tasks.at(-1); await Promise.all(tasks);
      assert.deepEqual(pane.state.detail.comments, [`after${n}`]);
      assert.equal(pane.state.lastOk, 42); assert.equal(pane.state.error.limit, true);
    }
  } finally { delete globalThis.__kataExec; }
});

test('unchanged list retains its tree while detail is polled; changed rows rebuild', async () => {
  const pane = new Kata(); pane.context = {}; pane.page = {limit:0};
  pane.state = {collection:{view:'folder'},filters:{status:'',owner:'',labels:[]},text:'',issues:[], groups:[], rows:[], selected:null, folded:new Set(), detail:null, detailError:null, lastOk:null, error:null, project:'', listScroll:{scroll_to_item(){}}};
  let current = issues, details = 0, builds = 0;
  globalThis.__kataExec = async (_cmd,args) => ({code:0, stdout:JSON.stringify(args[0] === 'projects' ? {kata_api_version:1,projects:[{uid:'p',name:'p'}]} : args[0] === 'daemon' ? {kata_api_version:1,project_uid:'p'} : {kata_api_version:1, issues:current, complete:true})});
  pane.reloadDetail = () => details++;
  const rebuild = pane.rebuild.bind(pane); pane.rebuild = () => { builds++; return rebuild(); };
  let task; const context = {notify(){}, spawn(fn){ task = fn(this); }};
  pane.reloadList(context); await task;
  const rows = pane.state.rows;
  pane.reloadList(context); await task;
  assert.equal(pane.state.rows, rows); assert.equal(builds, 1); assert.equal(details, 2);
  current = [{...issues[0], title:'changed'}, issues[1]];
  pane.reloadList(context); await task;
  assert.notEqual(pane.state.rows, rows); assert.equal(builds, 2); assert.equal(details, 3);
  delete globalThis.__kataExec;
});

test('refresh keeps and reloads foreign detail when the filtered selection disappears', async () => {
  const pane = new Kata(); pane.context = {}; pane.generation = 1; pane.detailVersion = 1;
  const detail = {issue:{uid:'foreign',qualified_id:'other#id',title:'Foreign'}};
  pane.state = {collection:{view:'all-open'},filters:{status:'',owner:'',labels:[]},text:'',issues:[issues[0]],groups:[{id:'folder',issues:[issues[0]]}],rows:[{issue:issues[0]}],selected:'p',foreign:{qualified_id:'other#id'},folded:new Set(),detail,lastOk:1,listScroll:{scroll_to_item(){}}};
  let refreshed = 0, task;
  pane.reloadDetail = () => { refreshed++; };
  globalThis.__kataExec = async (_cmd,args) => ({code:0,stdout:JSON.stringify(args[0] === 'projects' ? {kata_api_version:1,projects:[]} : {kata_api_version:1,issues:[],complete:true})});
  const context = {notify(){},spawn(fn){task=fn(this);}};
  pane.reloadList(context); await task;
  assert.equal(pane.state.selected,null); assert.equal(pane.state.detail,detail); assert.equal(refreshed,1);
  delete globalThis.__kataExec;
});

test('oversized list gets specific messages', () => {
  const error = {kind:'other', limit:true, message:'single issue exceeds limit\nextra'};
  assert.deepEqual(message({error, lastOk:null}), {title:'Issue list too large', detail:'single issue exceeds limit', retry:true});
  const children = [];
  globalThis.__element = () => new Proxy({}, {get: (_, key) => (...args) => {
    if (key === 'child' && typeof args[0] === 'string') children.push(args[0]);
    return globalThis.__element();
  }});
  renderConnectionWarning({error, lastOk:Date.now(), loading:false}, {blocked:'', border:''}, {});
  delete globalThis.__element;
  assert.match(children[0], /^Cannot read the full Issue list\. Showing Issues as of /);
});

test('manual refresh queues a read and discards the old folder response', async () => {
  const pane = new Kata(), pending = [], tasks = [];
  pane.context = {folder:'/old'}; pane.generation = 0; pane.detailVersion = 0; pane.recoverable = false;
  pane.state = {collection:{view:'folder'}, filters:{status:'',owner:'',labels:[]}, text:'', issues:[], rows:[], groups:[], selected:null, folded:new Set(), detail:null, listScroll:{scroll_to_item(){}}};
  globalThis.__kataExec = (_cmd,args,opts) => args[0] === 'projects' ? Promise.resolve({code:0,stdout:'{"kata_api_version":1,"projects":[{"uid":"p","name":"p"}]}'}) : args[0] === 'list' ? new Promise(resolve => pending.push({resolve,opts})) : Promise.resolve({code:0,stdout:'{"kata_api_version":1,"project_uid":"p"}'});
  const cx = {notify(){},spawn(fn){tasks.push(fn(this));}};
  pane.reloadList(cx); await Promise.resolve(); await Promise.resolve();
  pane.context = {folder:'/new'}; pane.reloadList(cx,true); pane.reloadList(cx,true);
  const reply = title => ({code:0,stdout:JSON.stringify({kata_api_version:1,issues:[{uid:title,qualified_id:`p#${title}`,title}],complete:true})});
  pending[0].resolve(reply('old')); await tasks[0]; await Promise.resolve(); await Promise.resolve();
  assert.equal(pending[1].opts.cwd,'/new'); assert.deepEqual(pane.state.issues,[]);
  pending[1].resolve(reply('new')); await tasks[1];
  assert.equal(pane.state.issues[0].title,'new');
  await Promise.all(tasks); delete globalThis.__kataExec;
});

test('empty folder identifies its project in the empty copy', async () => {
  const pane = new Kata(); pane.context = {folder:'/repo', machine:'box'}; pane.page = {limit:0};
  pane.state = {collection:{view:'folder'},filters:{status:'',owner:'',labels:[]},text:'',issues:[],groups:[],rows:[],selected:null,folded:new Set(),detail:null,detailError:null,lastOk:null,error:null,project:'',listScroll:{scroll_to_item(){}}};
  globalThis.__kataExec = async (_cmd,args) => ({code:0, stdout:JSON.stringify(args[0] === 'projects' ? {kata_api_version:1,projects:[{uid:'p',name:'p'}]} : args[0] === 'daemon' ? {kata_api_version:1,project_uid:'p'} : {kata_api_version:1,issues:[],complete:true})});
  let task; const context = {notify(){}, spawn(fn){ task = fn(this); }};
  try {
    pane.reloadList(context); await task;
    assert.equal(pane.state.project, 'p');
    assert.deepEqual(message(pane.state), {title:'No Issues in p', detail:'N creates one.', create:true});
  } finally { delete globalThis.__kataExec; }
});

test('title room converts window pixels to zoomed style pixels', () => {
  const cols = {priority:true, children:true, owner:false};
  const room = width => titleRoom({wide:true, size:{width}}, cols);
  const unzoomed = room(937 / 1.2);
  globalThis.__settings = {zoom:1.2};
  try { assert.equal(room(937), unzoomed); } finally { delete globalThis.__settings; }
});

test('unknown unfiltered totals are explicit in counts and empty results', async () => {
  const {countLine} = await import('../mods/kata-herdr/view/collections.js');
  const {collectionEmpty} = await import('../mods/kata-herdr/view/chrome.js');
  assert.equal(countLine({counts:{shown:2,total:null}}), '2 Issues shown; total unknown');
  const empty = collectionEmpty({collection:{view:'folder'}, counts:{shown:0,total:null}, filters:{owner:'alice'}});
  assert.equal(empty.title, 'No Issues match'); assert.match(empty.detail, /total is unknown/i);
});

test('empty filtered collection names the current clear shortcut', () => {
  const state={collection:{view:'all-open'},filters:{status:'open',owner:'',labels:[]},text:'',counts:{total:3}};
  assert.match(collectionEmpty(state).detail,/Shift\+X clears/);
});
