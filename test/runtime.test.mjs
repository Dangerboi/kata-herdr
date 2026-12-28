// The mod's runtime under node: main.js's connection (the Board following the focus, a remote serve through its tunnel), the
// Open Kata issue… dialog and the Worker block, against stand-ins for Herdr's modules (test/stubs).
import {after, afterEach, test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
const stub = name => new URL(`./stubs/${name}.mjs`, import.meta.url).href;
registerHooks({resolve: (specifier, context, next) =>
  specifier === 'herdr' ? {url: stub('herdr'), shortCircuit: true}
  : specifier === 'websocket' ? {url: stub('websocket'), shortCircuit: true}
  : specifier === 'gpui-kit' || specifier === 'gpui-base' ? {url: stub('gpui'), shortCircuit: true}
  : next(specifier, context)});
const {default: KataHerdr} = await import('../mods/kata-herdr/main.js');
const {OpenIssueDialog} = await import('../mods/kata-herdr/open-issue.js');
const {WorkerBlock} = await import('../mods/kata-herdr/view/worker-block.js');
const {tunnelName, tunnelPort} = await import('../mods/kata-herdr/lib/remote.js');

async function until(check, what) {
  for (let i = 0; i < 400; i++) { if (check()) return; await new Promise(r => setTimeout(r, 5)); }
  assert.fail(`timed out waiting for ${what}`);
}
// A cx whose timers run at once (sleeps, the heartbeat's every is never called back) and whose tasks run detached, moving the
// clock Date.now reads by the time each timer stood for, so a 20 s wait takes no real time. After each test its timers stop
// firing, as Herdr cancels a closed copy's tasks, so the Pane's loops end.
const realNow = Date.now;
let skipped = 0;
Date.now = () => realNow() + skipped;
const cxs = [];
afterEach(() => { for (const cx of cxs.splice(0)) cx.stopped = true; });
after(() => { Date.now = realNow; });
function fakeCx() {
  const cx = {stopped: false, notify() {}, focus_handle: () => ({focus() {}}), spawn: fn => { fn(cx); },
    timer: {after: (ms, fn) => { setTimeout(() => { if (!cx.stopped) { skipped += ms; fn(cx); } }, 1); return {cancel() {}}; }, every: () => ({cancel() {}})}};
  cxs.push(cx);
  return cx;
}
// A socket that stays open until closed.
function fakeSocket(url) {
  let end;
  const ended = new Promise((_, reject) => { end = reject; });
  ended.catch(() => {}); // a socket closed before anyone read it
  return {url, closed: false, read: () => ended, write: async () => {}, close: async function () { this.closed = true; end(new Error('closed')); }};
}
const endpoint = url => JSON.stringify({url, token: 'T', pid: 42, protocol: 3, version: 'dev'});
const cwdOf = url => decodeURIComponent(/[?&]cwd=([^&]*)/.exec(url)?.[1] ?? '');

test('a Board whose focus moves while it connects opens its Pane for the new folder, not the old one', async () => {
  let focus = {cwd: '/repo/a', pane: 'p1', tab: 't', space: 's', terminal: 't1'};
  let release;
  const sockets = [];
  globalThis.herdr = {
    focused: () => focus, panes: () => [], spaces: () => [{id: 's', machine: null, folder: '/'}],
    readTextFile: async () => endpoint('ws://127.0.0.1:41000/pane'),
    connect: url => {
      const sock = fakeSocket(url);
      sockets.push(sock);
      // The first handshake is slow: the focus moves while it runs.
      return sockets.length === 1 ? new Promise(r => { release = () => r(sock); }) : Promise.resolve(sock);
    },
  };
  const pane = new KataHerdr();
  const cx = fakeCx();
  pane.init({view: 'board'}, cx);
  await until(() => release, 'the first connect');
  focus = {...focus, cwd: '/repo/b', pane: 'p2', terminal: 't2'};
  pane.follow(cx);
  release();
  await until(() => sockets.length === 2, 'a second connect');
  assert.equal(cwdOf(sockets[0].url), '/repo/a');
  assert.equal(sockets[0].closed, true, 'the Pane opened for the old folder is closed');
  assert.equal(cwdOf(sockets[1].url), '/repo/b');
  await until(() => pane.sock === sockets[1], 'the Pane for /repo/b');
  await pane.close();
});

test('a Pane in another machine\'s space reaches its serve through an ssh tunnel, on another port when one ends at once', async () => {
  const machine = 'ubuntu-coder', rport = 41234;
  const live = [{name: tunnelName(machine, 41000, 30000)}]; // a tunnel to a serve that restarted
  const calls = [];
  let runs = 0;
  const sockets = [];
  globalThis.herdr = {
    focused: () => null, panes: () => [],
    spaces: () => [{id: `${machine}/sp1`, machine, folder: '/home/me'}],
    machines: () => [{name: null}, {name: machine}],
    exec: async (cmd, args, opts) => {
      calls.push(['exec', cmd, args, opts?.on]);
      if (cmd === 'printenv') return {code: 0, stdout: '/home/me\n'};
      if (cmd === 'ps') return {code: 0, stdout: 'tern-kata\n'};
      return {code: 1, stderr: 'unexpected'};
    },
    readTextFile: async (path, opts) => {
      calls.push(['read', path, opts?.on]);
      return endpoint(`ws://127.0.0.1:${rport}/pane`);
    },
    hc: async args => {
      calls.push(['hc', ...args]);
      if (args[0] === 'ls') return {code: 0, stdout: JSON.stringify({terminals: [...live]})};
      if (args[0] === 'machine') return {code: 0, stdout: JSON.stringify({machines: [{name: machine, target: 'ubuntu-coder', via: false}]})};
      if (args[0] === 'kill') { live.splice(live.findIndex(t => t.name === args[1]), 1); return {code: 0, stdout: ''}; }
      if (args[0] === 'run') {
        // The first tunnel ends as it starts (its local port is taken); the second stays up.
        if (++runs === 2) live.push({name: args[args.indexOf('--name') + 1]});
        return {code: 0, stdout: ''};
      }
      return {code: 1, stderr: 'unexpected'};
    },
    connect: async url => {
      if (!url.startsWith(`ws://127.0.0.1:${tunnelPort(machine, rport, 1)}/pane?`)) throw new Error('connection refused');
      const sock = fakeSocket(url);
      sockets.push(sock);
      return sock;
    },
  };
  const pane = new KataHerdr();
  // As a link pane opened by the Linux app stores it: no machine, its space as that app names it.
  pane.init({folder: '/home/me/repo', machine: null, space: 'sp1', issue: 'web#ab12'}, fakeCx());
  await until(() => sockets.length === 1, 'the Pane through the tunnel');
  assert.deepEqual(calls.find(c => c[0] === 'read' && c[1].endsWith('serve.json')), ['read', '/home/me/.cache/tern-kata/serve.json', machine]);
  assert.ok(calls.some(c => c[0] === 'hc' && c[1] === 'kill' && c[2] === tunnelName(machine, 41000, 30000)), 'the tunnel to the old serve is stopped');
  const tunnelRuns = calls.filter(c => c[0] === 'hc' && c[1] === 'run');
  assert.deepEqual(tunnelRuns.map(c => c.at(-2)), [0, 1].map(a => `127.0.0.1:${tunnelPort(machine, rport, a)}:127.0.0.1:${rport}`));
  assert.ok(tunnelRuns.every(c => c.at(-1) === 'ubuntu-coder'));
  assert.equal(cwdOf(sockets[0].url), '/home/me/repo');
  assert.match(sockets[0].url, /issue=web%2Fab12/);
  await pane.close();
});

function dialogFixture({focus, exec, list = [{pane: 'p1', tab: 't', terminal: 't1', cwd: '/repo'}]}) {
  const calls = [];
  globalThis.herdr = {
    focused: () => focus, panes: () => list,
    spaces: () => [{id: 's', machine: null, folder: '/'}],
    exec: async (cmd, args, opts) => { calls.push(['exec', args, opts]); return exec(args); },
    run: (...args) => calls.push(['run', ...args]), closeOverlay: id => calls.push(['close', id]),
  };
  const dialog = new OpenIssueDialog({overlay: 'o'}, fakeCx());
  let task;
  const cx = {notify() {}, spawn: fn => { task = fn(cx); }};
  return {dialog, calls, open: async text => { dialog.field.set_value(text); dialog.open(cx); await task; }};
}
const kata = value => ({code: 0, stdout: JSON.stringify({kata_api_version: 1, ...value})});
const answers = name => args => args[0] === 'show' ? kata({issue: {short_id: 'ab12', project_id: 3}}) : kata({project: {id: 3, name}});

test('Open Kata issue… from a layout terminal block opens beside a pane in its tab, by Project name', async () => {
  const t = dialogFixture({focus: {pane: null, terminal: 't5', tab: 't', space: 's', cwd: '/repo'}, exec: answers('web')});
  await t.open('#ab12');
  assert.deepEqual(t.calls.filter(c => c[0] !== 'exec'), [
    ['run', 'pane.split', {pane: 'p1', direction: 'right', mod: 'kata-herdr', props: {folder: '/repo', machine: null, space: 's', issue: 'web#ab12'}}],
    ['close', 'o']]);
});

test('Open Kata issue… with a Kata pane focused opens project#id beside it, and asks for a terminal for a bare id', async () => {
  const kataPane = {pane: 'k1', tab: 't', terminal: null, mod: 'kata-herdr'};
  let t = dialogFixture({focus: {pane: 'k1', terminal: null, tab: 't', space: 's', cwd: null}, exec: answers('web'), list: [kataPane]});
  await t.open('#ab12');
  assert.equal(t.calls.length, 0);
  assert.match(t.dialog.status.error, /focus a terminal, or type project#ab12/);
  await t.open('web#ab12');
  assert.deepEqual(t.calls.filter(c => c[0] === 'run').map(c => c[2].pane), ['k1']);
});

test('Open Kata issue… closed while kata looks the Issue up opens nothing', async () => {
  const t = dialogFixture({focus: {pane: 'p1', terminal: 't1', tab: 't', space: 's', cwd: '/repo'}, exec: args => {
    t.dialog.close(); // the person pressed Cancel or Esc meanwhile
    return answers('web')(args);
  }});
  await t.open('#ab12');
  assert.ok(!t.calls.some(c => c[0] === 'run'));
});

test('Open Kata issue… opens nothing for a reference changed during the lookup, a Project serve refuses, or a closed terminal', async () => {
  let t = dialogFixture({focus: {pane: 'p1', terminal: 't1', tab: 't', space: 's', cwd: '/repo'}, exec: answers('web')});
  const typed = t.dialog.field;
  const value = typed.value.bind(typed);
  let reads = 0;
  typed.value = () => (++reads > 1 ? '#cd34' : value()); // the person typed on while kata looked #ab12 up
  await t.open('#ab12');
  assert.ok(!t.calls.some(c => c[0] === 'run'));
  assert.match(t.dialog.status.error, /changed while it was looked up/);

  t = dialogFixture({focus: {pane: 'p1', terminal: 't1', tab: 't', space: 's', cwd: '/repo'}, exec: answers('a/b')});
  await t.open('#ab12');
  assert.ok(!t.calls.some(c => c[0] === 'run'));
  assert.match(t.dialog.status.error, /can't open Issues of the Project "a\/b"/);

  t = dialogFixture({focus: {pane: 'p1', terminal: 't1', tab: 't', space: 's', cwd: '/repo'}, exec: answers('web')});
  globalThis.herdr.panes = () => []; // the terminal closed while kata looked the Issue up
  await t.open('#ab12');
  assert.ok(!t.calls.some(c => c[0] === 'run'));
  assert.match(t.dialog.status.error, /beside closed/);
});

test('the Worker block keeps its folder while the focus is on a mod, as the Board does', async () => {
  let focus = {cwd: '/repo/a', pane: 'p1', tab: 't', space: 's', terminal: 't1'};
  globalThis.herdr = {focused: () => focus, panes: () => [{pane: 'p9', tab: 't', terminal: 't9', cwd: '/repo/z'}],
    spaces: () => [{id: 's', machine: null, folder: '/'}], checking: true};
  const block = new WorkerBlock({view: 'worker'}, fakeCx());
  assert.equal(block.context.folder, '/repo/a');
  focus = {pane: 'k1', tab: 't', space: 's', terminal: null, cwd: null}; // a Kata pane
  assert.equal(block.sync(), false);
  assert.equal(block.context.folder, '/repo/a');
  focus = {cwd: '/repo/b', pane: 'p2', tab: 't', space: 's', terminal: 't2'};
  assert.equal(block.sync(), true);
  assert.equal(block.context.folder, '/repo/b');
});

test('the Worker block draws, reads the Project\'s runs, and follows a focus move made between renders', async () => {
  let focus = {cwd: '/repo/a', pane: 'p1', tab: 't', space: 's', terminal: 't1'};
  const reads = [];
  globalThis.herdr = {focused: () => focus, panes: () => [], spaces: () => [{id: 's', machine: null, folder: '/'}], terminals: () => [],
    exec: async (_cmd, _args, opts) => { reads.push(opts.cwd); return {code: 0, stdout: JSON.stringify({kata_api_version: 1, runs: []})}; }};
  const block = new WorkerBlock({view: 'worker'}, fakeCx());
  block.render(fakeCx());
  await until(() => block.runs?.count === 0, 'the first runs read');
  focus = {...focus, cwd: '/repo/b', pane: 'p2', terminal: 't2'};
  block.render(fakeCx());
  await until(() => reads.includes('/repo/b'), 'a read for the new folder');
  assert.equal(block.context.folder, '/repo/b');
});

function workerFixture(answer) {
  const calls = [];
  globalThis.herdr = {focused: () => ({cwd: '/repo/a', pane: 'p1', tab: 't', space: 's', terminal: 't1'}), panes: () => [],
    spaces: () => [{id: 's', machine: null, folder: '/'}], terminals: () => [],
    exec: async (_cmd, args) => { const a = args.join(' '); calls.push(a); return answer(a); }};
  return calls;
}
const ok = body => ({code: 0, stdout: JSON.stringify({kata_api_version: 1, ...body})});
const fail = error => ({code: 2, stderr: JSON.stringify({error})});

test('the Worker block falls back to the newest runs when kata refuses --status', async () => {
  const calls = workerFixture(a => a.includes('--status') ? fail({kind: 'usage', message: 'unknown flag: --status'})
    : a.includes('capabilities') ? ok({project_pause: null}) : ok({runs: [{status: 'running'}, {status: 'failed'}]}));
  const block = new WorkerBlock({view: 'worker'}, fakeCx());
  block.render(fakeCx());
  await until(() => block.runs?.count === 1, 'the fallback read');
  assert.equal(block.runs.filtered, false);
  assert.ok(block.statusFallback);
  assert.ok(calls.some(c => c.includes('--status')) && calls.some(c => !c.includes('--status') && c.includes('run list')));
});

test('the Worker block keeps --status after another error and shows it', async () => {
  workerFixture(a => a.includes('capabilities') ? ok({project_pause: null}) : fail({code: 'daemon_unreachable', kind: 'other', message: 'x'}));
  const block = new WorkerBlock({view: 'worker'}, fakeCx());
  block.render(fakeCx());
  await until(() => block.runs?.error, 'the error');
  assert.equal(block.runs.error.message, 'x');
  assert.ok(!block.statusFallback);
});

test('a failing capabilities read leaves the runs line alone; a folder change resets pause and fallback', async () => {
  const calls = workerFixture(a => a.includes('capabilities') ? fail({kind: 'other', message: 'no'}) : ok({runs: [{status: 'running'}]}));
  const block = new WorkerBlock({view: 'worker'}, fakeCx());
  block.render(fakeCx());
  await until(() => block.runs?.count === 1 && calls.some(c => c.includes('capabilities')), 'both reads');
  await until(() => !block.busy, 'the refresh to end');
  assert.equal(block.pause, null);
  assert.equal(block.runs.error, undefined);
  block.pause = {reason: 'x'}; block.statusFallback = Date.now();
  globalThis.herdr.focused = () => ({cwd: '/repo/b', pane: 'p2', tab: 't', space: 's', terminal: 't2'});
  assert.equal(block.sync(), true);
  assert.equal(block.pause, null);
  assert.equal(block.statusFallback, null);
});

test('a Board the person quit stays quit when the focus moves; one that failed opens for the new folder', async () => {
  let focus = {cwd: '/repo/a', pane: 'p1', tab: 't', space: 's', terminal: 't1'};
  const sockets = [];
  globalThis.herdr = {focused: () => focus, panes: () => [], spaces: () => [{id: 's', machine: null, folder: '/'}],
    readTextFile: async () => endpoint('ws://127.0.0.1:41000/pane'),
    connect: async url => { const sock = fakeSocket(url); sockets.push(sock); return sock; }};
  const pane = new KataHerdr();
  const cx = fakeCx();
  pane.init({view: 'board'}, cx);
  await until(() => pane.sock, 'the Pane');
  pane.waiting = 'quit'; // as run sets it once a quit Pane ends
  const quitReopen = pane.reopen = () => assert.fail('a quit Board reopened');
  focus = {...focus, cwd: '/repo/b', pane: 'p2', terminal: 't2'};
  pane.sock = null;
  pane.follow(cx);
  assert.equal(pane.reopen, quitReopen);
  let reopened = false;
  pane.waiting = 'failed';
  pane.reopen = () => { reopened = true; };
  focus = {...focus, cwd: '/repo/c', pane: 'p3', terminal: 't3'};
  pane.follow(cx);
  assert.ok(reopened, 'a failed Board tries the new folder');
  await pane.close();
});

test('a Pane whose machine doesn\'t answer says so and tries again on its own', async () => {
  let answers = 0;
  globalThis.herdr = {focused: () => null, panes: () => [], spaces: () => [{id: 'vps/sp1', machine: 'vps', folder: '/home/me'}],
    machines: () => [{name: null}, {name: 'vps'}],
    exec: async cmd => { if (cmd === 'printenv' && ++answers < 3) throw new Error('vps is unreachable'); return {code: 1, stderr: 'stop here'}; },
    readTextFile: async () => { throw new Error('none'); }, hc: async () => ({code: 1, stderr: 'no'}), connect: async () => { throw new Error('no'); }};
  const pane = new KataHerdr();
  pane.init({folder: '/home/me/repo', machine: 'vps', space: 'vps/sp1'}, fakeCx());
  await until(() => /didn't answer.*Trying again every 30 s/.test(pane.status), 'the unreachable status');
  await until(() => answers >= 3, 'the retries without a key');
  await pane.close();
});

test('a remote Pane whose machine has no ssh target here says so, though hc lists its terminals', async () => {
  globalThis.herdr = {focused: () => null, panes: () => [], spaces: () => [{id: 'vps/sp1', machine: 'vps', folder: '/home/me'}],
    machines: () => [{name: null}, {name: 'vps'}],
    exec: async cmd => cmd === 'printenv' ? {code: 0, stdout: '/home/me\n'} : {code: 0, stdout: 'tern-kata\n'},
    readTextFile: async () => endpoint('ws://127.0.0.1:41234/pane'),
    hc: async args => ({code: 0, stdout: JSON.stringify(args[0] === 'ls' ? {terminals: []} : {machines: []})}),
    connect: async () => { throw new Error('refused'); }};
  const pane = new KataHerdr();
  pane.init({folder: '/home/me/repo', machine: 'vps', space: 'vps/sp1'}, fakeCx());
  await until(() => /Press a key/.test(pane.status), 'the Pane to give up');
  assert.match(pane.status, /the tunnel to vps did not open: vps is not in `hc machine ls` here/);
  await pane.close();
});

test('a pane opened by another client finds its machine once this client lists its space, and keeps it while it is gone', () => {
  let spaces = [];
  globalThis.herdr = {focused: () => null, panes: () => [], spaces: () => spaces, machines: () => [{name: null}]};
  const pane = new KataHerdr();
  pane.props = {folder: '/home/me/repo', machine: null, space: 'sp1', issue: 'web#ab12'};
  pane.location = {folder: '/home/me/repo', machine: 'ubuntu-coder'};
  pane.relocate(); // the space isn't listed yet, or any more: the place stays
  assert.equal(pane.location.machine, 'ubuntu-coder');
  spaces = [{id: 'ubuntu-coder/sp1', machine: 'ubuntu-coder', folder: '/home/me'}, {id: 'sp9', machine: null, folder: 'C:/'}];
  pane.location = {folder: '/home/me/repo', machine: null};
  pane.relocate();
  assert.deepEqual(pane.location, {folder: '/home/me/repo', machine: 'ubuntu-coder'});
});

test('a pane whose space id two cores share stays where it is rather than guess', () => {
  globalThis.herdr = {focused: () => null, panes: () => [], machines: () => [{name: null}, {name: 'ubuntu-coder'}],
    spaces: () => [{id: 'ubuntu-coder/sp1', machine: 'ubuntu-coder', folder: '/home/me'}, {id: 'sp1', machine: null, folder: 'C:/'}]};
  const pane = new KataHerdr();
  pane.props = {folder: '/home/me/repo', machine: null, space: 'sp1', issue: 'web#ab12'};
  pane.location = {folder: '/home/me/repo', machine: 'ubuntu-coder'};
  pane.relocate();
  assert.equal(pane.location.machine, 'ubuntu-coder');
});

test('a Board that moves during a reconnect backoff starts the new folder with no drops counted', async () => {
  let focus = {cwd: '/repo/a', pane: 'p1', tab: 't', space: 's', terminal: 't1'};
  const opened = [];
  let pane;
  globalThis.herdr = {focused: () => focus, panes: () => [], spaces: () => [{id: 's', machine: null, folder: '/'}],
    readTextFile: async () => endpoint('ws://127.0.0.1:41000/pane'),
    // Every connection opens and drops at once: serve cut it.
    connect: async url => { opened.push(cwdOf(url)); return {read: async () => { throw new Error('reset'); }, write: async () => {}, close: async () => {}}; }};
  const cx = fakeCx();
  const after = cx.timer.after;
  let moved = false;
  cx.timer.after = (ms, fn) => {
    // The second backoff at /repo/a (two drops counted): the focus moves to /repo/b meanwhile.
    if (!moved && ms === 4000) { moved = true; focus = {...focus, cwd: '/repo/b', pane: 'p2', terminal: 't2'}; pane.follow(cx); }
    return after(ms, fn);
  };
  pane = new KataHerdr();
  pane.init({view: 'board'}, cx);
  await until(() => /dropped 3 times/.test(pane.status), 'the Board to give up');
  assert.equal(opened.filter(f => f === '/repo/b').length, 3, 'the new folder gets its own three tries');
  await pane.close();
});

test('a remote Pane gives the reason of its last try, not a tunnel list that failed once', async () => {
  let lists = 0, alive = true;
  globalThis.herdr = {focused: () => null, panes: () => [], spaces: () => [{id: 'vps/sp1', machine: 'vps', folder: '/home/me'}],
    machines: () => [{name: null}, {name: 'vps'}],
    exec: async cmd => cmd === 'printenv' ? {code: 0, stdout: '/home/me\n'}
      : cmd === 'ps' ? (alive ? {code: 0, stdout: 'tern-kata\n'} : {code: 1, stdout: ''})
      : {code: 1, stderr: 'name tern-kata-serve is taken'},
    readTextFile: async () => endpoint('ws://127.0.0.1:41234/pane'),
    hc: async args => {
      if (args[0] === 'ls' && ++lists === 1) { alive = false; return {code: 1, stderr: 'core busy'}; } // then serve goes too
      return {code: 0, stdout: JSON.stringify({terminals: []})};
    },
    connect: async () => { throw new Error('refused'); }};
  const pane = new KataHerdr();
  pane.init({folder: '/home/me/repo', machine: 'vps', space: 'vps/sp1'}, fakeCx());
  await until(() => /Press a key/.test(pane.status), 'the Pane to give up');
  assert.match(pane.status, /tern-kata serve did not start: name tern-kata-serve is taken/);
  await pane.close();
});

// This machine's serve as an update left it: v0.20.0 runs while the PATH's tern-kata is v0.23.0. Starting serve starts the
// new one.
function staleServeFixture({alive = true, kill = {code: 0, stdout: ''}, killEnds = true, protocol = 3} = {}) {
  const calls = [];
  let ep = {url: 'ws://127.0.0.1:41000/pane', token: 'T', pid: 42, protocol, version: 'v0.20.0'};
  globalThis.herdr = {
    shared: {}, focused: () => null, panes: () => [], spaces: () => [{id: 's', machine: null, folder: '/'}],
    exec: async (cmd, args) => {
      calls.push([cmd, ...args]);
      if (cmd === 'tern-kata' && args[0] === '--version') return {code: 0, stdout: 'tern-kata v0.23.0\n'};
      if (cmd === 'tern-kata' && args[0] === 'update') return {code: 0, stdout: 'tern-kata v0.23.0 installed\n'};
      if (cmd === 'kill') return {code: alive ? 0 : 1, stdout: ''};
      if (cmd === 'hc' && args[0] === 'run') {
        ep = {...ep, url: 'ws://127.0.0.1:41001/pane', token: 'U', pid: 43, protocol: 3, version: 'v0.23.0'};
        return {code: 0, stdout: ''};
      }
      return {code: 1, stderr: 'unexpected'};
    },
    readTextFile: async () => JSON.stringify(ep),
    hc: async args => {
      calls.push(['hc', ...args]);
      if (args[0] !== 'kill') return {code: 0, stdout: ''};
      if (killEnds) alive = false;
      return kill;
    },
    connect: async url => fakeSocket(url),
  };
  return calls;
}

test('Panes that find a serve from an older tern-kata stop it once and connect to the new one', async () => {
  const calls = staleServeFixture();
  const panes = [new KataHerdr(), new KataHerdr()];
  for (const pane of panes) pane.init({folder: '/repo'}, fakeCx());
  await until(() => panes.every(p => p.sock), 'both Panes');
  assert.deepEqual(calls.filter(c => c[0] === 'hc' && c[1] === 'kill'), [['hc', 'kill', 'tern-kata-serve']]);
  for (const pane of panes) assert.match(pane.sock.url, /^ws:\/\/127\.0\.0\.1:41001\/pane\?/);
  for (const pane of panes) await pane.close();
});

test('an endpoint file left by a serve that ended is not stopped', async () => {
  const {stopStaleServe} = await import('../mods/kata-herdr/restart.js');
  const calls = staleServeFixture({alive: false});
  assert.equal(await stopStaleServe({machine: null, home: '/home/me'}), null);
  assert.ok(!calls.some(c => c[0] === 'hc'));
});

test('Update tern-kata runs tern-kata update, then stops the serve it left behind', async () => {
  const {UpdatePane} = await import('../mods/kata-herdr/update.js');
  const calls = staleServeFixture();
  globalThis.herdr.checking = true; // no look on opening
  const tab = new UpdatePane({view: 'update'}, fakeCx());
  globalThis.herdr.checking = false;
  let task;
  const cx = {notify() {}, spawn: fn => { task = fn(cx); }};
  tab.updateTern(cx);
  assert.equal(tab.summary(), 'Updating tern-kata…');
  await task;
  assert.ok(calls.some(c => c[0] === 'tern-kata' && c[1] === 'update'));
  assert.deepEqual(calls.filter(c => c[0] === 'hc'), [['hc', 'kill', 'tern-kata-serve']]);
  assert.equal(tab.phase, 'ready');
  assert.equal(tab.serveLine().text, 'tern-kata serve v0.20.0 was stopped for tern-kata v0.23.0: Kata panes reconnect to the new one.');
});

test('a stale serve that ends while hc reports its terminal gone counts as stopped; one still running is named', async () => {
  const {stopStaleServe} = await import('../mods/kata-herdr/restart.js');
  const removed = {code: 1, stderr: '{"error":{"kind":"not_found","message":"t2 was removed"}}'};
  staleServeFixture({kill: removed});
  assert.deepEqual(await stopStaleServe({machine: null, home: '/home/me'}), {pid: 42, from: '0.20.0', to: '0.23.0'});
  staleServeFixture({kill: removed, killEnds: false});
  assert.match((await stopStaleServe({machine: null, home: '/home/me'})).error, /t2 was removed/);
});

test('Update runs tern-kata update before the kata-herdr installer, and installs nothing when it fails', async () => {
  const {UpdatePane} = await import('../mods/kata-herdr/update.js');
  for (const ternOk of [true, false]) {
    const calls = staleServeFixture();
    const exec = globalThis.herdr.exec;
    globalThis.herdr.exec = async (cmd, args, opts) => cmd === 'tern-kata' && args[0] === 'update' && !ternOk
      ? (calls.push([cmd, ...args]), {code: 1, stderr: 'no network'}) : cmd === 'sh' ? (calls.push([cmd]), {code: 0, stdout: 'installed'}) : exec(cmd, args, opts);
    globalThis.herdr.checking = true;
    const tab = new UpdatePane({view: 'update'}, fakeCx());
    globalThis.herdr.checking = false;
    tab.tern = {version: '0.20.0', line: 'tern-kata v0.20.0'};
    let task;
    const cx = {notify() {}, spawn: fn => { task = fn(cx); }};
    tab.install(cx);
    assert.equal(tab.summary(), 'Updating tern-kata…');
    await task;
    const order = calls.filter(c => (c[0] === 'tern-kata' && c[1] === 'update') || c[0] === 'sh').map(c => c[0]);
    if (ternOk) {
      assert.deepEqual(order, ['tern-kata', 'sh']);
      assert.equal(tab.phase, 'done');
      assert.deepEqual(calls.filter(c => c[0] === 'hc'), [['hc', 'kill', 'tern-kata-serve']], 'the old serve is stopped before the mod reloads');
    } else {
      assert.deepEqual(order, ['tern-kata']);
      assert.match(tab.summary(), /^`tern-kata update` failed, so kata-herdr was not installed/);
      assert.equal(globalThis.herdr.shared['kata-herdr.release'].installing, null);
    }
  }
});

test('a stop hc refuses is tried again by the next pane, which connects to the old serve meanwhile', async () => {
  const {stopStaleServe} = await import('../mods/kata-herdr/restart.js');
  const calls = staleServeFixture({kill: {code: 1, stderr: 'not under hc'}, killEnds: false});
  const where = {machine: null, home: '/home/me'};
  assert.match((await stopStaleServe(where)).error, /not under hc/);
  assert.match((await stopStaleServe(where)).error, /not under hc/);
  assert.equal(calls.filter(c => c[0] === 'hc' && c[1] === 'kill').length, 2);
  const pane = new KataHerdr();
  pane.init({folder: '/repo'}, fakeCx());
  await until(() => pane.sock, 'the Pane');
  assert.match(pane.sock.url, /^ws:\/\/127\.0\.0\.1:41000\/pane\?/);
  await pane.close();
});

test('a serve from an older tern-kata that speaks another protocol is restarted, not refused', async () => {
  const calls = staleServeFixture({protocol: 2});
  const pane = new KataHerdr();
  pane.init({folder: '/repo'}, fakeCx());
  await until(() => pane.sock, 'the Pane');
  assert.deepEqual(calls.filter(c => c[0] === 'hc' && c[1] === 'kill'), [['hc', 'kill', 'tern-kata-serve']]);
  assert.match(pane.sock.url, /^ws:\/\/127\.0\.0\.1:41001\/pane\?/);
  await pane.close();
});

test('after a failed tern-kata update, Install kata-herdr only installs the mod; a development or go install build is never updated', async () => {
  const {UpdatePane} = await import('../mods/kata-herdr/update.js');
  const calls = staleServeFixture();
  const exec = globalThis.herdr.exec;
  globalThis.herdr.exec = async (cmd, args, opts) => cmd === 'tern-kata' && args[0] === 'update'
    ? (calls.push([cmd, ...args]), {code: 1, stderr: 'built with go install'}) : cmd === 'sh' ? (calls.push([cmd]), {code: 0, stdout: 'installed'}) : exec(cmd, args, opts);
  globalThis.herdr.checking = true;
  const tab = new UpdatePane({view: 'update'}, fakeCx());
  globalThis.herdr.checking = false;
  let task;
  const cx = {notify() {}, spawn: fn => { task = fn(cx); }};
  tab.tern = {version: '0.23.0', line: 'tern-kata v0.23.0'};
  tab.install(cx);
  await task;
  assert.match(tab.summary(), /Install kata-herdr only/);
  tab.install(cx, true);
  await task;
  assert.equal(tab.phase, 'done');
  tab.tern = {version: null, line: 'tern-kata v0.23.0-4-gabc-dev'};
  tab.install(cx);
  await task;
  tab.tern = {version: '0.24.0', line: 'tern-kata v0.24.0', build: 'go-install', selfUpdate: false};
  tab.install(cx);
  await task;
  assert.deepEqual(calls.filter(c => (c[0] === 'tern-kata' && c[1] === 'update') || c[0] === 'sh').map(c => c[0]), ['tern-kata', 'sh', 'sh', 'sh']);
});

test('an Issue row shrinks its title to the floor its role names, then its Agent badge spans; other flags keep their width', async () => {
  const {Renderer} = await import('../mods/kata-herdr/render.js');
  const r = new Renderer({});
  // tern-kata 0.24: a Date badge (label child 5), a two-span Agent badge (6, 7, 1-based) and an attention word after them (8).
  const flagged = r.rowBoxes({role: 'tern-kata.row tern-kata.stripe tern-kata.id4 tern-kata.dt10 tern-kata.ow5 tern-kata.agt6 tern-kata.agt7 tern-kata.tf2'});
  assert.deepEqual(flagged.fits[3], {shrink: 1, min: 2 * 4 * 7.8, ellipsis: true}, 'the title, the label\'s fourth span');
  assert.equal(flagged.fits[4], undefined, 'the Date badge keeps its width');
  assert.deepEqual([flagged.fits[5], flagged.fits[6]], [{shrink: 0.001}, {shrink: 0.001}]);
  assert.equal(flagged.fits[7], undefined, 'the attention word never shrinks');
  assert.deepEqual(flagged.fgs, [true, false, true], 'the Date and owner cells, not Children');
  const plain = r.rowBoxes({role: 'tern-kata.row tern-kata.id4 tern-kata.nokd'});
  assert.equal(plain.fits[3].min, 0, 'no floor without an Agent badge');
  assert.deepEqual(plain.fgs, [true, false, false], 'the third value span is Updated while Owner is hidden');
  assert.equal(r.rowBoxes({role: 'tern-kata.lane'}), null);
});

test('an Issue row draws its title, Agent badge and plain value cells with those fits and colors', async () => {
  const {Renderer} = await import('../mods/kata-herdr/render.js');
  const r = new Renderer({shade: () => '#111111'});
  const t = {foreground: 'FG', muted: 'MUTED', accent: 'ACCENT', accent_foreground: 'ON-ACCENT', ansi1: 'RED'};
  const row = {id: 'kf29', k: 'item', c: [], p: {role: 'tern-kata.row tern-kata.id4 tern-kata.ow5 tern-kata.agt5 tern-kata.tf2',
    label: [{t: 'kf29'}, {t: '  P2'}, {t: '  open', s: 'em'}, {t: '  A long title', s: 'em'}, {t: '  agent', s: 'accent'}, {t: '  stuck', s: 'error'}],
    value: [{t: '  2026-12-01', s: 'em'}, {t: '\u200b'}, {t: '  bob', s: 'em'}, {t: '  12s ago', s: 'muted mono'}]}};
  // Each element records its calls; methods return the element itself, and `when` runs its builder when its condition holds.
  const drawn = (selected) => {
    const els = [];
    const el = () => {
      const calls = [];
      els.push(calls);
      const self = new Proxy(function () {}, {get: (_t, k) => k === 'then' ? undefined
        : k === 'when' ? (cond, fn) => cond ? fn(self) : self
        : (...args) => { calls.push([k, ...args]); return self; }, apply: () => self});
      return self;
    };
    globalThis.__element = el;
    try { r.item(row, t, selected, null); } finally { delete globalThis.__element; }
    return text => els.find(calls => calls.some(([k, a]) => k === 'child' && a === text));
  };
  const has = (calls, ...want) => calls.some(c => JSON.stringify(c) === JSON.stringify(want));
  const span = drawn(false);
  assert.ok(has(span('  A long title'), 'flex_shrink', 1) && has(span('  A long title'), 'min_w', 2 * 4 * 7.8) && has(span('  A long title'), 'text_ellipsis'));
  assert.ok(has(span('  agent'), 'flex_shrink', 0.001), 'the Agent badge gives way');
  assert.ok(!span('  stuck').some(([k]) => k === 'flex_shrink'), 'the attention word keeps its width');
  assert.ok(has(span('  bob'), 'text_color', 'FG') && has(span('  2026-12-01'), 'text_color', 'FG'), 'plain owner and Date in the text color');
  assert.ok(!span('  12s ago').some(([k, a]) => k === 'text_color' && a === 'FG'));
  assert.ok(!drawn(true)('  bob').some(([k]) => k === 'text_color'), 'the selected row keeps its on-accent text');
  row.p.value = [{t: '  overdue', s: 'error'}, {t: '\u200b'}, {t: '  —', s: 'muted'}, {t: '  12s ago', s: 'muted mono'}];
  const toned = drawn(false);
  assert.ok(!has(toned('  overdue'), 'text_color', 'FG') && has(toned('  overdue'), 'text_color', 'RED'), 'a toned Date keeps its tone');
  assert.ok(!has(toned('  —'), 'text_color', 'FG'), 'no owner stays muted');
});

// Draws with elements that record their calls as [name, ...args]; `when` runs its builder when its condition holds.
function drawnCalls(draw) {
  const els = [];
  const el = () => {
    const calls = [];
    els.push(calls);
    const self = new Proxy(function () {}, {get: (_t, k) => k === 'then' ? undefined
      : k === 'when' ? (cond, fn) => cond ? fn(self) : self
      : (...args) => { calls.push([k, ...args]); return self; }, apply: () => self});
    return self;
  };
  globalThis.__element = el;
  try { draw(); } finally { delete globalThis.__element; }
  return els;
}

test('a click on a linked span opens its address; one under a modal overlay, or with another scheme, takes none', async () => {
  const {Renderer} = await import('../mods/kata-herdr/render.js');
  const r = new Renderer({theme: {}});
  const text = href => ({id: 'pr', k: 'text', c: [], p: {spans: [{t: 'PR '}, {t: 'github.com/a/b/pull/1', s: 'accent link', href}]}});
  const clicks = href => drawnCalls(() => r.node(text(href), {accent: 'ACCENT'})).flatMap(calls => calls.filter(([k]) => k === 'on_click'));
  const url = 'https://github.com/a/b/pull/1';
  const [[, click], ...rest] = clicks(url);
  assert.equal(rest.length, 0, 'only the linked span');
  const did = [];
  click({}, {open_url: u => did.push(u), stop_propagation: () => did.push('stopped')});
  assert.deepEqual(did, [url, 'stopped'], 'the node around it takes no click');
  assert.equal(clicks('file:///etc/passwd').length, 0);
  r.inert = true;
  assert.equal(clicks(url).length, 0);
});

test('a table cell shows its title as a tooltip', async () => {
  const {Renderer} = await import('../mods/kata-herdr/render.js');
  const r = new Renderer({shade: () => '#111111'});
  const table = {id: 'kids', k: 'table', c: [], p: {cols: [{id: 'ticket'}, {id: 'title'}],
    rows: [{id: 'fold', cells: {ticket: {text: '▸', title: 'Show the closed children'}, title: '3 closed'}}]}};
  const tips = drawnCalls(() => r.node(table, {})).flatMap(calls => calls.filter(([k]) => k === 'tooltip'));
  assert.deepEqual(tips, [['tooltip', 'Show the closed children']]);
  r.inert = true;
  assert.ok(!drawnCalls(() => r.node(table, {})).flat().some(([k]) => k === 'tooltip'), 'none under a modal overlay');
});

test('a list draws its scroll mark as the child after its shown ones, out of the flow', async () => {
  const {Renderer} = await import('../mods/kata-herdr/render.js');
  const r = new Renderer({scrolls: new Map(), scrollMarks: new Map([['l', {top: 120, height: 300}]])});
  const list = {id: 'l', k: 'list', p: {}, c: ['a', 'b', 'c'].map(id => ({id, k: 'text', c: [], p: {text: id, hidden: id === 'b'}}))};
  const els = drawnCalls(() => r.node(list, {}));
  const own = els.find(calls => calls.some(([k, a]) => k === 'id' && a === 'l'));
  const added = own.filter(([k]) => k === 'children' || k === 'child');
  assert.deepEqual(added.map(([k, a]) => k === 'children' ? a.length : 'mark'), [2, 'mark']);
  const mark = els.find(calls => calls.some(([k, a]) => k === 'top' && a === 120));
  assert.ok(mark.some(([k]) => k === 'absolute') && mark.some(([k, a]) => k === 'h' && a === 300));
});

// A Pane whose frames a test hands over as trees of [id, kind, props, children]; handle() is a list's stand-in ScrollHandle.
function scrollPane() {
  const pane = new KataHerdr();
  globalThis.herdr = {checking: true};
  const timers = [];
  const cx = {notify() {}, focus_handle: () => ({focus() {}, is_focused: () => false}), timer: {after: (_ms, fn) => timers.push(fn)}};
  pane.init({folder: '/repo'}, cx);
  const frame = (tree, ...ops) => {
    const nodes = [];
    const build = ([id, k, p = {}, c = []], parent) => {
      const n = {id, k, p, c: [], parent};
      nodes.push(n);
      n.c = c.map(kid => build(kid, n));
      return n;
    };
    for (const root of tree) build(root, null);
    pane.host = {nodes: () => nodes, findNode: id => nodes.find(n => n.id === id) ?? null, region: () => null, surfaceID: () => null,
      focus: null, takeScrolls: () => ops.splice(0)};
    pane.afterFrame(cx);
  };
  const handle = (at = () => 0) => {
    const h = {asked: [], released: false, offset: () => ({x: 0, y: at()}), viewport_size: () => ({height: 300}), content_size: () => ({height: 1000}),
      scroll_to_item: i => h.asked.push(i), release: () => { h.released = true; }};
    return h;
  };
  return {pane, cx, timers, frame, handle};
}

test('scroll ops move the list around their node and count from a scroll not laid out yet', () => {
  const {pane, cx, timers, frame, handle} = scrollPane();
  let y = 0;
  const h = handle(() => y);
  const {asked} = h;
  pane.scrolls.set('viewport', h);
  const scroll = (...by) => frame([['viewport', 'list', {}, [['content', 'col']]]], ...by.map(b => ({id: 'content', by: b})));
  scroll('line-down', 'line-down');
  const {asked: _at, ...mark} = pane.scrollMarks.get('viewport');
  assert.deepEqual(mark, {from: 0, top: 80, height: 300}, 'both steps');
  assert.deepEqual(asked, [1, 1], 'the child after the list\'s own');
  y = 80; // laid out
  scroll('line-up');
  assert.equal(pane.scrollMarks.get('viewport').top, 40);
  skipped += 500; // laid out, then the wheel took it back to where that step began
  scroll('line-up');
  assert.equal(pane.scrollMarks.get('viewport').top, 40, 'a finished scroll is not counted again');
  y = 0;
  scroll('page-down');
  skipped += 500; // a slow layout: the page is still to come
  scroll('page-up');
  assert.equal(pane.scrollMarks.get('viewport').top, 0, 'the opposite key takes its place');
  timers[0](cx);
  assert.ok(pane.scrollMarks.has('viewport'), 'an earlier scroll\'s timer leaves the later mark');
  timers.at(-1)(cx);
  assert.equal(pane.scrollMarks.has('viewport'), false);
});

test('an op that names the list scrolls it, and a reveal shows a card of the list it is in', () => {
  const {pane, frame, handle} = scrollPane();
  const h = handle();
  pane.scrolls.set('cards', h);
  const cards = [['cards', 'list', {}, [['a', 'card', {hidden: true}], ['b', 'card'], ['c', 'card', {}, [['deep', 'text']]]]]];
  frame(cards, {id: 'c', by: 'reveal'});
  assert.deepEqual(h.asked, [1], 'hidden children don\'t count');
  frame(cards, {id: 'deep', by: 'reveal'}, {id: 'gone', by: 'reveal'}, {id: 'gone', by: 'line-down'});
  assert.deepEqual(h.asked, [1]);
  frame(cards, {id: 'cards', by: 'page-down'});
  assert.deepEqual(h.asked, [1, 2]);
});

test('the detail starts at its top for another Issue or job, and lists keep their place while they are away', () => {
  const {pane, frame, handle} = scrollPane();
  const id = 'main.columns.detail.viewport';
  const titled = p => [id, 'list', {}, [['content', 'col', {}, [['heading', 'row', {}, [['title', 'text', p]]]]]]];
  const detail = (...spans) => titled({spans});
  // A job's or run's title, as tern-kata's inspectorTitle draws it.
  const inspector = (name, label, uid, version) => titled({spans: [{t: name}], hovercard: {k: 'col', c: [[label, uid], ['Version', version]].map(([l, v]) =>
    ({k: 'row', c: [{k: 'text', p: {spans: [{t: l}]}}, {k: 'text', p: {spans: [{t: v}]}}]}))}});
  const runs = ['runs', 'list', {}, [['r1', 'card']]];
  frame([detail({t: '#ab12'}, {t: ' One'}), runs]);
  const [first, list] = [handle(), handle()];
  pane.scrolls.set(id, first).set('runs', list);
  frame([detail({t: '#ab12'}, {t: ' One, renamed'}, {t: ' …'}), runs]);
  assert.equal(pane.scrolls.get(id), first, 'the same Issue');
  frame([]); // a narrow pane that shows another column, or an Issue that loads
  frame([detail({t: '#ab12'}), runs]);
  assert.equal(pane.scrolls.get(id), first, 'the same Issue again');
  assert.equal(pane.scrolls.get('runs'), list);
  const put = () => { const h = handle(); pane.scrolls.set(id, h); return h; };
  frame([detail({t: 'shop#ab12'}), runs]);
  assert.ok(first.released && pane.scrolls.get(id) !== first, 'another Issue');
  const issue = put();
  frame([detail({t: 'web#ab12'}), runs]);
  assert.ok(issue.released, 'another Project\'s Issue with the same short id');
  const other = put();
  frame([inspector('nightly backup', 'Job', 'J1', 'V1'), runs]);
  assert.ok(other.released, 'a job in the same list');
  const job = put();
  frame([inspector('weekly backup', 'Job', 'J1', 'V2'), runs]);
  assert.equal(pane.scrolls.get(id), job, 'the same job, edited');
  frame([inspector('weekly backup', 'Run', 'R1', 'V2'), runs]);
  assert.ok(job.released, 'a run of that job');
  const run = put();
  frame([inspector('weekly backup', 'Run', 'R2', 'V2'), runs], {id: 'content', by: 'start'});
  assert.ok(run.released, 'another run of it, with a start op in the same frame');
  assert.equal(list.released, false);
  pane.resetSession();
  assert.ok(list.released && pane.scrolls.size === 0, 'a new connection releases them');
});

test('Open Kata from the palette splits one pane beside the focus, with the focused folder in its props', async () => {
  const {openCommand, openKata} = await import('../mods/kata-herdr/main.js');
  const {readFileSync} = await import('node:fs');
  const palette = JSON.parse(readFileSync(new URL('../mods/kata-herdr/mod.json', import.meta.url), 'utf8')).palette;
  const opens = Object.fromEntries(palette.filter(e => e.command.startsWith('kata-herdr.')).map(e => [e.title, openCommand(e.command)]));
  assert.deepEqual(opens, {'Open Kata': '', 'Open Kata Inbox': 'inbox'}, 'the palette entries in mod.json reach openKata');
  assert.deepEqual(['open', 'mod.open', 'kata-herdr.key-open', 'kata-herdr.click-open', 'focus'].map(openCommand), ['', null, null, null, null]);
  const runs = [], notices = [];
  let focus = {space: 's', tab: 't', pane: 'p1', terminal: 't1', cwd: '/repo/a'};
  globalThis.herdr = {shared: {}, focused: () => focus, spaces: () => [{id: 's', machine: null, folder: '/'}, {id: 'vps/s2', machine: 'vps', folder: '/srv'}],
    panes: () => [{pane: 'p1', tab: 't', terminal: 't1', cwd: '/repo/a'}, {pane: 'k1', tab: 't', terminal: null, mod: 'kata-herdr'},
      {pane: 'vps/p9', tab: 'vps/t9', terminal: 'vps/t9', cwd: '/srv/app'}],
    machines: () => [{name: null}, {name: 'vps'}],
    run: (cmd, args) => runs.push([cmd, args]), notify: n => notices.push(n.title)};
  openKata('');
  openKata('inbox'); // another entry right after is its own request
  openKata(''); // a Kata pane that gets Open Kata late, after the Inbox claim
  openKata('inbox'); // a second Kata pane on screen gets the same command
  assert.deepEqual(runs, [
    ['pane.split', {pane: 'p1', direction: 'right', mod: 'kata-herdr', props: {folder: '/repo/a', machine: null, space: 's'}}],
    ['pane.split', {pane: 'p1', direction: 'right', mod: 'kata-herdr', props: {folder: '/repo/a', machine: null, space: 's', view: 'inbox'}}]]);
  // Later, from a focused Kata pane: the folder of a terminal in its tab.
  globalThis.herdr.shared['kata-herdr.open'].inbox -= 5000;
  focus = {space: 's', tab: 't', pane: 'k1', terminal: null, cwd: null};
  openKata('inbox');
  assert.deepEqual(runs[2][1].props, {folder: '/repo/a', machine: null, space: 's', view: 'inbox'});
  // A terminal on another machine: its machine and space go into the props.
  globalThis.herdr.shared['kata-herdr.open'][''] -= 5000;
  focus = {space: 'vps/s2', tab: 'vps/t9', pane: 'vps/p9', terminal: 'vps/t9', cwd: '/srv/app'};
  openKata('');
  assert.deepEqual(runs[3][1], {pane: 'vps/p9', direction: 'right', mod: 'kata-herdr', props: {folder: '/srv/app', machine: 'vps', space: 'vps/s2'}});
  // Nothing to split beside: say so rather than fail without a word.
  globalThis.herdr.shared['kata-herdr.open'][''] -= 5000;
  focus = null;
  openKata('');
  assert.equal(runs.length, 4);
  assert.deepEqual(notices, ['Focus a terminal, then try again.']);
});

// The ids of the elements a render draws; `when` runs its builder only when its condition holds, as GPUI's does.
function drawnIds(draw) {
  const ids = [];
  const el = () => new Proxy(function () {}, {get: (_t, k) => k === 'then' ? undefined
    : k === 'when' ? (cond, fn) => cond ? fn(el()) : el()
    : k === 'id' ? id => { ids.push(id); return el(); }
    : () => el(), apply: () => el()});
  globalThis.__element = el;
  try { draw(); } finally { delete globalThis.__element; }
  return ids;
}

test('a go install tern-kata, read from --version --json, gets the go install line and no Update tern-kata button', async () => {
  const {UpdatePane} = await import('../mods/kata-herdr/update.js');
  for (const [stdout, button, line, stopsFor] of [
    ['{"name":"tern-kata","version":"v0.24.0","build":"go-install","self_update":false}\n', false, /^tern-kata v0\.24\.0 on this computer, built with go install/, '0.24.0'],
    ['{"name":"tern-kata","version":"v0.24.0+dirty","build":"go-install","self_update":false}\n', false, /^tern-kata v0\.24\.0\+dirty on this computer, built with go install/, null],
    ['{"name":"tern-kata","version":"dev","build":"development","self_update":false}\n', false, /^tern-kata dev on this computer: a development build/, null],
    ['{"name":"tern-kata","version":"v0.24.0","build":"release","self_update":true}\n', true, /^tern-kata v0\.24\.0 on this computer\. Update/, '0.24.0'],
    ['tern-kata v0.23.0\n', true, /^tern-kata v0\.23\.0 on this computer\. Update/, '0.23.0'],
  ]) {
    staleServeFixture();
    const exec = globalThis.herdr.exec;
    // Only the --json form answers with JSON, as tern-kata 0.24 does.
    globalThis.herdr.exec = async (cmd, args, opts) => cmd === 'tern-kata' && args.join(' ') === '--version --json' ? {code: 0, stdout}
      : cmd === 'curl' ? {code: 0, stdout: '0.4.0\n'} : exec(cmd, args, opts);
    const tab = new UpdatePane({view: 'update'}, {notify() {}, spawn: fn => fn({notify() {}})});
    await until(() => tab.phase === 'ready', 'the look');
    assert.match(tab.ternLine().text, line, stdout);
    // The fixture's serve is v0.20.0, which does not stop by itself: a binary that names a release stops it.
    assert.deepEqual(tab.restart && {from: tab.restart.from, to: tab.restart.to}, stopsFor ? {from: '0.20.0', to: stopsFor} : null, stdout);
    assert.equal(drawnIds(() => tab.render(fakeCx())).includes('kata-herdr-update-tern'), button, stdout);
  }
});

test('a failed installer after tern-kata updated says kata-herdr was not replaced', async () => {
  const {UpdatePane} = await import('../mods/kata-herdr/update.js');
  staleServeFixture();
  const exec = globalThis.herdr.exec;
  globalThis.herdr.exec = async (cmd, args, opts) => cmd === 'sh' ? {code: 1, stderr: 'download failed'} : exec(cmd, args, opts);
  globalThis.herdr.checking = true;
  const tab = new UpdatePane({view: 'update'}, fakeCx());
  globalThis.herdr.checking = false;
  tab.tern = {version: '0.20.0', line: 'tern-kata v0.20.0'};
  let task;
  const cx = {notify() {}, spawn: fn => { task = fn(cx); }};
  tab.install(cx);
  await task;
  assert.equal(tab.summary(), 'The installer failed: its output is below. tern-kata was updated; kata-herdr was not replaced unless it says so.');
});

test('a stop record left by a pane that went away mid-stop lapses, so a later check stops the serve', async () => {
  const {STOPPED_KEY, stopStaleServe} = await import('../mods/kata-herdr/restart.js');
  const calls = staleServeFixture();
  const where = {machine: null, home: '/home/me'};
  globalThis.herdr.shared[STOPPED_KEY] = {'': {id: 'T', at: Date.now()}}; // a reload ended the pane that wrote it
  await stopStaleServe(where);
  assert.equal(calls.filter(c => c[0] === 'hc').length, 0, 'a fresh record: another pane is stopping it');
  globalThis.herdr.shared[STOPPED_KEY] = {'': {id: 'T', at: Date.now() - 61_000}};
  await stopStaleServe(where);
  assert.deepEqual(calls.filter(c => c[0] === 'hc'), [['hc', 'kill', 'tern-kata-serve']]);
});

test('the minute check runs once per app, with the PATH\'s tern-kata, and not for remote or bin panes', async () => {
  const {watchServe} = await import('../mods/kata-herdr/restart.js');
  const calls = staleServeFixture();
  const ticks = [];
  const cx = {timer: {every: (_ms, fn) => { ticks.push(fn); return {cancel() {}}; }}};
  watchServe(cx, () => false); // a pane on another machine, or with a bin prop
  ticks[0]();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(calls.length, 0, 'it does not look');
  assert.equal(globalThis.herdr.shared['kata-herdr.serve-watch'], undefined, 'nor take the minute from the others');
  watchServe(cx, () => true);
  watchServe(cx, () => true);
  for (const tick of ticks.slice(1)) tick();
  await until(() => calls.some(c => c[0] === 'hc'), 'the stop');
  assert.equal(calls.filter(c => c[0] === 'tern-kata' && c[1] === '--version').length, 1);
});

test('a pane whose stop outlived its record does not clear the record a later pane took', async () => {
  const {STOPPED_KEY, stopStaleServe, stopping} = await import('../mods/kata-herdr/restart.js');
  staleServeFixture({kill: {code: 1, stderr: 'slow'}, killEnds: false});
  const where = {machine: null, home: '/home/me'};
  const hc = globalThis.herdr.hc;
  globalThis.herdr.hc = async args => { // the kill outlives the hold; meanwhile another pane takes the record again
    const mine = globalThis.herdr.shared[STOPPED_KEY][''];
    globalThis.herdr.shared[STOPPED_KEY] = {'': {id: 'T', at: mine.at - 1}};
    return hc(args);
  };
  await stopStaleServe(where);
  assert.ok(stopping(where, {token: 'T'}), 'the later pane still holds its record');
});
