import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openRef, openInvalid, openRefusal} from '../mods/kata-herdr/lib/open-ref.js';

test('a pasted link becomes project#id; anything else reaches kata as typed, without a leading #', () => {
  assert.equal(openRef('https://kata.invalid/Caf%C3%A9%20team/ab12'), 'Café team#ab12');
  assert.equal(openRef('  web#ab12 '), 'web#ab12');
  assert.equal(openRef('#ab12'), 'ab12');
  assert.equal(openRef('01JABCDEFGHJKMNPQRSTVWXYZ0'), '01JABCDEFGHJKMNPQRSTVWXYZ0');
});

test('only empty text and a link naming no Issue are refused before kata', () => {
  assert.match(openInvalid(''), /Enter an Issue/);
  assert.match(openInvalid('https://kata.invalid/web'), /names no Kata Issue/);
  assert.equal(openInvalid('ab12'), null);
});

test('kata refusals read as one sentence naming the ref once', () => {
  assert.equal(openRefusal('kata: error: issue not found', 'web#ab12'), 'Cannot open web#ab12: issue not found.');
  assert.equal(openRefusal('"web#x" is not a valid issue ref', 'web#x'), 'Cannot open web#x: not a valid issue ref.');
  assert.equal(openRefusal('', 'web#ab12'), 'Cannot open web#ab12.');
});
