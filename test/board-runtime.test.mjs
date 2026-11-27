import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
const gpui = new URL('./stubs/gpui-record.mjs', import.meta.url).href;
const herdr = new URL('./stubs/herdr.mjs', import.meta.url).href;
registerHooks({resolve: (specifier, context, next) => specifier === 'herdr' ? {url:herdr, shortCircuit:true} :
  specifier === 'gpui-kit' || specifier === 'gpui-base' ? {url:gpui, shortCircuit:true} : next(specifier, context)});
const {default: Kata} = await import('../mods/kata-herdr/main.js');
const {renderBoard} = await import('../mods/kata-herdr/view/board.js');

function find(node, id) {
  if (!node || typeof node !== 'object') return null;
  if (node.id === id) return node;
  for (const child of node.nodes ?? []) { const found = find(child, id); if (found) return found; }
  return null;
}

test('rendered board routes documented press, move and release into a real move', async () => {
  let labels = ['needs-triage'];
  globalThis.herdrFixture = {exec: async (_cmd, args) => {
    if (args[0] === 'label') labels = args[1] === 'add' ? [...labels,args[3]] : labels.filter(x => x !== args[3]);
    return {code:0, stdout:JSON.stringify({kata_api_version:1,issue:{uid:'a',project_uid:'p1',qualified_id:'p#a',status:'open',labels:[...labels]}})};
  }, setShared(){}};
  const pane = new Kata(), issue = {uid:'a',short_id:'a',qualified_id:'p#a',status:'open',labels:[...labels]};
  pane.context = {folder:'/fixture'}; pane.generation = 0; pane.handle = {focus(){}};
  pane.state = {issues:[issue],selected:'a',project:'p',projectRow:{uid:'p1'},collection:{view:'project',projectUid:'p1'}};
  pane.board = {enabled:true,pending:new Set(),drag:null}; pane.reloadList = () => {};
  let task; const cx = {notify(){},spawn(fn){task = fn(cx);}};
  const board = renderBoard({...pane.board,columns:pane.boardColumns(),selected:'a',width:1200}, {}, pane.boardIntents());
  const event = (x, y) => ({position:{x,y},local_position:{x,y},bounds:{},modifiers:{}});
  find(board,'card-a').handlers.on_mouse_down(event(0,0),cx);
  board.handlers.on_mouse_move(event(8,0),cx);
  find(board,'lane-waiting').handlers.on_hover(true,cx);
  board.handlers.on_mouse_up(event(8,0),cx);
  await task;
  assert.deepEqual(labels,['waiting']);
  assert.equal(pane.board.drag,null);
});
