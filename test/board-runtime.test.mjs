import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
const gpui = new URL('./stubs/gpui-record.mjs', import.meta.url).href;
const herdr = new URL('./stubs/herdr.mjs', import.meta.url).href;
registerHooks({resolve: (specifier, context, next) => specifier === 'herdr' ? {url:herdr, shortCircuit:true} :
  specifier === 'gpui-kit' || specifier === 'gpui-base' ? {url:gpui, shortCircuit:true} : next(specifier, context)});
const {default: Kata} = await import('../mods/kata-herdr/main.js');
const {renderBoard, boardColumns} = await import('../mods/kata-herdr/view/board.js');

function find(node, id) {
  if (!node || typeof node !== 'object') return null;
  if (node.id === id) return node;
  for (const child of node.nodes ?? []) { const found = find(child, id); if (found) return found; }
  return null;
}

function content(node) {
  if (typeof node === 'string') return [node];
  return (node?.nodes ?? []).flatMap(content);
}

test('Board h j k l navigate like arrows without using the hidden list', () => {
  const a={uid:'a',status:'open',labels:['needs-triage']}, b={uid:'b',status:'open',labels:['needs-triage']}, other={uid:'other',status:'open',labels:[]};
  const pane=new Kata(); pane.board={enabled:true,empty:null,pending:new Set()}; pane.detailVersion=0;
  pane.state={issues:[a,b,other],rows:[{issue:other},{issue:a,hasChildren:true},{issue:b}],selected:'a',focus:'list',menu:{open:false},projectRow:{uid:'p'},collection:{view:'project',projectUid:'p'},folded:new Set(),listScroll:{scroll_to_item(){}}};
  pane.reloadDetail=()=>{}; let hidden=0; pane.follow=()=>hidden++; pane.toggle=()=>hidden++;
  const cx={notify(){}}; const key=keystroke=>pane.key({keystroke},cx);
  key('j'); assert.equal(pane.state.selected,'b');
  key('k'); assert.equal(pane.state.selected,'a');
  key('h'); assert.equal(pane.state.selected,'other');
  key('l'); assert.equal(pane.state.selected,'a');
  assert.equal(hidden,0);
  pane.state.focus='detail'; pane.state.tab='comments'; key('l'); assert.equal(pane.state.tab,'comments'); assert.equal(pane.state.selected,'a');
});

test('Done count includes only eligible cards before applying its cap', () => {
  const closed = (uid, closed_at) => ({uid,short_id:uid,status:'closed',closed_at});
  const issues = [closed('new','2026-01-20T12:00:00Z'), closed('edge','2026-01-06T12:00:00Z'), closed('old','2026-01-01T12:00:00Z'), closed('bad','invalid')];
  for (const [cap, expected] of [[1,'1 of 2'], [3,'2']]) {
    const columns = boardColumns(issues,{labels:[],done_days:14,done_cards:cap},'2026-01-20');
    const board = renderBoard({columns,selected:null,width:1200},{},{});
    assert.ok(content(find(board,'lane-head-~done')).includes(expected));
    assert.deepEqual(columns.at(-1).issues.map(i => i.uid), cap === 1 ? ['new'] : ['new','edge']);
    assert.equal(columns.at(-1).total,2);
  }
});

test('valid lane names and sentinels have distinct rendered IDs', () => {
  const columns=boardColumns([],{labels:['none','done','x:y','x_y']},'2026-01-20');
  for (const width of [1200,500]) {
    const board=renderBoard({columns,selected:null,width},{},{}), ids=[];
    const walk = node => { if (!node || typeof node !== 'object') return; if(node.id) ids.push(node.id); for(const child of node.nodes ?? []) walk(child); };
    walk(board); assert.equal(new Set(ids).size,ids.length);
  }
});

for (const target of ['card-a', 'lane-head-waiting', 'lane-head-needs-triage']) {
  test(`rendered ${target} click routes subsequent keys to the board`, () => {
    const pane = new Kata(), issue = {uid:'a',short_id:'a',qualified_id:'p#a',status:'open',labels:['waiting']};
    let focused = 0, notifications = 0; const moves = [];
    pane.state = {issues:[issue],rows:[{issue}],selected:'a',focus:'detail',menu:{open:false},project:'p',projectRow:{uid:'p1'},collection:{view:'project',projectUid:'p1'},listScroll:{scroll_to_item(){}}};
    pane.board = {enabled:true,empty:null,drag:null,pending:new Set()};
    pane.handle = {focus(){focused++;}}; pane.reloadDetail = () => {}; pane.boardMove = (...args) => moves.push(args);
    const cx = {notify(){notifications++;}};
    const board = renderBoard({...pane.board,columns:pane.boardColumns(),selected:'a',width:1200},{},pane.boardIntents());
    find(board,target).handlers.on_click({click_count:1},cx);
    assert.equal(pane.state.focus,'list'); assert.ok(focused); assert.ok(notifications);
    if (target === 'lane-head-needs-triage') {
      pane.key({keystroke:'right'},cx);
      assert.equal(pane.boardCursor().lane,'needs-info');
    } else {
      pane.key({keystroke:'>'},cx);
      assert.deepEqual(moves.map(([,from,to]) => [from,to]),[['waiting',' done']]);
    }
  });
}

test('rendered board routes documented press, move and release into a real move', async () => {
  let labels = ['needs-triage'];
  globalThis.herdrFixture = {exec: async (_cmd, args) => {
    if (args[0] === 'label') labels = args[1] === 'add' ? [...labels,args.at(-1)] : labels.filter(x => x !== args.at(-1));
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


test('rendered drag moves a real fixture issue through the CLI transport', {skip: !process.env.FIXTURE_ISSUE}, async () => {
  const {execFileSync} = await import('node:child_process');
  const cli = args => JSON.parse(execFileSync('kata',[...args,'--json'],{encoding:'utf8'}));
  const created = cli(['create','Independent board fixture']).issue, ref = `example-project#${created.short_id}`;
  cli(['label','add',ref,'bug']); cli(['label','add',ref,'needs-triage']);
  const issue = {...cli(['show',ref]).issue,qualified_id:ref};
  globalThis.herdrFixture = {exec:async (cmd,args) => ({code:0,stdout:execFileSync(cmd,args,{encoding:'utf8'})}),setShared(){}};
  const pane = new Kata(); pane.context = {folder:process.cwd()}; pane.generation = 0; pane.handle = {focus(){}};
  pane.state = {issues:[issue],selected:issue.uid,project:'example-project',projectRow:{uid:issue.project_uid},collection:{view:'project',projectUid:issue.project_uid}};
  pane.board = {enabled:true,empty:null,drag:null,pending:new Set(),notice:null}; pane.reloadList = () => {};
  let task; const cx = {notify(){},spawn(fn){task=fn(cx);}};
  const board = renderBoard({...pane.board,columns:pane.boardColumns(),selected:issue.uid,width:1200},{},pane.boardIntents());
  const event = x => ({position:{x,y:0},local_position:{x,y:0},bounds:{},modifiers:{}});
  find(board,`card-${issue.uid}`).handlers.on_mouse_down(event(0),cx);
  board.handlers.on_mouse_move(event(8),cx); find(board,'lane-waiting').handlers.on_hover(true,cx); board.handlers.on_mouse_up(event(8),cx);
  await task; assert.equal(pane.board.notice,null); assert.deepEqual(cli(['show',ref]).issue.labels.sort(),['bug','waiting']);
});
