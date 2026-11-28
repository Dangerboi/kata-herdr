import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tokenListArgs, createTokenArgs, revokeTokenArgs, federationStatusArgs, daemonStatusArgs, tokenDisplay, tokenListDisplay, federationDisplay, daemonCatalogDisplay, daemonStatusDisplay, createToken} from '../mods/kata-herdr/lib/operator.js';

test('builds supported CLI argv without shell interpretation', () => {
  assert.deepEqual(tokenListArgs(), ['tokens', 'list']);
  assert.deepEqual(federationStatusArgs(), ['federation', 'status']);
  assert.deepEqual(daemonStatusArgs(), ['daemon', 'diagnose']);
  assert.deepEqual(createTokenArgs({actor:' worker ', name:'a $(x)', issue:'p#12', expiresIn:'1h', tokenFile:'/tmp/a b'}), ['tokens','create','--actor=worker','--name=a $(x)','--issue=p#12','--expires-in=1h','--token-file=/tmp/a b']);
  for (const field of ['actor', 'issue', 'expiresIn', 'tokenFile']) {
    const input = {actor:'a', issue:'p#1', expiresIn:'1h', tokenFile:'/tmp/t', [field]:' '};
    assert.throws(() => createTokenArgs(input));
  }
  assert.deepEqual(revokeTokenArgs(42), ['tokens','revoke','42']);
  for (const id of ['--help', '0', '-1', '1.2', '1e3']) assert.throws(() => revokeTokenArgs(id));
});

test('token projection never retains plaintext or unrecognized scope fields', () => {
  const token = {id:1, actor:'fixture', name:null, scope:{kind:'issue_subtree', project_uid:'p', root_issue_uid:'i', token:'secret'}, plaintext:'secret', token:'secret', created_at:'date', revoked_at:null};
  const expected = {id:1, actor:'fixture', name:null, created_at:'date', revoked_at:null, scope:{kind:'issue_subtree', project_uid:'p', root_issue_uid:'i'}};
  assert.deepEqual(tokenDisplay(token), expected);
  assert.deepEqual(tokenListDisplay({tokens:[token], plaintext:'secret'}), [expected]);
});

test('catalog only uses actual profile fields and does not claim effective selection', () => {
  const result = daemonCatalogDisplay({active_daemon:'remote', daemon:[{name:'remote', url:'https://' + 'user:secret@' + 'example.test:123/path?token=secret', token:'secret', home:'/secret'}, {name:'local', local:true, home:'/private', instance_uid:'id', token_file:'/secret'}]});
  assert.deepEqual(result, [{name:'remote', endpoint:'example.test:123', local:false, hasToken:true, active:true}, {name:'local', endpoint:'local', local:true, hasToken:true, active:false}]);
  assert.deepEqual(daemonCatalogDisplay({daemon:[{name:'bad', url:'not a url'}]}), [{name:'bad', endpoint:'', local:false, hasToken:false, active:false}]);
});

test('status projections retain only selected safe fields', () => {
  assert.deepEqual(federationDisplay({statuses:[{project_name:'p', role:'spoke', pending_push_count:2, last_error_at:'2026-01-02T00:00:00Z', last_successful_sync_at:'2026-01-01T00:00:00Z', last_error:'secret', hub_url:'https://secret@example.test', token:'secret'}]}), [{project_name:'p', role:'spoke', pending_push_count:2, last_error_at:'2026-01-02T00:00:00Z', last_successful_sync_at:'2026-01-01T00:00:00Z'}]);
  assert.deepEqual(daemonStatusDisplay({selected:{state:'ready', profile:'p', endpoint:'https://secret@example.test', message:'secret'}, daemons:[{token:'secret'}]}), {selected:{state:'ready', profile:'p'}});
});

test('adapter receives context and only sanitized create result escapes', async () => {
  const ctx = {folder:'/fixture', daemon:'named'};
  let observed;
  const run = async (args, context) => { observed = {args, context}; return {token:{id:7, actor:'a', plaintext:'secret'}, plaintext:'secret'}; };
  assert.deepEqual(await createToken(run, ctx, {actor:'a', issue:'p#1', expiresIn:'1h', tokenFile:'/tmp/t'}), {id:7, actor:'a'});
  assert.equal(observed.context, ctx);
  assert.deepEqual(observed.args, createTokenArgs({actor:'a', issue:'p#1', expiresIn:'1h', tokenFile:'/tmp/t'}));
});

 test('create refusals are mapped to safe messages', async () => {
  const {safeError} = await import('../mods/kata-herdr/lib/operator.js');
  for (const [error, expected] of [[{exitCode:1,message:'open /private: file exists'},/already exists/], [{exitCode:1,code:'invalid_token_expiration',message:'private'},/whole seconds/], [{message:'outcome is ambiguous: private'},/may have been created/]]) {
    const result=safeError(error,'create'); assert.match(result.message,expected); assert(!JSON.stringify(result).includes('private'));
  }
});
