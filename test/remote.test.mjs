import {test} from 'node:test';
import assert from 'node:assert/strict';
import {aliveCommand, aliveFrom, localUrl, sshTarget, staleTunnels, tunnelArgs, tunnelName, tunnelPort, urlPort} from '../mods/kata-herdr/lib/remote.js';

test('the tunnel connects to serve on its own loopback port with the endpoint path kept', () => {
  const url = 'ws://127.0.0.1:41234/pane';
  assert.equal(urlPort(url), 41234);
  assert.equal(localUrl(url, 23456), 'ws://127.0.0.1:23456/pane');
  assert.equal(urlPort('http://127.0.0.1:80/'), null);
});

test('Panes for one machine share its tunnel; a serve on a new port gets a new one and the old ones are stopped', () => {
  const name = tunnelName('ubuntu-coder', 41234);
  assert.equal(name, tunnelName('ubuntu-coder', 41234));
  assert.equal(tunnelPort('ubuntu-coder', 41234), tunnelPort('ubuntu-coder', 41234));
  assert.notEqual(name, tunnelName('ubuntu-coder', 41235));
  assert.notEqual(name, tunnelName('vps', 41234));
  assert.match(name, /^[a-z0-9_-]{1,32}$/, 'hc names allow 32 of a-z 0-9 - _');
  assert.match(tunnelName('A very long machine name, with spaces', 65535), /^[a-z0-9_-]{1,32}$/);
  const port = tunnelPort('vps', 50000);
  assert.ok(port >= 20000 && port < 60000);
  const listing = {terminals: [{name}, {name: tunnelName('ubuntu-coder', 41000)}, {name: tunnelName('vps', 41000)}, {name: 'tern-kata-serve'}, {address: 't9'}]};
  assert.deepEqual(staleTunnels(listing, 'ubuntu-coder', name), [tunnelName('ubuntu-coder', 41000)]);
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

test('a serve process counts as running by kill -0, and on Windows only when tasklist lists it', () => {
  assert.deepEqual(aliveCommand('linux', 42), {cmd: 'kill', args: ['-0', '42']});
  assert.equal(aliveFrom('linux', {code: 0}, 42), true);
  assert.equal(aliveFrom('linux', {code: 1}, 42), false);
  assert.equal(aliveCommand('windows', 42).cmd, 'tasklist');
  assert.equal(aliveFrom('windows', {code: 0, stdout: '"tern-kata.exe","42","Console","1","20,000 K"\r\n'}, 42), true);
  assert.equal(aliveFrom('windows', {code: 0, stdout: 'INFO: No tasks are running which match the specified criteria.\r\n'}, 42), false);
  assert.equal(aliveFrom('windows', {code: 0, stdout: '"x.exe","420","Console","1","1 K"\r\n'}, 42), false);
});
