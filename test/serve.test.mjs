import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseVersion, releaseVersion, serveQuery, serveIssue, servePage, staleServe, unservable} from '../mods/kata-herdr/lib/serve.js';

test('a link-opened Pane asks serve for its Issue in serve form, the Project name with its spaces kept', () => {
  assert.equal(serveIssue('tern-kata#ab12'), 'tern-kata/ab12');
  assert.equal(serveIssue('my team#ab12'), 'my team/ab12');
  assert.equal(serveIssue(undefined), '');
});

test('a Project name serve refuses (/ ? % \\, which kata allows) is refused before a Pane opens', () => {
  for (const name of ['a/b', 'what?', '100%', 'back\\slash']) assert.match(unservable(`${name}#ab12`), /can't open Issues of the Project/);
  for (const ref of ['Café team#ab12', 'tern-kata#ab12', undefined]) assert.equal(unservable(ref), null);
});

test('only the Board block and the Inbox entry ask for a start page', () => {
  assert.equal(servePage('board'), 'board');
  assert.equal(servePage('inbox'), 'inbox');
  assert.equal(servePage('worker'), '');
  assert.equal(servePage(undefined), '');
});

test('the query names folder, Issue and page, encoded, and leaves out what is not asked', () => {
  assert.equal(serveQuery({token: 'T', protocol: 3, folder: '/home/me/my repo', props: {issue: 'Café#ab12', view: 'board'}}),
    'token=T&protocol=3&cwd=%2Fhome%2Fme%2Fmy%20repo&issue=Caf%C3%A9%2Fab12&page=board');
  assert.equal(serveQuery({token: 'T', protocol: 3, folder: '/r'}), 'token=T&protocol=3&cwd=%2Fr');
});

test('--version --json names the build and whether tern-kata update replaces it; an older tern-kata\'s plain line still reads', () => {
  assert.deepEqual(parseVersion('{"name":"tern-kata","version":"v0.24.0","build":"release","self_update":true}\n'),
    {version: '0.24.0', line: 'tern-kata v0.24.0', build: 'release', selfUpdate: true});
  assert.deepEqual(parseVersion('{"name":"tern-kata","version":"v0.24.0","build":"go-install","self_update":false}'),
    {version: '0.24.0', line: 'tern-kata v0.24.0', build: 'go-install', selfUpdate: false}, 'a go install build is still a release for a stale serve');
  assert.equal(parseVersion('{"name":"tern-kata","version":"v0.24.0-dev","build":"development","self_update":true}').version, null);
  assert.deepEqual(parseVersion('tern-kata v0.23.0\n'), {version: '0.23.0', line: 'tern-kata v0.23.0', build: null, selfUpdate: null});
  assert.equal(parseVersion('tern-kata dev').version, null);
});

test('a serve is stale only when it and the tern-kata on the PATH are both releases, and the PATH\'s is newer', () => {
  assert.equal(releaseVersion('tern-kata v0.23.0\n'), '0.23.0');
  assert.equal(releaseVersion('tern-kata v0.23.0-4-gabc123'), null);
  assert.ok(staleServe('v0.20.0', 'tern-kata v0.23.0'));
  assert.ok(!staleServe('v0.24.0', 'tern-kata v0.23.0'), 'a newer build a bin prop started keeps running');
  assert.ok(!staleServe('v0.23.0', 'tern-kata v0.23.0'));
  assert.ok(!staleServe('dev', 'tern-kata v0.23.0'));
  assert.ok(!staleServe('v0.20.0', 'tern-kata v0.23.0-4-gabc123'));
  assert.ok(!staleServe('v0.20.0', null));
});
