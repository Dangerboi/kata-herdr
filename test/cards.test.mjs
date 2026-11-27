import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {refValue, splitLabels, evidenceLines, length, excerpt, refusalLine, successTitle, failureTitle, pendingLabel, reason} from '../mods/kata-herdr/cards/copy.js';

const stub = new URL('./stubs/gpui.mjs', import.meta.url).href;
registerHooks({resolve: (specifier, context, next) =>
  specifier === 'gpui-kit' || specifier === 'gpui-base' ? {url: stub, shortCircuit: true} : next(specifier, context)});
const {openCard, cardProps} = await import('../mods/kata-herdr/cards/index.js');
const cx = {focus_handle: () => ({focus() {}, release() {}}), timer: {after() {}}};
const type = (card, name, text) => card.texts.get(name).state.set_value(text);

test('copy helpers parse refs, labels, evidence and count characters as people do', () => {
  assert.equal(refValue(' #ab12 '), 'ab12');
  assert.equal(refValue('kata#ab12'), 'kata#ab12');
  assert.deepEqual(splitLabels('bug, ui ,, bug,-x'), ['bug', 'ui', '-x']);
  assert.deepEqual(evidenceLines('commit:abc\n\n  test:go test ./...  \n'), ['commit:abc', 'test:go test ./...']);
  assert.equal(length(' 雪🙂 '), 2);
  assert.equal(excerpt('a\n\nb', 10), 'a b');
  assert.equal(excerpt('x'.repeat(20), 5), 'xxxx…');
  assert.equal(reason('nope').value, 'done');
});

test('refusals and toasts read as sentences', () => {
  assert.equal(refusalLine('error: revision mismatch: expected 3\ndetail'), 'Cannot save: revision mismatch: expected 3.');
  assert.equal(refusalLine(''), 'Cannot save.');
  assert.equal(successTitle('create', {short_id: 'ab12'}), 'Created #ab12');
  assert.equal(successTitle('comment', null), 'Commented on the Issue');
  assert.equal(failureTitle('claim', {short_id: 'ab12'}), 'Cannot claim #ab12');
  assert.equal(pendingLabel('reopen', {short_id: 'ab12'}), 'Reopening #ab12…');
});

test('create card keeps literal text and prefills the parent', () => {
  const card = openCard(cardProps('create', {parent: {qualified_id: 'p#ab12', short_id: 'ab12', title: 'Parent'}}), cx);
  assert.equal(card.invalid(), 'Give the Issue a title.');
  type(card, 'title', ' -雪 title '); type(card, 'body', '-first\nsecond'); type(card, 'labels', 'a, b');
  card.priority = 0;
  assert.equal(card.invalid(), null);
  assert.deepEqual(card.values(), {title: '-雪 title', body: '-first\nsecond', labels: ['a', 'b'], priority: 0, parent: 'p#ab12'});
});

test('edit card sends only changed fields and never reseeds over typed text', () => {
  const card = openCard(cardProps('edit', {issue: {qualified_id: 'p#ab12', short_id: 'ab12', title: 'Old'}}), cx);
  assert.equal(card.invalid(), 'Still reading the Issue.');
  card.seed({title: 'Old', body: 'Body', owner: '', priority: 2, revision: 4});
  assert.equal(card.invalid(), 'Nothing changed.');
  type(card, 'body', 'New body'); card.priority = null;
  card.seed({title: 'Theirs', body: 'Theirs', owner: 'x', priority: 1, revision: 5});
  assert.equal(card.revision, 4);
  assert.deepEqual(card.values(), {ref: 'p#ab12', body: 'New body', priority: '-'});
});

test('close card delegates message length to Kata and carries the current revision', () => {
  const card = openCard(cardProps('close', {issue: {qualified_id: 'p#ab12', short_id: 'ab12', revision: 7}}), cx);
  type(card, 'message', 'x'.repeat(39));
  assert.equal(card.invalid(), 'Add at least one line of evidence.');
  type(card, 'evidence', 'commit:abc1234');
  assert.equal(card.invalid(), null);
  type(card, 'message', 'x'.repeat(40));
  assert.deepEqual(card.values(), {ref: 'p#ab12', reason: 'done', message: 'x'.repeat(40), revision: 7, evidence: ['commit:abc1234']});
  card.reason = 'duplicate';
  assert.equal(card.invalid(), 'Name the Issue this duplicates.');
  type(card, 'duplicate', '#cd34');
  assert.deepEqual(card.values(), {ref: 'p#ab12', reason: 'duplicate', message: 'x'.repeat(40), revision: 7, duplicateOf: 'cd34'});
  card.reason = 'wontfix';
  assert.equal(card.invalid(), null);
  card.seed({revision:8}); assert.equal(card.values().revision, 8);
});

test('comment card replies to the chosen comment', () => {
  const card = openCard(cardProps('comment', {issue: {qualified_id: 'p#ab12', short_id: 'ab12'}, reply: {uid: 'c1', author: 'ana', body: 'hi'}}), cx);
  assert.equal(card.invalid(), 'Write a reply first.');
  type(card, 'body', '-reply\n雪');
  assert.deepEqual(card.values(), {ref: 'p#ab12', body: '-reply\n雪', reply: 'c1'});
});
