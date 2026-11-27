// Executed only by scripts/fixture.sh, against its disposable daemon and home.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFile, writeFile} from 'node:fs/promises';
import {registerHooks} from 'node:module';
registerHooks({resolve: (s, c, next) => s === 'herdr' ? {url:new URL('../stubs/herdr.mjs',import.meta.url).href, shortCircuit:true} : s === 'gpui-kit' || s === 'gpui-base' ? {url:new URL('../stubs/gpui.mjs',import.meta.url).href, shortCircuit:true} : next(s,c)});
const {default: Kata} = await import('../../mods/kata-herdr/main.js');
const {createOperatorSession} = await import('../../mods/kata-herdr/lib/operator-session.js');
const {run} = await import('../../mods/kata-herdr/lib/kata.js');
const {createToken, safeError} = await import('../../mods/kata-herdr/lib/operator.js');
const exec = async (cmd,args,options={}) => {const r=spawnSync(cmd,args,{encoding:'utf8',cwd:options.cwd}); return {code:r.status,stdout:r.stdout,stderr:r.stderr};};
const root=process.env.FIXTURE_ROOT, home=process.env.KATA_HOME, ref=`example-project#${process.env.FIXTURE_ISSUE}`;
const initial = JSON.parse((await exec('kata',['daemon','diagnose','--json'])).stdout);
await writeFile(`${home}/config.toml`, `active_daemon = "offline"\n[[daemon]]\nname = "offline"\nurl = "http://127.0.0.1:1"\n[[daemon]]\nname = "working"\nlocal = true\nhome = ${JSON.stringify(home)}\ninstance_uid = ${JSON.stringify(initial.observed_instance_uid)}\n[auth]\ntoken = "fixture-bootstrap-required-for-scoped-creds"\nrequire_token_identity = true\n`);
const ctx={folder:process.cwd(),kata_home:home,daemon:'offline'};
let views=[{}], signals=0;
const deps={exec,run,readTextFile:async path=>readFile(path,'utf8'),readViews:async()=>views,onMutation:()=>signals++};
const session=createOperatorSession(deps,ctx);
const offline=await exec('kata',['--daemon=offline','daemon','diagnose','--json']);
console.log('offline diagnose:', offline.code, JSON.parse(offline.stdout).state); assert.equal(offline.code,0); assert.notEqual(JSON.parse(offline.stdout).state,'ready');
await session.open('daemons'); assert.deepEqual(session.input().rows.map(r=>r.name),['offline','working']);
const switched=await session.stageSwitch('working'); assert.equal(switched.ok,true); session.setContext(switched.context);
await session.open('credentials'); const input={actor:'fixture-worker',issue:ref,expiresIn:'4h',tokenFile:`${root}/worker-auth`};
const create = data => createToken((args, context) => run(exec,args,context), switched.context, data);
for (const [data, expected] of [[{...input,issue:'not-a-valid-ref'},/Issue reference/], [{...input,tokenFile:`${root}/missing-dir/token`},/destination/], [{...input,expiresIn:'0.1s'},/whole seconds/], [{...input,expiresIn:'not-a-duration'},/whole seconds/]]) {
  let error; try { await create(data); } catch (e) { error=e; } assert.ok(error); assert.match(safeError(error,'create').message,expected);
}
await create({...input, actor:'millisecond-worker', expiresIn:'1000ms', tokenFile:`${root}/millisecond-auth`});
await create(input); await session.refresh(); const token=session.input().rows.find(t=>t.actor==='fixture-worker'); assert.ok(token);
let refusal; try { await create(input); } catch (e) { refusal=e; }
assert.ok(refusal); assert.match(safeError(refusal,'create').message,/already exists/);
session.ask(session.input().rows.find(t=>t.id===token.id)); await session.confirm(); assert.equal(signals,1); assert.ok(session.input().rows.find(t=>t.id===token.id).revoked_at);
let command, overlay; const issue=(await run(exec,['show','--',ref],switched.context)).issue; issue.qualified_id=ref;
globalThis.herdrFixture={exec,knownAgents:async()=>[{key:'true',installed:true,run:['/usr/bin/true']}],run:(name,args)=>{command={name,args};},openOverlay:options=>{overlay=options;},closeOverlay(){}};
session.setContext(ctx); await session.open('daemons');
const pane=new Kata(); pane.context=ctx; pane.generation=0; pane.detailVersion=0; pane.navigationVersion=0; pane.operatorPage='daemons'; pane.operator=session;
pane.state={issues:[issue],selected:issue.uid,projects:[],views:[]}; pane.board={}; pane.reloadList=()=>{};
let pending; const cx={notify(){},spawn(fn){pending=fn(cx);}};
pane.pageAction('switch',{name:'working'},cx); await pending; assert.equal(pane.context.daemon,'working');
pane.state.issues=[issue]; pane.state.selected=issue.uid; pane.openAgentPicker(cx); assert.equal(overlay.props.daemon,'working');
const picker=new Kata(); picker.pickerProps={...overlay.props,overlay:'popup'}; picker.picker={issue,agents:[{key:'true',installed:true,run:['/usr/bin/true']}],selected:'true',busy:false};
picker.startAgent('true',cx); await pending;
assert.deepEqual(command.args.argv,['/usr/bin/true']); assert.match(command.args.task,/--daemon='working'/);
console.log('operator fixture: offline diagnosis, alternate switch, launch recheck, token reservation and revoke passed');
