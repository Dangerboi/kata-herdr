import {test} from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
register('./host-loader.mjs', import.meta.url);
const {default: Kata} = await import('../mods/kata-herdr/main.js');
const {message, renderConnectionWarning} = await import('../mods/kata-herdr/view/chrome.js');
const issues = [{uid:'p',qualified_id:'p#p'}, {uid:'c',qualified_id:'p#c',parent:{qualified_id:'p#p'}}];
const cx = {notify(){}};
test('folding over selection and explicit navigation preserve visible selection', () => {
  const pane = new Kata(); pane.state = {issues, rows:[], selected:'c', folded:new Set(), focus:'list', tab:'links', detail:{}, listScroll:{scroll_to_item(){}}};
  pane.reloadDetail = () => {}; pane.rebuild(); pane.toggle(issues[0],cx);
  assert.equal(pane.state.selected, 'p'); assert.deepEqual([...pane.state.folded], ['p']);
  pane.rebuild(); assert.deepEqual([...pane.state.folded], ['p']); assert.equal(pane.state.tab,'links');
  pane.follow(issues[1],cx); assert.equal(pane.state.selected,'c'); assert.equal(pane.state.folded.size,0);
  pane.follow({qualified_id:'other#id'},cx); assert.equal(pane.state.selected,'c');
});

test('late detail response cannot overwrite a newer selection', async () => {
  const pane = new Kata(); pane.context = {}; pane.state = {issues, selected:'p', detail:null, detailError:null};
  let finish; globalThis.__kataExec = () => new Promise(resolve => { finish = resolve; });
  let task; const cx = {notify(){}, spawn(fn){ task = fn(this); }};
  pane.reloadDetail(cx); pane.state.selected = 'c';
  finish({code:0, stdout:JSON.stringify({kata_api_version:1,issue:issues[0]})});
  await task; assert.equal(pane.state.detail, null);
  delete globalThis.__kataExec;
});

test('recovery is tied to this pane even when the space was initialized', () => {
  const pane = new Kata(); pane.props = {}; pane.context = {folder:'/space',machine:null};
  pane.state = {error:null, issues, rows:issues, selected:'p', detail:{}, lastOk:1}; pane.recoverable = true; pane.ownPane = 'mine';
  pane.handle = {is_focused:()=>false}; let reloads = 0; pane.reloadList = () => reloads++;
  globalThis.__focus = {pane:'other',tab:'other-tab'};
  globalThis.__panes = [{pane:'other-terminal',tab:'other-tab',terminal:'t',cwd:'/wrong'}, {pane:'terminal',tab:'mine-tab',terminal:'t2',cwd:'/right'}];
  pane.recoverContext(cx); assert.equal(pane.context.folder,'/space');
  globalThis.__focus = {pane:'mine',tab:'mine-tab'};
  pane.recoverContext(cx); assert.equal(pane.context.folder,'/right'); assert.equal(reloads,1);
  assert.deepEqual(pane.page, {limit:0});
  assert.deepEqual(pane.state.issues, []); assert.equal(pane.state.detail, null); assert.equal(pane.state.lastOk, null);
  globalThis.__focus = {pane:'other',tab:'other-tab'}; pane.recoverContext(cx, true);
  assert.equal(pane.context.folder,'/right');
  delete globalThis.__focus; delete globalThis.__panes;
});

test('tick redraws on minute changes and always refreshes', () => {
  const pane = new Kata(); let notices = 0, reads = 0;
  pane.minute = Math.floor(Date.now() / 60000) - 2;
  pane.reloadList = () => reads++;
  const context = {notify(){ notices++; }};
  pane.tick(context); pane.tick(context);
  assert.equal(notices, 1); assert.equal(reads, 2);
});

test('keyboard folding uses the local toggle', () => {
  const pane = new Kata(); pane.state = {issues, rows:[], selected:'p', folded:new Set(), focus:'list', listScroll:{scroll_to_item(){}}};
  pane.rebuild(); pane.key({keystroke:'left'}, cx);
  assert.deepEqual([...pane.state.folded], ['p']);
  pane.key({keystroke:'right'}, cx); assert.equal(pane.state.folded.size, 0);
});

test('handlers omit toggle and oversized list gets specific messages', () => {
  const pane = new Kata(); pane.init({}, {focus_handle:()=>({}), notify(){}});
  assert.equal(Object.hasOwn(pane.handlers, 'toggle'), false);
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

test('manual refresh queues a new read and drops old context results', async () => {
  const pane = new Kata(); pane.context = {folder:'/space'}; pane.props = {}; pane.recoverable = true; pane.ownPane = 'mine';
  pane.handle = {is_focused:()=>false}; pane.state = {issues:[], rows:[], selected:null, folded:new Set(), detail:null, detailError:null, lastOk:null, error:null, listScroll:{scroll_to_item(){}}};
  const pending = [], tasks = [];
  globalThis.__kataExec = (_cmd, args, opts) => new Promise(resolve => pending.push({resolve, args, opts}));
  const context = {notify(){}, spawn(fn){ tasks.push(fn(this)); }};
  pane.reloadList(context); pane.refresh(context);
  assert.equal(pending.length, 1);
  globalThis.__focus = {pane:'mine',tab:'t'}; globalThis.__panes = [{pane:'terminal',tab:'t',terminal:'t',cwd:'/terminal'}];
  pane.recoverContext(context);
  const reply = title => ({code:0, stdout:JSON.stringify({kata_api_version:1,issues:[{uid:'a',qualified_id:'p#a',title}],complete:true})});
  pending[0].resolve(reply('old')); await tasks[0];
  assert.equal(pending[1].opts.cwd, '/terminal'); assert.deepEqual(pane.state.issues, []);
  pending[1].resolve(reply('new')); await tasks[1];
  assert.equal(pane.state.issues[0].title, 'new');
  pending[2].resolve({code:0,stdout:'{"kata_api_version":1}'}); await tasks[2];
  delete globalThis.__kataExec; delete globalThis.__focus; delete globalThis.__panes;
});

test('empty project label walks Windows ancestors', async () => {
  const paths = []; globalThis.__readTextFile = async path => { paths.push(path); return path === 'C:\\repo\\.kata.toml' ? '[project]\nname = "sample"' : ''; };
  const pane = new Kata(); pane.context = {folder:'C:\\repo\\nested',machine:'box'};
  assert.equal(await pane.projectName(), 'sample');
  assert.deepEqual(paths, ['C:\\repo\\nested\\.kata.toml','C:\\repo\\.kata.toml']);
  delete globalThis.__readTextFile;
});

test('refresh during a read fetches newer data after it finishes', async () => {
  const pane = new Kata(); pane.context = {}; pane.recoverable = false;
  pane.state = {issues:[], rows:[], selected:null, folded:new Set(), detail:null, detailError:null, lastOk:null, error:null, listScroll:{scroll_to_item(){}}};
  const pending = [], tasks = [];
  globalThis.__kataExec = (_cmd, args) => new Promise(resolve => pending.push({resolve, args}));
  const context = {notify(){}, spawn(fn){ tasks.push(fn(this)); }};
  pane.reloadList(context); pane.refresh(context); pane.refresh(context);
  const reply = title => ({code:0,stdout:JSON.stringify({kata_api_version:1,issues:[{uid:'a',qualified_id:'p#a',title}],complete:true})});
  pending[0].resolve(reply('old')); await tasks[0];
  assert.equal(pending.filter(p => p.args[0] === 'list').length, 2);
  pending.findLast(p => p.args[0] === 'list').resolve(reply('new')); await tasks.at(-1);
  assert.equal(pane.state.issues[0].title, 'new');
  pending.find(p => p.args[0] === 'show').resolve({code:0,stdout:'{"kata_api_version":1}'});
  await Promise.all(tasks);
  delete globalThis.__kataExec;
});
