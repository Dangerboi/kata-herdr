// Run only inside scripts/fixture.sh: exercises the production argv boundary.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {realpathSync} from 'node:fs';
import {join, dirname, basename} from 'node:path';
import {actionArgs, changedFields} from '../../mods/kata-herdr/lib/actions.js';
import {run, showArgs} from '../../mods/kata-herdr/lib/kata.js';
// Refuse before spawning Kata unless the disposable fixture owns every path.
try {
  const root = realpathSync(process.env.FIXTURE_ROOT || '');
  assert.equal(dirname(root), realpathSync('/tmp'));
  assert.match(basename(root), /^kata-herdr\.[A-Za-z0-9]+$/);
  for (const [key, dir] of Object.entries({HOME:'home', KATA_HOME:'kata', HERDR_APP_HOME:'app', XDG_CONFIG_HOME:'config', XDG_STATE_HOME:'state', XDG_DATA_HOME:'data', XDG_CACHE_HOME:'cache'})) {
    assert.equal(realpathSync(process.env[key] || ''), join(root, dir));
  }
  assert.equal(realpathSync(process.cwd()), join(root, 'repo'));
  assert.equal(realpathSync(process.env.FIXTURE_REPO || ''), join(root, 'repo'));
  assert.equal(process.env.KATA_AUTHOR, 'fixture@example.invalid');
  assert.ok(process.env.FIXTURE_ISSUE);
  assert.ok(!process.env.KATA_SERVER && !process.env.KATA_DSN);
} catch {
  throw new Error('Fixture writes require the isolated scripts/fixture.sh environment');
}
const ctx = {folder: process.cwd()};
const exec = async (cmd, args) => {
  const r = spawnSync(cmd, args, {encoding:'utf8'});
  return {code:r.status, stdout:r.stdout, stderr:r.stderr};
};
const invoke = (action, data) => run(exec, actionArgs(action, data), ctx);
const show = ref => run(exec, showArgs(ref), ctx);
const refusal = pattern => error => { assert.match(error.message, pattern); return true; };
const parent = `example-project#${process.env.FIXTURE_ISSUE}`;
await run(exec, ['projects','create','foreign-project'], ctx);
const foreign = await run(exec, ['create','--project=foreign-project','--','Foreign fixture parent'], ctx);
const foreignRef = `foreign-project#${foreign.issue.short_id}`;
assert.equal((await show(foreignRef)).issue.qualified_id, undefined);
const foreignChild = await invoke('create', {parent:foreignRef, title:'Foreign fixture child', idempotencyKey:'foreign-child'});
const foreignChildRef = `foreign-project#${foreignChild.issue.short_id}`;
await invoke('comment', {ref:foreignRef, body:'Foreign comment', idempotencyKey:'foreign-comment'});
assert.equal((await show(foreignRef)).comments.at(-1).body, 'Foreign comment');
assert.equal((await show(foreignChildRef)).parent.qualified_id, foreignRef);
await assert.rejects(invoke('create', {title:'Fixture parent', idempotencyKey:'duplicate-title'}), error => {
  assert.ok(error.candidates.includes(parent)); return true;
});
const forced = await invoke('create', {title:'Fixture parent', forceNew:true, idempotencyKey:'force-new'});
assert.notEqual(forced.issue.short_id, process.env.FIXTURE_ISSUE);
const created = await invoke('create', {title:'-Synthetic write child 雪', body:'-first\nsecond', parent, idempotencyKey:'fixture-create'});
const ref = `example-project#${created.issue.short_id}`;
assert.ok(ref);
assert.equal((await show(ref)).issue.body, '-first\nsecond');
const same = await invoke('create', {title:'-Synthetic write child 雪', body:'-first\nsecond', parent, idempotencyKey:'fixture-create'});
assert.equal(same.issue.uid, created.issue.uid);
const initial = (await show(ref)).issue;
await invoke('claim', {ref});
const before = (await show(ref)).issue;
await invoke('edit', {ref, body:'-edited\n雪'});
const edited = (await show(ref)).issue;
assert.equal(edited.body, '-edited\n雪');
assert.deepEqual(changedFields(before, edited, ['body']), ['body']);
const first = await invoke('comment', {ref, body:'Synthetic parent comment', idempotencyKey:'fixture-comment'});
const comment = first.comment.uid;
assert.ok(comment);
await invoke('comment', {ref, body:'Synthetic reply comment', reply:comment, idempotencyKey:'fixture-reply'});
const current = (await show(ref)).issue;
const close = {ref, reason:'done', message:'Fixture write verified by isolated tests', evidence:['test:fixture write round trip'], idempotencyKey:'fixture-close'};
await assert.rejects(invoke('close', {...close, revision:current.revision, message:'x'.repeat(39)}), refusal(/message too short.*40/i));
await assert.rejects(invoke('close', {...close, revision:current.revision, evidence:[]}), refusal(/evidence required/i));
await assert.rejects(invoke('close', {...close, revision:initial.revision}), error => {
  assert.match(error.message, /revision|if.match|conflict/i);
  console.log(`stale close refusal: ${error.message}`);
  return true;
});
const closed = await invoke('close', {...close, revision:current.revision});
const replay = await invoke('close', {...close, revision:current.revision});
assert.equal(replay.issue.uid, closed.issue.uid);
assert.equal((await show(ref)).issue.status, 'closed');
await invoke('reopen', {ref});
const result = await show(ref);
assert.equal(result.issue.status, 'open');
assert.equal(result.comments.length, 2);
const duplicate = {ref, reason:'duplicate', duplicateOf:parent, revision:result.issue.revision, idempotencyKey:'fixture-duplicate'};
await assert.rejects(invoke('close', {...duplicate, message:'x'.repeat(19)}), refusal(/message too short.*20/i));
await invoke('close', {...duplicate, message:'Duplicate of parent X'});
const wontfixIssue = await invoke('create', {title:'Synthetic wontfix boundary', idempotencyKey:'fixture-wontfix-create'});
const wontfixRef = `example-project#${wontfixIssue.issue.short_id}`;
const wontfix = {ref:wontfixRef, reason:'wontfix', revision:wontfixIssue.issue.revision, idempotencyKey:'fixture-wontfix'};
await assert.rejects(invoke('close', {...wontfix, message:'x'.repeat(59)}), refusal(/message too short.*60/i));
await assert.rejects(invoke('close', {...wontfix, message:'x'.repeat(60), evidence:['test:fixture']}), refusal(/evidence not allowed/i));
await invoke('close', {...wontfix, message:'This fixture issue will not be implemented for valid reasons'});
console.log('close validation: 39/59/19 refused; 40 done with typed evidence, 60 wontfix, and 20 duplicate with duplicate-of passed');
console.log('fixture writes: create, idempotent retry, claim, edit, comment, reply, stale close refusal, close and reopen passed');
