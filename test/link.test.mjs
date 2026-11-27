import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { parseLink, routeLink } from '../mods/kata-herdr/lib/link-routing.js';

const url = url => ({kind: 'url', url});
const click = (value = 'https://kata.invalid/project/abc4') => ({link: url(value), source: {pane: 'remote/p1', tab: 'remote/t1', space: 'remote/s1', terminal: 'remote/term', cwd: '/remote/work', machine: 'remote'}});

test('parses only complete links with valid qualified short IDs', () => {
  for (const [input, expected] of [
    ['https://kata.invalid/project/abc4', 'project#abc4'],
    ['kata://project/0123456789abcdefghjkmnpqrs', 'project#0123456789abcdefghjkmnpqrs'],
    ['https://kata.invalid/Caf%C3%A9%20team/1234', 'Café team#1234'],
    ['https://kata.invalid/a%23b/abc4', 'a#b#abc4'],
    ['https://kata.invalid/a%2Fb/abc4', 'a/b#abc4'],
    ...['https://kata.invalid/x/abc', 'https://kata.invalid/x/ilou', 'https://kata.invalid/x/ABC4',
      'https://kata.invalid/x/0123456789abcdefghjkmnpqrst', 'https://kata.invalid/x/abc4?q=1',
      'https://kata.invalid/x/abc4#x', 'https://kata.invalid/x/abc4/extra',
      'https://kata.invalid.evil/x/abc4',
      'https://kata.invalid/%0a/abc4', 'https://kata.invalid/%FF/abc4',
      'https://kata.invalid/%20/abc4', 'https://kata.invalid/x/%2Fabc4'].map(x => [x, null]),
  ]) assert.equal(parseLink(url(input)), expected, input);
  assert.equal(parseLink({kind: 'file', url: 'kata://x/abc4'}), null);
});

function fake(paneList) {
  const calls = [];
  return {calls, panes: () => paneList, spaces: () => [{id: 'remote/s1', machine: 'remote', folder: '/remote/default'}],
    notify: (...args) => calls.push(['notice', ...args]), run: (...args) => calls.push(['run', ...args])};
}
const sourcePane = {pane: 'remote/p1', tab: 'remote/t1', terminal: 'remote/term'};
test('opens a fresh copy even when the source tab already contains Kata panes', () => {
  const api = fake([sourcePane, {pane: 'other', tab: 'remote/t2', mod: 'kata-herdr'}, {pane: 'target', tab: 'remote/t1', mod: 'kata-herdr'}]);
  assert.equal(routeLink(click('https://kata.invalid/Caf%C3%A9%20team/abc4'), api), 'handled');
  assert.deepEqual(api.calls, [['run', 'pane.split', {pane: 'remote/p1', direction: 'right', mod: 'kata-herdr', props: {folder: '/remote/work', machine: 'remote', space: 'remote/s1', issue: 'Café team#abc4'}}]]);
});
test('uses a model pane in the layout terminal’s tab', () => {
  const api = fake([{pane:'elsewhere', tab:'remote/t2'}, sourcePane]);
  const c = click(); c.source.pane = null;
  assert.equal(routeLink(c, api), 'handled');
  assert.equal(api.calls[0][2].pane, 'remote/p1');
});
test('splits the source pane with its remote context, never another tab', () => {
  const api = fake([sourcePane, {pane: 'other', tab: 'remote/t2', mod: 'kata-herdr'}]);
  assert.equal(routeLink(click(), api), 'handled');
  assert.deepEqual(api.calls, [['run', 'pane.split', {pane: 'remote/p1', direction: 'right', mod: 'kata-herdr', props: {folder: '/remote/work', machine: 'remote', space: 'remote/s1', issue: 'project#abc4'}}]]);
  api.calls.length = 0;
  const c = click(); c.source.cwd = null;
  routeLink(c, api);
  assert.equal(Object.hasOwn(api.calls[0][2].props, 'folder'), false);
});
test('handles malformed recognized URLs and missing source anchors with notices', () => {
  const api = fake([sourcePane]);
  assert.equal(routeLink(click('https://elsewhere.invalid/x/abc4'), api), 'pass');
  for (const c of [click('https://kata.invalid/x/no'), {...click(), source: {...click().source, pane: null, terminal: null}}, {...click(), source: {...click().source, tab: 'other'}}]) assert.equal(routeLink(c, api), 'handled');
  assert.equal(api.calls.length, 3); assert.ok(api.calls.every(c => c[0] === 'notice'));
});
