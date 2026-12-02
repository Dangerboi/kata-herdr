// The release check: version order, when a check is due, one notification per release, and the installer command.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
const stub = name => new URL(`./stubs/${name}.mjs`, import.meta.url).href;
registerHooks({resolve: (specifier, context, next) =>
  specifier === 'herdr' ? {url: stub('herdr'), shortCircuit: true}
  : specifier === 'gpui-kit' || specifier === 'gpui-base' ? {url: stub('gpui'), shortCircuit: true}
  : next(specifier, context)});
const {CHECK_EVERY_MS, LATEST_VERSION_URL, RELEASE_KEY, checkDue, installer, newer, notice, parseMarker} = await import('../mods/kata-herdr/lib/release.js');
const {watchReleases} = await import('../mods/kata-herdr/update.js');

test('versions compare by number, and anything else is never newer', () => {
  assert.ok(newer('0.10.0', '0.9.9'));
  assert.ok(newer('v1.0.0', '0.99.99'));
  assert.ok(!newer('0.2.0', '0.2.0'));
  assert.ok(!newer('0.2.0-rc1', '0.1.0'));
  assert.ok(!newer('0.2.0', 'dev'));
});

test('a check is due hourly, only for a copy the installer put there, and never with checks off', () => {
  const mine = parseMarker('{"version": "0.2.0", "installed": "2026-12-02T08:00:00Z"}');
  const now = 1_800_000_000_000;
  assert.ok(checkDue({}, mine, now));
  assert.ok(!checkDue({checked: now - 60_000}, mine, now));
  assert.ok(checkDue({checked: now - CHECK_EVERY_MS}, mine, now));
  assert.ok(checkDue({checked: now + 60_000}, mine, now), 'a check time in the future (a clock set back) checks again');
  assert.ok(!checkDue({}, null, now), 'a copy without the marker');
  assert.ok(!checkDue({off: true}, mine, now));
  assert.equal(parseMarker('not json'), null);
});

test('one notification per newer release, which opens the Update kata-herdr tab', () => {
  const mine = {version: '0.2.0'};
  assert.equal(notice({latest: '0.2.0'}, mine), null);
  assert.equal(notice({latest: '0.3.0', notified: '0.3.0'}, mine), null);
  const n = notice({latest: '0.3.0', notified: '0.2.5'}, mine);
  assert.equal(n.title, 'kata-herdr v0.3.0 is available');
  assert.deepEqual(n.action, {name: 'tab.new', args: {name: 'Update kata-herdr', mod: 'kata-herdr', props: {view: 'update'}}});
});

test('the installer runs for the platform, into the app home it is given', () => {
  const [sh, shArgs] = installer('linux', "/home/o'neil/.config/herdr-app");
  assert.equal(sh, 'sh');
  assert.match(shArgs[1], /install\.sh \| HERDR_APP_HOME='\/home\/o'\\''neil\/\.config\/herdr-app' sh$/);
  const [ps, psArgs] = installer('windows', "C:\\Users\\O'Neil\\.config\\herdr-app");
  assert.equal(ps, 'powershell');
  assert.match(psArgs.at(-1), /^\$env:HERDR_APP_HOME = 'C:\\Users\\O''Neil\\\.config\\herdr-app'; irm \S+\/install\.ps1 \| iex$/);
});

test('Kata panes check once for all of them and notify once per release', async () => {
  const notes = [], curls = [];
  globalThis.herdr = {
    shared: {},
    readTextFile: async path => path.endsWith('/mods/kata-herdr/.installed') ? '{"version": "0.2.0", "installed": "2026-12-02T08:00:00Z"}' : null,
    exec: async (cmd, args) => { curls.push([cmd, ...args]); return {code: 0, stdout: 'v0.3.0\n'}; },
    notify: n => notes.push(n.title),
  };
  const cx = {timer: {every: () => ({cancel() {}})}};
  watchReleases(cx);
  watchReleases(cx); // a second pane in the same app
  for (let i = 0; i < 50 && !globalThis.herdr.shared[RELEASE_KEY]?.notified; i++) await new Promise(r => setTimeout(r, 5));
  watchReleases(cx); // a pane opened later
  await new Promise(r => setTimeout(r, 20));
  assert.deepEqual(curls, [['curl', '-fsSL', LATEST_VERSION_URL]]);
  assert.deepEqual(notes, ['kata-herdr v0.3.0 is available']);
  assert.equal(globalThis.herdr.shared[RELEASE_KEY].latest, '0.3.0');
});
