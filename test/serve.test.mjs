import {test} from 'node:test';
import assert from 'node:assert/strict';
import {serveQuery, serveIssue, servePage} from '../mods/kata-herdr/lib/serve.js';

test('a link-opened Pane asks serve for its Issue in serve form, keeping a # in the Project name', () => {
  assert.equal(serveIssue('tern-kata#ab12'), 'tern-kata/ab12');
  assert.equal(serveIssue('a#b team#ab12'), 'a#b team/ab12');
  assert.equal(serveIssue(undefined), '');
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
