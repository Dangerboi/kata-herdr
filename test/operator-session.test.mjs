import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createOperatorSession, kataConfigPath} from '../mods/kata-herdr/lib/operator-session.js';

const deferred = () => { let resolve, reject; const promise = new Promise((a,b) => {resolve=a; reject=b;}); return {promise, resolve, reject}; };
const toml = `active_daemon = 'alpha'\n[[daemon]]\nname='alpha'\nurl='https://user:password@example.invalid/path?token=secret'\ntoken='secret'\n[[daemon]]\nname='beta'\nlocal=true\n`;
function setup(overrides = {}) {
  const calls = [];
  const deps = {exec: async (_cmd, args) => ({code: 0, stdout: args[0] === 'KATA_HOME' ? '/fixture/kata\n' : '/fixture\n'}),
    readTextFile: async () => toml, readViews: async () => [], fileExists: async () => false, now: () => 123,
    run: async (_exec, args, context) => {calls.push({args, context}); if (args[0] === 'daemon') return {state:'ready', profile:context.daemon ?? 'alpha'}; if (args[0] === 'tokens') return {tokens:[{id:1, actor:'fixture', token:'secret'}]}; return {statuses:[]};}, ...overrides};
  return {session:createOperatorSession(deps, {folder:'/fixture', daemon:'alpha'}), deps, calls};
}
test('catalog path uses execution environment and Kata home precedence', async () => {
  const calls=[]; const exec=async (_c,args,options) => {calls.push({args, options}); return {code:0,stdout:args[0] === 'KATA_HOME' ? 'relative\n' : '/wrong\n'};};
  assert.equal(await kataConfigPath(exec, {folder:'/workspace', machine:'remote'}), '/workspace/relative/config.toml');
  assert.equal(calls[0].options.on, 'remote');
  assert.equal(await kataConfigPath(async (_c,args) => args[0] === 'KATA_HOME' ? {code:1} : {code:0,stdout:'/home/fixture\n'}, {}), '/home/fixture/.kata/config.toml');
});
test('safe catalog uses TOML and selected diagnosis; staged switching does not change context', async () => {
  const {session,calls}=setup(); await session.open('daemons');
  assert.deepEqual(session.input().rows.map(x=>x.name), ['alpha','beta']);
  const result = await session.stageSwitch('beta'); assert.equal(result.ok,true); assert.equal(result.context.daemon,'beta');
  await session.refresh(); assert.equal(calls.at(-1).context.daemon,'alpha');
  assert.equal((await session.stageSwitch('runtime')).ok,false);
});
test('superseded switches retain original context', async () => {
  const wait=deferred(); const {session}=setup({run:async (_e,args,ctx) => args[0] === 'daemon' && ctx.daemon === 'beta' ? wait.promise : {state:'ready',profile:'alpha'}});
  await session.open('daemons'); const staged=session.stageSwitch('beta'); session.setContext({folder:'/fixture',daemon:'gamma'}); wait.resolve({state:'ready',profile:'beta'});
  assert.deepEqual(await staged,{ok:false,stale:true});
});
test('failed refresh retains safe read; stale reads cannot repopulate after leave or switch', async () => {
  let response={tokens:[{id:1,actor:'safe',token:'secret'}]}; const {session}=setup({run:async()=> {if (response instanceof Error) throw response; return await response;}});
  await session.open('credentials'); response=new Error('permission denied secret'); await session.refresh();
  assert.equal(session.input().rows[0].actor,'safe'); assert.equal(session.input().asOf,123); assert.equal(session.input().error.kind,'denied'); assert(!JSON.stringify(session.input()).includes('secret'));
  const pending=deferred(); response=pending.promise; const read=session.refresh(); session.leave(); pending.resolve({tokens:[{id:2}]}); await read; assert.equal(session.input(),null);
  const pending2=deferred(); response=pending2.promise; const open=session.open('credentials'); session.setContext({daemon:'new'}); pending2.resolve({tokens:[{id:3}]}); await open; assert.deepEqual(session.input().rows,[]);
});
test('confirmation is discarded across contexts, including matching IDs and in-flight failures', async () => {
  const calls=[]; const wait=deferred(); let delay=false;
  const {session}=setup({run:async (_e,args,ctx)=> { calls.push({args,ctx}); if (args[1] === 'revoke') { if (delay) return wait.promise; return {token:{id:2}}; } return {tokens:[{id:2,actor:ctx.folder}]}; }});
  await session.open('credentials'); session.ask(session.input().rows[0]);
  session.setContext({folder:'/other'}); await session.refresh(); assert.equal(session.input().confirm,null);
  await session.confirm(); assert.equal(calls.filter(c=>c.args[1] === 'revoke').length,0);
  session.ask(session.input().rows[0]); delay=true; const pending=session.confirm();
  session.setContext({folder:'/third'}); wait.reject(Error('sensitive failure')); await pending;
  assert.equal(session.input().notice,null);
});
test('catalog stays available when daemon diagnosis cannot run', async () => {
  const {session}=setup({run:async()=> {throw {kind:'missing'};}});
  await session.open('daemons'); assert.deepEqual(session.input().rows.map(r=>r.name),['alpha','beta']); assert.equal(session.input().status_display,null);
});
test('config reports parse errors and independent saved view failures safely', async () => {
  let badConfig=false, badViews=false, malformed=true;
  const {session}=setup({readTextFile:async()=> {if (badConfig) throw Error('secret'); return malformed ? `[auth]\ntoken = \"secret` : toml;}, readViews:async()=> {if (badViews) throw Error('secret'); return [{},{}];}});
  await session.open('config'); assert.equal(session.input().rows[0].status,'broken'); assert.equal(session.input().rows[1].summary,'2 views'); assert(!JSON.stringify(session.input()).includes('secret')); malformed=false; badConfig=true; await session.refresh(); assert.deepEqual(session.input().rows.map(r=>r.status),['broken','ok']);
  badConfig=false; badViews=true; await session.refresh(); assert.deepEqual(session.input().rows.map(r=>r.status),['ok','broken']);
});
test('Kata local profile diagnosis accepts daemon flag without profile', async () => {
  const {session}=setup({run:async (_e,args,ctx) => (ctx.daemon === 'beta' ? {state:'ready',source:'daemon_flag',kind:'local'} : {state:'ready',profile:'alpha'})});
  await session.open('daemons');
  const result=await session.stageSwitch('beta'); assert.equal(result.ok,true);
  session.setContext(result.context); await session.refresh();
  assert.equal(session.input().status_display.selected.profile,'beta');
});

test('uncertain revoke reconciles all views without exposing a transport error', async () => {
  let revoked=false, signals=0;
  const {session}=setup({onMutation:()=>signals++, run:async (_e,args)=>{
    if (args[1]==='revoke') {revoked=true; throw {kind:'other',message:'lost secret reply'};}
    return {tokens:[{id:1,revoked_at:revoked?'2026-01-01T00:00:00Z':null}]};
  }});
  await session.open('credentials'); session.ask(session.input().rows[0]); await session.confirm();
  assert.equal(signals,1); assert.ok(session.input().rows[0].revoked_at);
  assert.match(session.input().notice.text,/may have been revoked/i); assert(!JSON.stringify(session.input()).includes('secret'));
});

test('Config shows safe actionable source-specific errors without exposing source contents', async () => {
  const {session}=setup({readTextFile:async()=>{throw Error('permission denied /private token=secret');},readViews:async()=>[{}]});
  await session.open('config'); const [config,views]=session.input().rows;
  assert.match(config.detail,/permission/i); assert.match(config.detail,/access/i); assert.equal(views.status,'ok');
  assert(!JSON.stringify(session.input()).includes('secret')); assert(!JSON.stringify(session.input()).includes('/private'));
  const broken=setup({readTextFile:async()=>`bad = "secret`,readViews:async()=>{throw Error('Unsupported version: secret');}}).session;
  await broken.open('config'); assert.match(broken.input().rows[0].detail,/valid TOML/i); assert.match(broken.input().rows[1].detail,/saved views/i); assert(!JSON.stringify(broken.input()).includes('secret'));
});


test('invalid revoke success metadata still refreshes and warns', async () => {
  let calls=0, signals=0;
  const {session}=setup({onMutation:()=>signals++,run:async (_e,args)=>args[1]==='revoke' ? {} : {tokens:[{id:1,revoked_at:++calls > 1 ? '2026-01-01T00:00:00Z' : null}]}});
  await session.open('credentials'); session.ask(session.input().rows[0]); await session.confirm();
  assert.equal(signals,1); assert.match(session.input().notice.text,/may have been revoked/); assert.ok(session.input().rows[0].revoked_at);
});

test('uncertain revoke after context change still signals other panes', async () => {
  const wait=deferred(); let signals=0;
  const {session}=setup({onMutation:()=>signals++,run:async (_e,args)=>args[1]==='revoke' ? wait.promise : {tokens:[{id:1}]}});
  await session.open('credentials'); session.ask(session.input().rows[0]); const write=session.confirm(); session.setContext({folder:'/other'});
  wait.reject({kind:'other',message:'secret'}); await write; assert.equal(signals,1); assert.equal(session.input().notice,null);
});

test('switch staging rejects failed initial reads and discards superseded staged reads', async () => {
  const {session}=setup(); await session.open('daemons');
  const failed=await session.stageSwitch('beta',async()=>{throw Error('private failure');});
  assert.equal(failed.ok,false); assert.match(session.input().notice.text,/could not be completed/i); assert(!JSON.stringify(session.input()).includes('private'));
  const pending=deferred(); const first=session.stageSwitch('beta',()=>pending.promise);
  await Promise.resolve(); await Promise.resolve();
  const second=await session.stageSwitch('beta',async()=>{}); assert.equal(second.ok,true);
  pending.resolve(); assert.deepEqual(await first,{ok:false,stale:true});
});

test('explicit stopped local profile stages a read, but unavailable remote is refused', async () => {
  let target={state:'stopped_local_profile',source:'daemon_flag',kind:'local_profile',profile:'beta'}, reads=0;
  const {session}=setup({run:async (_e,args,ctx)=>ctx.daemon==='beta' ? target : {state:'ready',profile:'alpha'}});
  await session.open('daemons');
  let result=await session.stageSwitch('beta',async ctx=>{reads++; assert.equal(ctx.daemon,'beta');});
  assert.equal(result.ok,true); assert.equal(reads,1);
  result=await session.stageSwitch('beta',async()=>{throw Error('failed startup');}); assert.equal(result.ok,false);
  target={state:'unknown_loopback_endpoint',source:'daemon_flag',kind:'remote',profile:'beta'};
  result=await session.stageSwitch('beta',async()=>{reads++;}); assert.equal(result.ok,false); assert.equal(reads,1);
  target={state:'stopped_local_profile',source:'daemon_flag',kind:'local_profile',profile:'other'};
  assert.equal((await session.stageSwitch('beta',async()=>{reads++;})).ok,false); assert.equal(reads,1);
});

test('every credentials read, including post-revoke reconciliation, updates its throttle', async () => {
  let reads=0; const {session}=setup({onCredentialRead:()=>reads++, run:async (_e,args)=>args[1]==='revoke' ? {token:{id:1}} : {tokens:[{id:1}]}});
  await session.open('credentials'); assert.equal(reads,1);
  await session.refresh(); assert.equal(reads,2);
  session.ask(session.input().rows[0]); await session.confirm(); assert.equal(reads,3);
});

test('duplicate exact daemon names mark config broken without exposing config contents', async () => {
  const duplicate=`[[daemon]]\nname='alpha'\nurl='https://example.invalid'\n[[daemon]]\nname='alpha'\ntoken='private-secret'\nurl='https://other.invalid'\n`;
  const {session}=setup({readTextFile:async()=>duplicate}); await session.open('config');
  const row=session.input().rows.find(x=>x.label==='Kata config'); assert.equal(row.status,'broken'); assert(!JSON.stringify(row).includes('private-secret')); assert(!JSON.stringify(row).includes('alpha'));
});

test('selecting current daemon is a no-op and supersedes pending switches', async () => {
  const wait=deferred(); let reads=0; const {session}=setup({run:async (_e,args,ctx)=>ctx.daemon==='beta' ? wait.promise : {state:'ready',profile:'alpha'}});
  await session.open('daemons'); const pending=session.stageSwitch('beta',async()=>{reads++;});
  const same=await session.stageSwitch('alpha',async()=>{reads++;}); assert.equal(same.ok,false); assert.equal(same.unchanged,true);
  wait.resolve({state:'ready',profile:'beta'}); assert.deepEqual(await pending,{ok:false,stale:true}); assert.equal(reads,0);
});

test('catalog duplicate check matches exact names and does not probe offline profiles', async () => {
  const distinct="[[daemon]]\nname='Alpha'\nurl='https://a.invalid'\n[[daemon]]\nname='alpha'\nurl='https://b.invalid'\n"; let calls=0;
  const {session}=setup({readTextFile:async()=>distinct,run:async()=>{calls++; throw Error('offline');}});
  await session.open('config'); assert.equal(session.input().rows[0].status,'ok'); assert.equal(calls,0);
});

test('diagnosed current profile is a no-op even without an explicit daemon flag', async () => {
  const {session,calls}=setup(); session.setContext({folder:'/fixture'}); await session.open('daemons');
  const before=calls.length; assert.deepEqual(await session.stageSwitch('alpha'),{ok:false,unchanged:true}); assert.equal(calls.length,before);
});
