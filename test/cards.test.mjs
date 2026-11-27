import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {refValue, splitLabels, evidenceLines, excerpt, sentence, successTitle, failureTitle, reason} from '../mods/kata-herdr/cards/copy.js';

const stub = new URL('./stubs/gpui.mjs', import.meta.url).href;
registerHooks({resolve: (specifier, context, next) =>
  specifier === 'gpui-kit' || specifier === 'gpui-base' ? {url: stub, shortCircuit: true} : next(specifier, context)});
const {openCard, cardProps} = await import('../mods/kata-herdr/cards/index.js');
const {ViewCard} = await import('../mods/kata-herdr/cards/collection.js');
const cx = {focus_handle: () => ({focus() {}, release() {}}), timer: {after() {}}};
const type = (card, name, text) => card.texts.get(name).state.set_value(text);

test('copy helpers parse refs, labels, evidence and count characters as people do', () => {
  assert.equal(refValue(' #ab12 '), 'ab12');
  assert.equal(refValue('kata#ab12'), 'kata#ab12');
  assert.deepEqual(splitLabels('bug, ui ,, bug,-x'), ['bug', 'ui', '-x']);
  assert.deepEqual(evidenceLines('commit:abc\n\n  test:go test ./...  \n'), ['commit:abc', 'test:go test ./...']);
  assert.equal(excerpt('a\n\nb', 10), 'a b');
  assert.equal(excerpt('x'.repeat(20), 5), 'xxxx…');
  assert.equal(excerpt('😀'.repeat(20), 5), '😀😀😀😀…', 'an astral character is one character, never half a pair');
  assert.equal(reason('nope').value, 'done');
});

test('refusals and toasts read as sentences', () => {
  assert.equal(sentence('error: revision mismatch: expected 3\ndetail'), 'Cannot save: revision mismatch: expected 3.');
  assert.equal(sentence(''), 'Cannot save.');
  assert.equal(successTitle('create', {short_id: 'ab12'}), 'Created #ab12');
  assert.equal(successTitle('comment', null), 'Commented on the Issue');
  assert.equal(failureTitle('claim', {short_id: 'ab12'}), 'Cannot claim #ab12');
});

test('create card keeps literal text and prefills the parent', () => {
  const card = openCard(cardProps('create', {parent: {qualified_id: 'p#ab12', short_id: 'ab12', title: 'Parent'}}), cx);
  assert.equal(card.invalid(), null, 'Kata refuses an empty title itself');
  type(card, 'title', ' -雪 title '); type(card, 'body', '-first\nsecond'); type(card, 'labels', 'a, b');
  card.priority = 0;
  assert.equal(card.invalid(), null);
  assert.deepEqual(card.values(), {title: '-雪 title', body: '-first\nsecond', labels: ['a', 'b'], priority: 0, parent: 'p#ab12'});
});

test('edit patch remains relative to original after acknowledging conflict', () => {
  const card = openCard(cardProps('edit', {issue: {qualified_id:'p#ab12', short_id:'ab12', title:'Old', body:'Body', owner:'', priority:2}}), cx);
  assert.equal(card.invalid(), 'Nothing changed.');
  type(card, 'body', 'New body'); card.priority = null;
  card.shown.body = 'Theirs';
  assert.deepEqual(card.values(), {ref:'p#ab12', body:'New body', priority:'-'});
  assert.deepEqual(card.guard(), ['body','priority']);
});

test('edit card leaves an empty title to Kata, and still says when nothing changed', () => {
  const card = openCard(cardProps('edit', {issue: {qualified_id:'p#ab12', short_id:'ab12', title:'Old', body:'', owner:'', priority:null}}), cx);
  assert.equal(card.invalid(), 'Nothing changed.');
  type(card, 'title', '   ');
  assert.equal(card.invalid(), null);
  assert.deepEqual(card.values(), {ref:'p#ab12', title:''});
});

test('a kept-open edit rebases on what was saved and sends only the later draft', () => {
  const card = openCard(cardProps('edit', {issue: {qualified_id:'p#ab12', short_id:'ab12', title:'Old', body:'Body', owner:'ana', priority:2}}), cx);
  type(card, 'title', ' New '); card.priority = null;
  const sent = card.values();
  assert.deepEqual(sent, {ref:'p#ab12', title:'New', priority:'-'});
  type(card, 'body', 'Typed while saving');                    // the draft moves on during the save
  card.accept(sent, {title:'New', body:'Body', owner:'ana', priority:null, revision:1, content_revision:4});
  assert.deepEqual(card.values(), {ref:'p#ab12', body:'Typed while saving'}, 'the saved title and priority are no longer changes');
  assert.deepEqual(card.guard(), ['body']);
  assert.equal(card.shown.title, 'New', 'its own save is not someone else\'s change');
  assert.equal(card.shown.priority, null);
  type(card, 'body', 'Body'); type(card, 'title', 'Old');       // back to the opening text: a real change now
  assert.equal(card.invalid(), null);
  assert.deepEqual(card.values(), {ref:'p#ab12', title:'Old'});
  type(card, 'title', 'New');
  assert.equal(card.invalid(), 'Nothing changed.');
});

test('accept without a saved Issue uses what was sent, clearing owner and priority', () => {
  const card = openCard(cardProps('edit', {issue: {qualified_id:'p#ab12', short_id:'ab12', title:'T', body:'', owner:'ana', priority:1}}), cx);
  type(card, 'owner', ''); card.priority = null;
  const sent = card.values();
  type(card, 'title', 'Later');
  card.accept(sent, null);
  assert.deepEqual(card.values(), {ref:'p#ab12', title:'Later'});
  assert.deepEqual(card.shown, {title:'T', body:'', owner:'', priority:null});
});

test('close card leaves missing evidence to Kata but still needs the duplicate', () => {
  const card = openCard(cardProps('close', {issue: {qualified_id:'p#ab12', short_id:'ab12'}}), cx);
  assert.equal(card.invalid(), null);
  assert.deepEqual(card.values().evidence, []);
  card.reason = 'duplicate';
  assert.equal(card.invalid(), 'Name the Issue this duplicates.');
  card.accept({ref:'p#ab12'}, null);
  assert.deepEqual(card.values(), {ref:'p#ab12', reason:'duplicate', message:'', duplicateOf:''});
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
  assert.equal(card.invalid(), null, 'Kata refuses an empty comment itself');
  type(card, 'body', '-reply\n雪');
  assert.deepEqual(card.values(), {ref: 'p#ab12', body: '-reply\n雪', reply: 'c1'});
});

test('Tab walks every drawn stop in tab order, both ways, and skips what is hidden or disabled', () => {
  // One window: a field or a handle takes the keyboard from whatever held it.
  let holder = null;
  const take = (name, blur) => { holder?.blur?.(); holder = {name, blur}; };
  const cx = {focus_handle: () => { const h = {focus: () => take(h.name), is_focused: () => holder?.name === h.name, release() {}}; return h; }, timer: {after() {}}};
  const card = openCard(cardProps('close', {issue: {qualified_id: 'p#ab12', short_id: 'ab12'}}), cx);
  card.buttons.cancel.name = 'cancel'; card.buttons.save.name = 'save';
  card.choices.get('reason').handles.forEach((h, i) => { h.name = `reason${i}`; });
  for (const [name, {state}] of card.texts) state.focus = () => {
    take(name, () => state.handlers.blur({}, {notify() {}})); state.handlers.focus({}, {notify() {}});
  };
  const t = new Proxy({}, {get: () => '#000'}), h = {save() {}, cancel() {}};
  const press = keystroke => { let stopped = false; card.key({keystroke}, {stop_propagation: () => { stopped = true; }}); return stopped; };
  const walk = (keys) => keys.map(k => (assert.equal(press(k), true), holder.name));
  card.render(null, t, h);
  assert.deepEqual(walk(['tab']), ['reason0'], 'nothing holds the keyboard: Tab starts at the first stop');
  card.texts.get('message').state.focus();
  assert.deepEqual(walk(['tab', 'tab', 'tab', 'tab', 'tab', 'tab']), ['evidence', 'cancel', 'save', 'reason0', 'reason1', 'reason2']);
  assert.deepEqual(walk(['shift-tab', 'shift-tab', 'shift-tab', 'shift-tab']), ['reason1', 'reason0', 'save', 'cancel']);
  card.reason = 'duplicate'; card.render(null, t, h);
  card.choices.get('reason').handles[2].focus();
  assert.deepEqual(walk(['tab', 'tab', 'tab', 'shift-tab']), ['duplicate', 'message', 'cancel', 'message'], 'evidence is hidden');
  card.render({busy: true}, t, h);
  assert.deepEqual(walk(['tab', 'tab']), ['reason0', 'reason1'], 'Cancel and Save are disabled while saving');
  holder = null; card.render(null, t, h);
  assert.deepEqual(walk(['shift-tab']), ['save'], 'nothing holds the keyboard: Shift+Tab starts at the last stop');
});

test('a completed card keeps its text editable but can no longer save', () => {
  let holder = null;
  const cx = {focus_handle: () => { const h = {focus: () => { holder = h; }, is_focused: () => holder === h, release() {}}; return h; }, timer: {after() {}}};
  const card = openCard(cardProps('close', {issue: {qualified_id: 'p#ab12', short_id: 'ab12'}}), cx);
  const t = new Proxy({}, {get: () => '#000'}), saves = [], cancels = [];
  const h = {save: () => saves.push(1), cancel: () => cancels.push(1)};
  const press = keystroke => card.key({keystroke}, {stop_propagation() {}});
  card.render({completed: true, notice: 'Closed #ab12.'}, t, h);
  type(card, 'message', 'Typed after the close');
  press('ctrl-s'); press('cmd-s');
  card.texts.get('evidence').state.handlers.submit?.({}, {});
  card.texts.get('duplicate').state.handlers.submit({}, {});
  assert.deepEqual(saves, [], 'neither Ctrl/Cmd+S nor Enter saves');
  assert.equal(card.value('message'), 'Typed after the close');
  assert.equal(card.stops.length, 3 + 2 + 1, 'three reasons, message and evidence, then Done; Save is no stop');
  assert.equal(card.stops.at(-1).handle, card.buttons.cancel);
  press('escape');
  assert.deepEqual(cancels, [1], 'Esc and Done close it');
  card.render(null, t, h); press('ctrl-s');
  assert.deepEqual(saves, [1], 'an ordinary card still saves');
});

test('saved-view card includes base, project and status choices in tab order', () => {
  const focus = {focus(){}, is_focused(){return false;}, release(){}};
  const cx = {focus_handle: () => ({...focus}), timer:{after(){}}};
  const card = new ViewCard({card:'view', base:{view:'project',projectUid:'p'}, folderProject:{uid:'p'}, projects:[{uid:'p',name:'P'},{uid:'q',name:'Q'}]}, cx);
  card.render(null, new Proxy({}, {get: () => '#000'}), {save(){},cancel(){}});
  const stops = card.stops;
  assert.equal(stops.length, 1 + 7 + 2 + 3 + 3 + 2);
  assert.deepEqual(stops.map(s => s.tab), [...stops.map(s => s.tab)].sort((a,b) => a-b));
  card.pickBase('today'); card.render(null, new Proxy({}, {get: () => '#000'}), {save(){},cancel(){}});
  assert.equal(card.stops.length, 1 + 7 + 2 + 3 + 2);
  card.release();
});
