// Invoked by fixture.sh only: production handlers with a real synthetic Kata daemon.
import assert from 'node:assert/strict';
import {realpathSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {registerHooks} from 'node:module';
if (!process.env.FIXTURE_ROOT?.startsWith('/tmp/kata-herdr.') || process.cwd() !== realpathSync(`${process.env.FIXTURE_ROOT}/repo`) || process.env.KATA_HOME !== `${process.env.FIXTURE_ROOT}/kata`) throw new Error('Run only through scripts/fixture.sh');
const gpui = new URL('../stubs/gpui.mjs', import.meta.url).href, herdr = new URL('../stubs/herdr.mjs', import.meta.url).href;
registerHooks({resolve: (specifier, context, next) => specifier === 'herdr' ? {url:herdr, shortCircuit:true} : specifier === 'gpui-kit' || specifier === 'gpui-base' ? {url:gpui, shortCircuit:true} : next(specifier, context)});
const {default: Kata} = await import('../../mods/kata-herdr/main.js');
let fail = false;
globalThis.herdrFixture = {exec: async (cmd, args, opts) => { if (fail) return {code:7, stderr:'fixture unavailable'}; const r = spawnSync(cmd, args, {cwd:opts.cwd, encoding:'utf8'}); return {code:r.status, stdout:r.stdout, stderr:r.stderr}; }};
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
assert.equal(pane.state.collection.view, 'folder'); assert.deepEqual(pane.state.issues, []); assert.equal(pane.state.folderProject, null);
fail = true; pane.openCollection({view:'logbook'}, cx); assert.equal(pane.state.rows.length, 0); while (tasks.length) await tasks.shift();
assert.equal(pane.state.rows.length, 0); assert.ok(pane.state.error);
console.log('fixture production handlers: authoritative bound project, populated list, failed switch clears rows');
