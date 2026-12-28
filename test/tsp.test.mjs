import {test} from 'node:test';
import assert from 'node:assert/strict';
import {TspHost, encodeKey, utf8, fromUtf8} from '../mods/kata-herdr/tsp.js';
import {dropEvent, scrollTarget} from '../mods/kata-herdr/logic.js';

const msg = (verb, body, params = '') => `\x1b_tsp;${verb};${params}${JSON.stringify(body)}\x1b\\`;
const bytes = text => utf8(text);
const sent = host => host.out.map(s => JSON.parse(s.slice(s.indexOf('{'), -2)));
function host() {
  const out = [];
  const h = new TspHost({send: s => out.push(s), hello: {term: 'herdr', kinds: ['col', 'text'], cols: 80}});
  h.out = out;
  return h;
}
const node = (id, k, p = {}, c = []) => ({id, k, p, c});

test('the hello query gets a reply that carries the renderer hello', () => {
  const h = host();
  assert.equal(h.feed(bytes(msg('q', {q: 'hello', v: [1]}))), false);
  const [reply] = sent(h);
  assert.equal(reply.r, 'hello');
  assert.equal(reply.term, 'herdr');
  assert.deepEqual(reply.kinds, ['col', 'text']);
});

test('a frame builds the regions, edits nodes in place and is acked', () => {
  const h = host();
  h.feed(bytes(msg('o', {id: 'sf', title: 'Kata'})));
  const root = node('main', 'col', {}, [node('a', 'text', {text: 'one'}), node('b', 'text', {text: 'two'})]);
  assert.equal(h.feed(bytes(msg('f', {sf: 'sf', s: 1, ops: [['add', null, 'sf', null, root]]}))), true);
  assert.deepEqual(h.region('main').c.map(n => n.id), ['a', 'b']);
  h.feed(bytes(msg('f', {sf: 'sf', s: 2, ops: [
    ['set', 'a', {tone: 'muted', text: null}],
    ['text', 'b', 'append', '!'],
    ['move', 'b', 'main', 'a'],
    ['splice', 'b', 0, 3, 'TWO'],
  ]})));
  assert.deepEqual(h.region('main').c.map(n => n.id), ['b', 'a']);
  assert.deepEqual(h.findNode('a').p, {tone: 'muted'});
  assert.equal(h.findNode('b').p.text, 'TWO!');
  assert.deepEqual(sent(h).filter(e => e.ev === 'ack').map(e => e.s), [1, 2]);
  h.feed(bytes(msg('f', {sf: 'sf', s: 3, ops: [['del', 'a']]})));
  assert.equal(h.findNode('a'), null);
  assert.deepEqual(h.errors, []);
});

test('a message split across reads, a chunked body and other output in between are read whole', () => {
  const h = host();
  h.feed(bytes(msg('o', {id: 'sf'})));
  const whole = bytes('plain output' + msg('f', {sf: 'sf', s: 1, ops: [['add', null, 'sf', null, node('main', 'text', {text: 'héllo ✓'})]]}));
  h.feed(whole.subarray(0, 20));
  assert.equal(h.region('main'), null);
  h.feed(whole.subarray(20));
  assert.equal(h.region('main').p.text, 'héllo ✓');
  const body = JSON.stringify({sf: 'sf', s: 2, ops: [['set', 'main', {text: 'chunked'}]]});
  h.feed(bytes(`\x1b_tsp;f;c=7;m=1;${body.slice(0, 10)}\x1b\\`));
  assert.equal(h.region('main').p.text, 'héllo ✓');
  h.feed(bytes(`\x1b_tsp;f;c=7;${body.slice(10)}\x1b\\`));
  assert.equal(h.region('main').p.text, 'chunked');
});

test('an op the tree cannot apply is recorded and the rest of the frame still applies', () => {
  const h = host();
  h.feed(bytes(msg('o', {id: 'sf'})));
  h.feed(bytes(msg('f', {sf: 'sf', s: 1, ops: [['set', 'gone', {x: 1}], ['add', null, 'sf', null, node('main', 'text')]]})));
  assert.equal(h.errors.length, 1);
  assert.ok(h.region('main'));
});

test('scroll and reveal ops wait for the view, which takes each once', () => {
  const h = host();
  h.feed(bytes(msg('o', {id: 'sf'})));
  h.feed(bytes(msg('f', {sf: 'sf', s: 1, ops: [['scroll', 'a', 'line-down'], ['reveal', 'b', 'nearest']]})));
  assert.deepEqual(h.takeScrolls(), [{id: 'a', by: 'line-down'}, {id: 'b', by: 'reveal'}]);
  assert.deepEqual(h.takeScrolls(), []);
});

test('a scroll goes a step or a page within the content and stops at its ends', () => {
  // 1000 px of content, 300 of them on screen.
  const to = (by, at) => scrollTarget(by, at, 1000, 300);
  assert.equal(to('line-down', 100), 140);
  assert.equal(to('line-up', 100), 60);
  assert.equal(to('page-down', 100), 360, 'a page keeps one step of what was on screen');
  assert.equal(to('page-up', 400), 140);
  assert.equal(to('start', 400), 0);
  assert.equal(to('end', 0), 700);
  assert.equal(to('line-up', 10), 0);
  assert.equal(to('line-down', 690), 700);
  assert.equal(scrollTarget('page-down', 0, 200, 300), 0, 'content that fits does not scroll');
});

test('a surface close removes it, so the Pane reads as quit', () => {
  const h = host();
  h.feed(bytes(msg('o', {id: 'sf'})));
  h.feed(bytes(msg('x', {id: 'sf'})));
  assert.equal(h.surfaces.size, 0);
  assert.equal(h.everOpened, true);
});

test('keys encode as Tern sends them', () => {
  assert.equal(encodeKey('a'), 'a');
  assert.equal(encodeKey('A', {shift: true}), 'A');
  assert.equal(encodeKey('enter'), '\r');
  assert.equal(encodeKey('escape'), '\x1b[27;1u');
  assert.equal(encodeKey('up'), '\x1b[A');
  assert.equal(encodeKey('up', {shift: true}), '\x1b[1;2A');
  assert.equal(encodeKey('d', {control: true}), '\x1b[100;5u');
  assert.equal(encodeKey('pagedown'), '\x1b[6~');
  assert.equal(encodeKey('unknown-key'), null);
});

test('UTF-8 round-trips outside the BMP', () => {
  const text = 'a é ✓ 🐑';
  assert.equal(fromUtf8(utf8(text)), text);
});

test('a drag release reorders within its list or lands on the nearest drop target', () => {
  const list = {id: 'L', p: {drag: 'reorder'}, c: []};
  const lane = {id: 'lane', p: {drop: 'to-lane'}, c: []};
  const cards = ['a', 'b', 'c'].map(id => ({id, p: {}, c: [], parent: list}));
  list.c = cards;
  const inner = {id: 'x', p: {}, c: [], parent: lane};
  const nodes = new Map([['L', list], ['lane', lane], ['x', inner], ...cards.map(c => [c.id, c])]);
  const find = id => nodes.get(id) ?? null;
  assert.deepEqual(dropEvent(find, {id: 'a', list: 'L'}, {id: 'c', after: true}), {ev: 'action', id: 'L', act: 'reorder', item: 'a', value: 2});
  assert.equal(dropEvent(find, {id: 'a', list: 'L'}, {id: 'b', after: false}), null);
  assert.deepEqual(dropEvent(find, {id: 'a', list: 'L'}, {id: 'x', after: false}), {ev: 'action', id: 'lane', act: 'to-lane', item: 'a', value: 'before'});
  assert.equal(dropEvent(find, {id: 'a', list: 'L'}, {id: 'a'}), null);
});
