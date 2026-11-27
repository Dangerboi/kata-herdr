import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const root = new URL('../mods/kata-herdr/', import.meta.url);
const source = await readFile(new URL('main.js', root), 'utf8');
const stub = code => `data:text/javascript,${encodeURIComponent(code)}`;
const modules = {
  'gpui-kit': stub('export class View {}'),
  'gpui-base': stub('export const h_flex=()=>{},v_flex=()=>{},VirtualListScrollHandle={new:()=>({scroll_to_item(){}})}'),
  'herdr': stub('export const checking=()=>true,exec=(...args)=>globalThis.__kataExec(...args),focused=()=>globalThis.__focus || null,nextCommand=()=>{},panes=()=>globalThis.__panes || [],props=()=>({}),readTextFile=()=>{},spaces=()=>[],theme=()=>{}'),
};
let code = source.replace(/from '([^']+)'/g, (_, path) => `from '${modules[path] || new URL(path, root).href}'`);
// Rendering modules import host-only packages; navigation does not invoke them.
code = code.replace(/import \{ renderList \}[^\n]+\n/, '').replace(/import \{ renderDetail \}[^\n]+\n/, '').replace(/import \{ renderHeader[^\n]+\n/, '');
const {default: Kata} = await import(stub(code));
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

test('recovery is tied to this pane and only follows an unbound space context', () => {
  const pane = new Kata(); pane.props = {}; pane.context = {folder:'/space',machine:null};
  pane.state = {error:{kind:'unbound'}}; pane.recoverable = true; pane.ownPane = 'mine';
  pane.handle = {is_focused:()=>false}; let reloads = 0; pane.reloadList = () => reloads++;
  globalThis.__focus = {pane:'other',tab:'other-tab'};
  globalThis.__panes = [{pane:'other-terminal',tab:'other-tab',terminal:'t',cwd:'/wrong'}, {pane:'terminal',tab:'mine-tab',terminal:'t2',cwd:'/right'}];
  pane.recoverContext(cx); assert.equal(pane.context.folder,'/space');
  globalThis.__focus = {pane:'mine',tab:'mine-tab'};
  pane.recoverContext(cx); assert.equal(pane.context.folder,'/right'); assert.equal(reloads,1);
  globalThis.__focus = {pane:'other',tab:'other-tab'}; pane.recoverContext(cx, true);
  assert.equal(pane.context.folder,'/right');
  delete globalThis.__focus; delete globalThis.__panes;
});
