import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {DEFAULT_LANES, NO_LANE, DONE, lanesFor, laneOf, done, labelArgs, moveArgs, moveLane} from '../mods/kata-herdr/lib/lanes.js';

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

test('move commands add first, remove only present lanes and validate the source', () => {
  const issue = labels => ({qualified_id: 'p#abcd', status: 'open', labels});
  assert.deepEqual(moveArgs(issue(['bug', 'needs-triage', 'needs-info']), 'needs-triage', 'waiting'), [
    ['label', 'add', 'p#abcd', 'waiting'], ['label', 'rm', 'p#abcd', 'needs-triage'], ['label', 'rm', 'p#abcd', 'needs-info'],
  ]);
  assert.deepEqual(moveArgs(issue(['bug']), '', 'waiting'), [['label', 'add', 'p#abcd', 'waiting']]);
  assert.deepEqual(moveArgs(issue(['bug', 'waiting', 'needs-triage']), 'needs-triage', ''), [['label', 'rm', 'p#abcd', 'needs-triage'], ['label', 'rm', 'p#abcd', 'waiting']]);
  assert.deepEqual(moveArgs(issue(['waiting']), 'waiting', 'waiting'), []);
  assert.throws(() => moveArgs(issue(['waiting']), '', 'waiting'), /stale/);
  assert.throws(() => moveArgs(issue(['waiting']), 'waiting', DONE), /Close/);
});

test('partial failure is visible, refreshes, and retry does not add the destination twice', async () => {
  let labels = ['bug', 'needs-triage'];
  let fail = true;
  const calls = [];
  const run = async (_exec, args) => {
    calls.push(args);
    if (args[0] === 'show') return {issue: {status: 'open', labels: [...labels]}};
    if (args[1] === 'rm' && fail) { fail = false; throw new Error('remove failed'); }
    if (args[1] === 'add') labels.push(args[3]);
    else labels = labels.filter(label => label !== args[3]);
  };
  const first = await moveLane(run, null, {}, 'p#1', 'needs-triage', 'waiting');
  assert.match(first.error.message, /remove failed/);
  assert.deepEqual(first.issue.labels, ['bug', 'needs-triage', 'waiting']);
  assert.equal(first.refreshError, null);
  const retry = await moveLane(run, null, {}, 'p#1', 'needs-triage', 'waiting');
  assert.equal(retry.error, null);
  assert.deepEqual(retry.issue.labels, ['bug', 'waiting']);
  assert.equal(calls.filter(args => args[1] === 'add').length, 1);
});

test('stale sources do not write and refresh failures remain visible', async () => {
  const calls = [];
  const run = async (_exec, args) => {
    calls.push(args);
    if (calls.length === 2) throw new Error('refresh failed');
    return {issue: {status: 'open', labels: ['waiting']}};
  };
  const result = await moveLane(run, null, {}, 'p#1', '', 'needs-info');
  assert.match(result.error.message, /stale/);
  assert.match(result.refreshError.message, /refresh failed/);
  assert.deepEqual(calls.map(args => args[0]), ['show', 'show']);
});

test('moves for one issue are serialized and queued moves re-read', async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  let labels = ['needs-triage'];
  const calls = [];
  const run = async (_exec, args) => {
    calls.push(args.join(' '));
    if (args[0] === 'show') return {issue: {status: 'open', labels: [...labels]}};
    if (args[1] === 'add') { await gate; labels.push(args[3]); }
    else labels = labels.filter(label => label !== args[3]);
  };
  const one = moveLane(run, null, {}, 'p#1', 'needs-triage', 'waiting');
  const two = moveLane(run, null, {}, 'p#1', 'needs-triage', 'needs-info');
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls, ['show p#1', 'label add p#1 waiting']);
  release();
  assert.equal((await one).error, null);
  assert.match((await two).error.message, /stale/);
  assert.deepEqual(labels, ['waiting']);
});

test('individual label commands use real CLI positional arguments', () => {
  assert.deepEqual(labelArgs('add', 'p#abcd', 'ready-for-agent'), ['label', 'add', 'p#abcd', 'ready-for-agent']);
  assert.deepEqual(labelArgs('rm', 'p#abcd', 'needs-info'), ['label', 'rm', 'p#abcd', 'needs-info']);
  assert.throws(() => labelArgs('add', 'x', '--bad label'));
});

test('fixture CLI executes moves and preserves unrelated labels', {skip: !process.env.FIXTURE_ISSUE}, async () => {
  const ref = process.env.FIXTURE_ISSUE;
  const run = async (_exec, args) => JSON.parse(execFileSync('kata', [...args, '--json'], {encoding: 'utf8'}));
  await run(null, labelArgs('add', ref, 'bug'));
  await run(null, labelArgs('add', ref, 'needs-triage'));
  const moved = await moveLane(run, null, {}, ref, 'needs-triage', 'waiting');
  assert.equal(moved.error, null);
  assert.equal(moved.refreshError, null);
  assert.deepEqual(moved.issue.labels.sort(), ['bug', 'waiting']);
  const cleared = await moveLane(run, null, {}, ref, 'waiting', NO_LANE);
  assert.equal(cleared.error, null);
  assert.deepEqual(cleared.issue.labels, ['bug']);
});
