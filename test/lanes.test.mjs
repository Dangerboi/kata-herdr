import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {DEFAULT_LANES, NO_LANE, DONE, lanesFor, laneOf, done, labelArgs, moveArgs} from '../mods/kata-herdr/lib/lanes.js';

test('shared metadata, defaults and invalid shared values', () => {
  assert.deepEqual(lanesFor({metadata: {}}).labels, DEFAULT_LANES);
  assert.deepEqual(lanesFor({project: {metadata: {'tern.lanes': {labels: ['In Review', 'waiting'], done_days: 2, done_cards: 4}}}}), {labels: ['in-review', 'waiting'], done_days: 2, done_cards: 4, shared: true, error: null});
  assert.equal(lanesFor({metadata: {'tern.lanes': {labels: []}}}).shared, true);
  for (const value of [null, [], {labels: 'x'}, {labels: ['X', 'x']}, {labels: ['!']}, {done_days: 0}, {done_cards: 501}, {done_days: 1.5}]) {
    const result = lanesFor({metadata: {'tern.lanes': value}});
    assert.equal(result.shared, false);
    assert.ok(result.error);
    assert.deepEqual(result.labels, DEFAULT_LANES);
  }
});

test('membership follows lane order, with closed issues in Done', () => {
  const labels = ['waiting', 'bug', 'needs-triage'];
  assert.equal(laneOf({status: 'open', labels}), 'needs-triage');
  assert.equal(laneOf({status: 'open', labels: ['bug']}), NO_LANE);
  assert.equal(laneOf({status: 'closed', labels}), DONE);
});

test('Done uses calendar cutoff, newest first, stable and capped', () => {
  const issue = (id, date, status = 'closed') => ({id, status, closed_at: date});
  const items = [issue('old', '2026-01-01T12:00:00'), issue('edge', '2026-01-06T12:00:00'), issue('new', '2026-01-20T12:00:00'), issue('same', '2026-01-20T12:00:00'), issue('open', '2026-01-20T12:00:00', 'open'), issue('bad', 'bad')];
  assert.deepEqual(done(items, '2026-01-20', 14, 3).map(x => x.id), ['new', 'same', 'edge']);
  assert.deepEqual(done(items, 'invalid'), []);
});

test('unprotected moves are refused, including missing and multiple lane labels', () => {
  for (const [labels, from, to] of [[['bug', 'needs-triage'], 'needs-triage', 'waiting'], [['bug'], '', 'waiting'], [['bug', 'waiting', 'needs-triage'], 'needs-triage', ''], [['bug', 'waiting', 'needs-triage'], 'needs-triage', 'waiting']]) {
    assert.throws(() => moveArgs({status: 'open', labels}, from, to), /atomic lane move unsupported/);
  }
  assert.deepEqual(moveArgs({status: 'open', labels: ['waiting']}, 'waiting', 'waiting'), []);
  assert.throws(() => moveArgs({status: 'open', labels: ['waiting']}, '', 'waiting'), /stale/);
});

test('individual label commands use real CLI positional arguments', () => {
  assert.deepEqual(labelArgs('add', 'p#abcd', 'ready-for-agent'), ['label', 'add', 'p#abcd', 'ready-for-agent']);
  assert.deepEqual(labelArgs('rm', 'p#abcd', 'needs-info'), ['label', 'rm', 'p#abcd', 'needs-info']);
  assert.throws(() => labelArgs('add', 'x', '--bad label'));
});

test('fixture CLI accepts label arguments and preserves unrelated labels', {skip: !process.env.FIXTURE_ISSUE}, () => {
  const ref = process.env.FIXTURE_ISSUE;
  const call = args => JSON.parse(execFileSync('kata', [...args, '--json'], {encoding: 'utf8'}));
  call(labelArgs('add', ref, 'bug'));
  call(labelArgs('add', ref, 'needs-triage'));
  call(labelArgs('add', ref, 'waiting'));
  call(labelArgs('rm', ref, 'needs-triage'));
  assert.deepEqual(call(['show', ref]).issue.labels.sort(), ['bug', 'waiting']);
});
