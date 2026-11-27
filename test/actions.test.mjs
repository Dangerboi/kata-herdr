import {test} from 'node:test';
import assert from 'node:assert/strict';
import {actionArgs, changedFields} from '../mods/kata-herdr/lib/actions.js';

test('write arguments preserve literal text and protect dash-leading positional values', () => {
  assert.deepEqual(actionArgs('create', {title:'-雪 title', body:'-first\nsecond $(bad)', labels:['a','b'], priority:0, idempotencyKey:'key'}),
    ['create','--body=-first\nsecond $(bad)','--priority=0','--label=a','--label=b','--idempotency-key=key','--','-雪 title']);
  assert.deepEqual(actionArgs('edit', {ref:'-ref', title:'-new', body:'', owner:'', priority:'-'}),
    ['edit','--title=-new','--body=','--owner=','--priority=-','--','-ref']);
  assert.deepEqual(actionArgs('comment', {ref:'p#123', body:'-hello\n雪', reply:'-comment', idempotencyKey:'same'}),
    ['comment','--body=-hello\n雪','--reply=-comment','--idempotency-key=same','--','p#123']);
  const child = actionArgs('create', {title:'child', parent:'foreign#id', forceNew:true, idempotencyKey:'k'});
  assert.ok(child.includes('--parent=foreign#id')); assert.ok(child.includes('--force-new'));
});

test('claim and close retain guards and duplicate evidence', () => {
  assert.deepEqual(actionArgs('claim', {ref:'p#123'}), ['claim','--if-unowned','--','p#123']);
  assert.deepEqual(actionArgs('close', {ref:'p#123',reason:'duplicate',duplicateOf:'p#456',message:'-reason',revision:0,idempotencyKey:'k'}),
    ['close','--duplicate-of=p#456','--message=-reason','--if-match=0','--idempotency-key=k','--','p#123']);
  assert.deepEqual(actionArgs('reopen', {ref:'p#123'}), ['reopen','--','p#123']);
  assert.throws(() => actionArgs('close', {ref:'x',reason:'done',message:'m',idempotencyKey:'k'}), /Revision/);
});

test('changed fields preserve null/empty equality and priority zero', () => {
  assert.deepEqual(changedFields({owner:null, priority:0}, {owner:'', priority:null}, ['owner','priority']), ['priority']);
  assert.ok(!actionArgs('create', {title:'child', parent:'foreign#id', forceNew:true, idempotencyKey:'k'}).some(arg => arg.startsWith('--project')));
  assert.ok(actionArgs('create', {title:'child', forceNew:true, idempotencyKey:'k'}).includes('--force-new'));
});
