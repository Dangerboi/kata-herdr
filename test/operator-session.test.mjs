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
  assert.equal(session.input().rows[0].endpoint, 'example.invalid');
  assert(!JSON.stringify(session.input()).includes('secret'));
  const result = await session.stageSwitch('beta'); assert.equal(result.ok,true); assert.equal(result.context.daemon,'beta');
  await session.refresh(); assert.equal(calls.at(-1).context.daemon,'alpha');
  assert.equal((await session.stageSwitch('runtime')).ok,false);
});
test('failed and superseded switches retain original context', async () => {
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
test('config gives only safe summaries even for TOML parse errors', async () => {
  const {session}=setup({readTextFile:async()=>`[auth]\ntoken = "secret\n`,readViews:async()=>[{},{}]}); await session.open('config');
  assert.equal(session.input().rows[0].status,'broken'); assert.equal(session.input().rows[1].summary,'2 views'); assert(!JSON.stringify(session.input()).includes('secret'));
});
test('create lets Kata reserve the token file and projects refusals safely', async () => {
  let refusal = {message:'open /secret: file exists'}; let count=0;
  const {session}=setup({run:async (_e,args)=>{count++; if (args[1] === 'list') return {tokens:[]}; if (refusal) throw refusal; return {token:{id:4,token:'secret'}};}});
  await session.open('credentials'); const input={actor:'worker',issue:'p#1',expiresIn:'1h',tokenFile:'/fixture/token'};
  assert.match((await session.create(input)).error.message, /already exists/); assert.equal(count,2);
  refusal={code:'invalid_token_expiration',message:'secret'}; assert.match((await session.create(input)).error.message, /whole seconds/);
  refusal={message:'scoped token creation response was lost; outcome is ambiguous: secret'}; const result=await session.create(input);
  assert.match(result.error.message, /may have been created/); assert(!JSON.stringify(result).includes('secret'));
  refusal=null; assert.equal((await session.create(input)).ok,true); assert(!JSON.stringify(session.input()).includes('secret'));
});
test('offline diagnosis leaves catalog available and config reports each new failure', async () => {
  let badConfig=false, badViews=false;
  const {session}=setup({readTextFile:async()=> {if (badConfig) throw Error('secret'); return toml;}, readViews:async()=> {if (badViews) throw Error('secret'); return [{}];}, run:async()=> {throw {kind:'unreachable'};}});
  await session.open('daemons'); assert.deepEqual(session.input().rows.map(r=>r.name),['alpha','beta']); assert.equal(session.input().status_display,null);
  await session.open('config'); badConfig=true; await session.refresh(); assert.deepEqual(session.input().rows.map(r=>r.status),['broken','ok']);
  badConfig=false; badViews=true; await session.refresh(); assert.deepEqual(session.input().rows.map(r=>r.status),['ok','broken']);
});
test('Kata local profile diagnosis can omit profile but must identify daemon flag', async () => {
  const {session}=setup({run:async (_e,args,ctx) => (ctx.daemon === 'beta' ? {state:'ready',source:'daemon_flag',kind:'local'} : {state:'ready',profile:'alpha'})});
  await session.open('daemons');
  const result=await session.stageSwitch('beta'); assert.equal(result.ok,true);
  session.setContext(result.context); await session.refresh();
  assert.equal(session.input().status_display.selected.profile,'beta');
});
