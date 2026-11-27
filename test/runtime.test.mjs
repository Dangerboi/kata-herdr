import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
const gpui = new URL('./stubs/gpui.mjs', import.meta.url).href;
const herdr = new URL('./stubs/herdr.mjs', import.meta.url).href;
registerHooks({resolve: (specifier, context, next) => specifier === 'herdr' ? {url:herdr, shortCircuit:true} :
  specifier === 'gpui-kit' || specifier === 'gpui-base' ? {url:gpui, shortCircuit:true} : next(specifier, context)});
const {default: Kata} = await import('../mods/kata-herdr/main.js');

test('edit conflict keeps the draft, then retries against the newly observed revisions', async () => {
  const calls = [], notices = [], signals = [], closed = [];
  const latest = {uid:'u', revision:1, content_revision:2};
  globalThis.herdrFixture = {
    exec: async (_cmd, args) => { calls.push(args); return {code:0, stdout: JSON.stringify({kata_api_version:1, issue: latest})}; },
    notify: n => notices.push(n), setShared: (...args) => signals.push(args), closeOverlay: id => closed.push(id),
  };
  const pane = new Kata();
  pane.context = {folder:'/fixture'};
  pane.card = {kind:'edit', invalid:() => null, values:() => ({ref:'p#id', body:'draft'})};
  pane.cardProps = {overlay:'overlay', issue:{short_id:'id'}};
  pane.cardStatus = {busy:false, loading:false, error:null, conflict:false};
  pane.openedIssue = {revision:1, content_revision:1};
  let task;
  const cx = {notify(){}, spawn(fn) { task = fn(cx); }};
  pane.saveCard(cx);
  pane.saveCard(cx);
  await task;
  assert.equal(calls.length, 1);
  assert.equal(pane.cardStatus.conflict, true);
  assert.equal(pane.card.values().body, 'draft');
  assert.deepEqual(closed, []);
  pane.saveCard(cx);
  await task;
  assert.deepEqual(calls[2], ['edit','--body=draft','--json','--','p#id']);
  assert.deepEqual(closed, ['overlay']);
  assert.equal(signals[0][0], 'kata-herdr.changed');
  assert.equal(notices[0].level, 'success');
});
