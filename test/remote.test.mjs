import {test} from 'node:test';
import assert from 'node:assert/strict';
import {aliveCommand, aliveFrom, localUrl, sshTarget, tunnelArgs, tunnelName, tunnelPort, tunnels, urlPort} from '../mods/kata-herdr/lib/remote.js';

test('the tunnel connects to serve on its own loopback port with the endpoint path kept', () => {
  const url = 'ws://127.0.0.1:41234/pane';
  assert.equal(urlPort(url), 41234);
  assert.equal(localUrl(url, 23456), 'ws://127.0.0.1:23456/pane');
  assert.equal(urlPort('http://127.0.0.1:80/'), null);
});

test('every Pane for a machine finds the tunnel to its serve, its local port, and the tunnels to a serve that is gone', () => {
  for (const name of [tunnelName('ubuntu-coder', 65535, 59999), tunnelName('A very long machine name, with spaces', 65535, 59999)]) {
    assert.match(name, /^[a-z0-9_-]{1,32}$/, 'hc names allow 32 of a-z 0-9 - _');
  }
  const listing = {terminals: [
    {name: tunnelName('ubuntu-coder', 41000, 30000)}, // to a serve that restarted
    {name: tunnelName('ubuntu-coder', 41234, 45000)}, // a duplicate another Pane started on its second port
    {name: tunnelName('ubuntu-coder', 41234, 25000)},
    {name: tunnelName('vps', 41234, 21000)},
    {name: 'tern-kata-serve'}, {address: 't9'},
  ]};
  assert.deepEqual(tunnels(listing, 'ubuntu-coder', 41234).map(t => [t.rport, t.lport]), [[41234, 25000], [41234, 45000], [41000, 30000]]);
  assert.deepEqual(tunnels(listing, 'vps', 41234).map(t => t.lport), [21000]);
  assert.deepEqual(tunnels(null, 'vps', 1), []);
});

test('a tunnel that ended as it started is tried again on another local port, the same one in every Pane', () => {
  const ports = [0, 1, 2, 3].map(attempt => tunnelPort('ubuntu-coder', 41234, attempt));
  assert.equal(new Set(ports).size, 4);
  assert.deepEqual(ports, [0, 1, 2, 3].map(attempt => tunnelPort('ubuntu-coder', 41234, attempt)));
  for (const port of ports) assert.ok(port >= 20000 && port < 60000);
});

test('the tunnel forwards through the ssh target hc reaches the machine by, and says why it cannot', () => {
  const listing = {machines: [{name: 'ubuntu-coder', target: 'ubuntu-coder', via: false}, {name: 'inner', target: 'inner', via: 'bastion'}]};
  assert.deepEqual(sshTarget(listing, 'ubuntu-coder'), {target: 'ubuntu-coder'});
  assert.match(sshTarget(listing, 'inner').error, /through another machine/);
  assert.match(sshTarget(listing, 'desktop').error, /not in `hc machine ls`/);
  assert.match(sshTarget(null, 'desktop').error, /not in `hc machine ls`/);
  assert.deepEqual(tunnelArgs({name: 'n', target: 'me@box', lport: 23456, rport: 41234}).slice(-3), ['-L', '127.0.0.1:23456:127.0.0.1:41234', 'me@box']);
  assert.ok(tunnelArgs({name: 'n', target: 'box', lport: 1, rport: 2}).includes('ExitOnForwardFailure=yes'));
});

test('a serve process counts as running by kill -0 here, by tasklist on Windows, and on another machine only as tern-kata', () => {
  assert.deepEqual(aliveCommand('linux', 42), {cmd: 'kill', args: ['-0', '42']});
  assert.equal(aliveFrom('linux', {code: 0}, 42), true);
  assert.equal(aliveFrom('linux', {code: 1}, 42), false);
  assert.equal(aliveCommand('windows', 42).cmd, 'tasklist');
  assert.equal(aliveFrom('windows', {code: 0, stdout: '"tern-kata.exe","42","Console","1","20,000 K"\r\n'}, 42), true);
  assert.equal(aliveFrom('windows', {code: 0, stdout: 'INFO: No tasks are running which match the specified criteria.\r\n'}, 42), false);
  assert.equal(aliveFrom('windows', {code: 0, stdout: '"x.exe","420","Console","1","1 K"\r\n'}, 42), false);
  assert.deepEqual(aliveCommand('remote', 42), {cmd: 'ps', args: ['-o', 'comm=', '-p', '42']});
  assert.equal(aliveFrom('remote', {code: 0, stdout: 'tern-kata\n'}, 42), true);
  // After a reboot the endpoint's pid can belong to another program.
  assert.equal(aliveFrom('remote', {code: 0, stdout: 'sshd\n'}, 42), false);
  assert.equal(aliveFrom('remote', {code: 1, stdout: ''}, 42), false);
  // A build the bin prop names runs under its own name, and a serve another pane started without it as tern-kata.
  assert.equal(aliveFrom('remote', {code: 0, stdout: 'tern-kata-dev\n'}, 42, ['tern-kata', '/home/me/build/tern-kata-dev']), true);
  assert.equal(aliveFrom('remote', {code: 0, stdout: 'tern-kata\n'}, 42, ['tern-kata', '/home/me/build/my-build']), true);
  assert.equal(aliveFrom('remote', {code: 0, stdout: 'sshd\n'}, 42, ['tern-kata', '/home/me/build/my-build']), false);
});
