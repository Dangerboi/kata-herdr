import {test} from 'node:test';
import assert from 'node:assert/strict';
import {actionArgs, editConflict, closeConflict} from '../mods/kata-herdr/lib/actions.js';

test('write arguments preserve literal text and protect dash-leading positional values', () => {
  assert.deepEqual(actionArgs('create', {title:'-雪 title', body:'-first\nsecond $(bad)', labels:['a','b'], priority:0, idempotencyKey:'key'}),
    ['create','--body=-first\nsecond $(bad)','--priority=0','--label=a','--label=b','--idempotency-key=key','--','-雪 title']);
  assert.deepEqual(actionArgs('edit', {ref:'-ref', title:'-new', body:'', owner:'', priority:'-'}),
    ['edit','--title=-new','--body=','--owner=','--priority=-','--','-ref']);
  assert.deepEqual(actionArgs('comment', {ref:'p#123', body:'-hello\n雪', reply:'-comment', idempotencyKey:'same'}),
    ['comment','--body=-hello\n雪','--reply=-comment','--idempotency-key=same','--','p#123']);
});

test('claim and close retain guards and duplicate evidence', () => {
  assert.deepEqual(actionArgs('claim', {ref:'p#123'}), ['claim','--if-unowned','--','p#123']);
  assert.deepEqual(actionArgs('close', {ref:'p#123',reason:'duplicate',duplicateOf:'p#456',message:'-reason',revision:0,idempotencyKey:'k'}),
    ['close','--duplicate-of=p#456','--message=-reason','--if-match=0','--idempotency-key=k','--','p#123']);
  assert.deepEqual(actionArgs('reopen', {ref:'p#123'}), ['reopen','--','p#123']);
  assert.throws(() => actionArgs('close', {ref:'x',reason:'duplicate',message:'m',revision:1,idempotencyKey:'k'}), /Duplicate issue/);
  assert.throws(() => actionArgs('close', {ref:'x',reason:'done',message:'m',idempotencyKey:'k'}), /Revision/);
});

test('edit compares only overwritten fields; close checks revisions and unversioned fields', () => {
  const old = {revision:1, content_revision:1, body:'old', priority:1, owner:''};
  const newer = {...old, revision:2, owner:'other', priority:2};
  assert.equal(editConflict(old, newer, {body:'draft'}), false);
  assert.equal(editConflict(old, newer, {priority:0}), true);
  assert.equal(closeConflict(old, {...newer, revision:1}), true);
  assert.equal(closeConflict(old, {...old, content_revision:2}), true);
  assert.throws(() => closeConflict(old, {}), /Revision/);
});
