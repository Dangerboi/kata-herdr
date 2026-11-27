import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
const gpui = new URL('./stubs/gpui.mjs', import.meta.url).href;
const herdr = new URL('./stubs/herdr.mjs', import.meta.url).href;
registerHooks({resolve: (specifier, context, next) =>
  specifier === 'gpui-kit' || specifier === 'gpui-base' ? {url: gpui, shortCircuit: true}
    : specifier === 'herdr' ? {url: herdr, shortCircuit: true} : next(specifier, context)});
const {OpenIssueCard, openRef, openRefusal} = await import('../mods/kata-herdr/cards/open-issue.js');

const ulid = '01JABCDEFGHJKMNPQRSTVWXYZ0';
const invalid = (text, project = '') => OpenIssueCard.prototype.invalid.call({project, value: () => text});

test('a bare short id takes the pane Project; other plain refs reach kata as typed', () => {
  assert.equal(openRef('ab12', 'web'), 'web#ab12');
  assert.equal(openRef(' #ab12 ', 'web'), 'web#ab12');
  assert.equal(openRef('ab12', ''), 'ab12');
  assert.equal(openRef('team app#ab12', 'web'), 'team app#ab12');
  assert.equal(openRef('-x#ab12', ''), '-x#ab12');
  assert.equal(openRef('not a ref', 'web'), 'not a ref');
  assert.equal(openRef('ABC4', 'web'), 'ABC4');
  assert.equal(openRef('12', 'web'), '12');
});

test('a ULID stays bare in either case, even though lowercase matches the short-id pattern', () => {
  assert.equal(openRef(ulid, 'web'), ulid);
  assert.equal(openRef(ulid.toLowerCase(), 'web'), ulid.toLowerCase());
});

test('links are decoded; only empty text and links naming no Issue are refused locally', () => {
  assert.equal(openRef('https://kata.invalid/Caf%C3%A9%20team/ab12', 'web'), 'Café team#ab12');
  assert.equal(openRef('https://kata.invalid/web/AB12', 'web'), '');
  assert.match(invalid('https://kata.invalid/web/AB12', 'web'), /^That link names no Kata Issue/);
  assert.equal(invalid('  ', 'web'), 'Enter an Issue, such as #ab12 or project#ab12.');
  assert.equal(invalid('#', ''), 'Enter an Issue with its Project, such as project#ab12.');
  for (const text of ['not a ref', 'web#', 'ABC4', '12', ulid]) assert.equal(invalid(text, 'web'), null, text);
});

test('kata refusals read as one sentence naming the ref once; unknown errors are kept', () => {
  assert.equal(openRefusal('"not a ref" is not a valid issue ref: shortid: invalid ref', 'not a ref'), 'Cannot open not a ref: not a valid issue ref.');
  assert.equal(openRefusal('"12" looks like a legacy issue number; use a short_id (e.g. abc4) or kata#abc4', '12'),
    'Cannot open 12: looks like a legacy issue number; use a short_id (e.g. abc4) or kata#abc4.');
  assert.equal(openRefusal('kata: error: issue not found', 'web#ab12'), 'Cannot open web#ab12: issue not found.');
  assert.equal(openRefusal('daemon unreachable\nmore', 'web#ab12'), 'Cannot open web#ab12: daemon unreachable.');
  assert.equal(openRefusal('', 'web#ab12'), 'Cannot open web#ab12.');
});
