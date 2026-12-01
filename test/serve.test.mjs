import {test} from 'node:test';
import assert from 'node:assert/strict';
import {serveQuery, serveIssue, servePage, unservable} from '../mods/kata-herdr/lib/serve.js';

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
