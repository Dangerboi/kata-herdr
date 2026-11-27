import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {refValue, splitLabels, evidenceLines, excerpt, sentence, successTitle, failureTitle, pendingLabel, reason} from '../mods/kata-herdr/cards/copy.js';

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
  assert.equal(excerpt('a\n\nb', 10), 'a b');
  assert.equal(excerpt('x'.repeat(20), 5), 'xxxx…');
  assert.equal(reason('nope').value, 'done');
});

test('refusals and toasts read as sentences', () => {
  assert.equal(sentence('error: revision mismatch: expected 3\ndetail'), 'Cannot save: revision mismatch: expected 3.');
  assert.equal(sentence(''), 'Cannot save.');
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

test('edit patch remains relative to original after acknowledging conflict', () => {
  const card = openCard(cardProps('edit', {issue: {qualified_id:'p#ab12', short_id:'ab12', title:'Old', body:'Body', owner:'', priority:2}}), cx);
  assert.equal(card.invalid(), 'Nothing changed.');
  type(card, 'body', 'New body'); card.priority = null;
  card.shown.body = 'Theirs'; card.shown.owner = 'someone';
  assert.deepEqual(card.values(), {ref:'p#ab12', body:'New body', priority:'-'});
  assert.deepEqual(card.guard(), ['body','priority']);
});

test('close card keeps revision in guard, not the draft', () => {
  const card = openCard(cardProps('close', {issue: {qualified_id:'p#ab12', short_id:'ab12', revision:7, content_revision:3}}), cx);
  type(card, 'message', 'short'); type(card, 'evidence', 'commit:abc1234');
  assert.equal(card.invalid(), null);
  assert.deepEqual(card.values(), {ref:'p#ab12', reason:'done', message:'short', evidence:['commit:abc1234']});
  assert.deepEqual(card.guard(), ['revision','content_revision']);
  assert.deepEqual(card.shown, {revision:7, content_revision:3});
});

test('comment card replies to the chosen comment', () => {
  const card = openCard(cardProps('comment', {issue: {qualified_id: 'p#ab12', short_id: 'ab12'}, reply: {uid: 'c1', author: 'ana', body: 'hi'}}), cx);
  assert.equal(card.invalid(), 'Write a reply first.');
  type(card, 'body', '-reply\n雪');
  assert.deepEqual(card.values(), {ref: 'p#ab12', body: '-reply\n雪', reply: 'c1'});
});

test('Tab walks the drawn text fields in tab order and leaves other stops to the window', () => {
  const card = openCard(cardProps('close', {issue: {qualified_id: 'p#ab12', short_id: 'ab12'}}), cx);
  const moved = [];
  for (const [name, {state}] of card.texts) state.focus = () => { moved.push(name); state.handlers.focus({}, {notify() {}}); };
  const t = new Proxy({}, {get: () => '#000'}), h = {save() {}, cancel() {}};
  const press = keystroke => { let stopped = false; card.key({keystroke}, {stop_propagation: () => { stopped = true; }}); return stopped; };
  card.render(null, t, h);
  assert.equal(press('tab'), false, 'no field holds the keyboard: the window moves it');
  card.texts.get('message').state.focus();
  assert.equal(press('tab'), true); assert.equal(press('tab'), true); assert.equal(press('shift-tab'), true);
  assert.deepEqual(moved, ['message', 'evidence', 'message', 'evidence']);
  card.reason = 'duplicate'; card.render(null, t, h);
  card.texts.get('message').state.focus(); moved.length = 0;
  press('tab'); press('tab'); press('shift-tab');
  assert.deepEqual(moved, ['duplicate', 'message', 'duplicate'], 'only drawn fields: duplicate (4), message (5); evidence is hidden');
  card.texts.get('duplicate').state.handlers.blur({}, {notify() {}});
  assert.equal(press('shift-tab'), false);
});
