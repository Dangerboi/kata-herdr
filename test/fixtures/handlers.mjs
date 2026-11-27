// Invoked by fixture.sh only: production handlers with a real synthetic Kata daemon.
import assert from 'node:assert/strict';
import {assertFixture} from './isolation.mjs';
import {spawnSync} from 'node:child_process';
import {registerHooks} from 'node:module';
assertFixture();
const gpui = new URL('../stubs/gpui.mjs', import.meta.url).href, herdr = new URL('../stubs/herdr.mjs', import.meta.url).href;
registerHooks({resolve: (specifier, context, next) => specifier === 'herdr' ? {url:herdr, shortCircuit:true} : specifier === 'gpui-kit' || specifier === 'gpui-base' ? {url:gpui, shortCircuit:true} : next(specifier, context)});
const {default: Kata} = await import('../../mods/kata-herdr/main.js');
// Direct invocation with an override must fail before either script can call Kata.
for (const file of ['handlers.mjs','writes.mjs']) for (const key of ['KATA_SERVER','KATA_DSN']) {
  const result = spawnSync(process.execPath, [new URL(file, import.meta.url).pathname], {env:{...process.env,[key]:'fixture-invalid'}, encoding:'utf8'});
  assert.notEqual(result.status, 0); assert.match(result.stderr, /isolated scripts\/fixture.sh environment/);
}
let fail = false, overlay, store = {};
globalThis.herdrFixture = {exec: async (cmd, args, opts) => { if (fail) return {code:7, stderr:'fixture unavailable'}; const r = spawnSync(cmd, args, {cwd:opts.cwd, encoding:'utf8'}); return {code:r.status, stdout:r.stdout, stderr:r.stderr}; }, openOverlay: value => {overlay = value;}, shared: key => store[key], setShared: (key,value) => {store[key] = value;}, closeOverlay(){}, notify(){}};
const pane = new Kata(), tasks = [];
const cx = {notify(){}, spawn(fn){tasks.push(fn(cx));}};
pane.context = {folder:process.cwd()}; pane.generation = 0; pane.detailVersion = 0;
pane.state = {collection:null, projects:[], views:[], filters:{status:'',owner:'',labels:[]}, text:'', issues:[], rows:[], groups:[], folded:new Set(), selected:null, foreign:null, detail:null, listScroll:{scroll_to_item(){}}};
pane.reloadList(cx); while (tasks.length) await tasks.shift();
assert.equal(pane.state.folderProject.name, 'example-project'); assert.ok(pane.state.rows.some(r => r.issue));
const expected = {today:['Fixture parent'], upcoming:['First child'], deadlines:['First child'], 'all-open':['Fixture parent','First child','Other project issue'], logbook:['Completed child']};
for (const [view, titles] of Object.entries(expected)) {
  pane.openCollection({view}, cx); while (tasks.length) await tasks.shift();
  for (const title of titles) assert.ok(pane.state.issues.some(issue => issue.title === title), `${view}: ${title}`);
  assert.ok(pane.state.groups.length, `${view}: groups`);
}
pane.context = {folder:process.env.FIXTURE_EMPTY};
pane.openCollection({view:'folder'}, cx); while (tasks.length) await tasks.shift();
assert.equal(pane.state.collection.view, 'folder'); assert.deepEqual(pane.state.issues, []); assert.equal(pane.state.folderProject.name, 'empty-project');
pane.openCollectionCard('view', cx);
assert.deepEqual(overlay.props.base, {view:'project', projectUid:pane.state.folderProject.uid});
pane.context = {folder:process.env.FIXTURE_REPO}; pane.openCollection({view:'all-open'}, cx); while (tasks.length) await tasks.shift();
const parent = pane.state.issues.find(issue => issue.title === 'Other project issue');
const child = new Kata(); child.context = pane.context; child.card = {kind:'create', invalid:()=>null, values:()=>({title:'Foreign fixture child',parent:parent.qualified_id})}; child.cardProps = {}; child.cardStatus = {};
child.saveCard(cx); while (tasks.length) await tasks.shift();
assert.equal(child.cardStatus.error, null);
pane.reloadList(cx, true); while (tasks.length) await tasks.shift();
const created = pane.state.issues.find(issue => issue.title === 'Foreign fixture child');
assert.equal(created.project_uid, parent.project_uid); assert.equal(created.parent.uid, parent.uid);
fail = true; pane.openCollection({view:'logbook'}, cx); while (tasks.length) await tasks.shift();
assert.equal(pane.state.rows.length, 0); assert.ok(pane.state.error);
console.log('fixture production handlers: authoritative bound project, populated list, failed switch clears rows');
