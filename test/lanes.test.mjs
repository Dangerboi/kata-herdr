import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {DEFAULT_LANES, NO_LANE, DONE, lanesFor, laneOf, done, moveArgs, moveLane} from '../mods/kata-herdr/lib/lanes.js';

test('shared metadata, defaults and invalid shared values', () => {
  assert.deepEqual(lanesFor({metadata: {}}).labels, DEFAULT_LANES);
  assert.deepEqual(lanesFor({metadata: {'tern.lanes': {labels: ['In Review', 'waiting'], done_days: 2, done_cards: 4}}}), {labels: ['in-review', 'waiting'], done_days: 2, done_cards: 4, error: null});
  assert.equal(lanesFor({metadata: {'tern.lanes': null}}).error, null);
  for (const value of [[], {labels: 'x'}, {labels: ['X', 'x']}, {labels: ['!']}, {done_days: 0}, {done_cards: 501}, {done_days: 1.5}]) {
    const result = lanesFor({metadata: {'tern.lanes': value}});
    assert.ok(result.error);
    assert.deepEqual(result.labels, DEFAULT_LANES);
  }
});

test('shared lanes accept punctuation-leading normalized labels', () => {
  const labels = ['.Review', '_Ready', ':Next', '-Later', 'a'.repeat(64)];
  assert.deepEqual(lanesFor({metadata:{'tern.lanes':{labels}}}).labels, ['.review', '_ready', ':next', '-later', 'a'.repeat(64)]);
  for (const invalid of [['!'], ['.Review', '.review'], ['a'.repeat(65)]]) {
    assert.ok(lanesFor({metadata:{'tern.lanes':{labels:invalid}}}).error);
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
  assert.deepEqual(done(items, '2026-01-20', 14, 10).map(x => x.id), ['new', 'same', 'edge']);
  assert.deepEqual(done(items, '2026-01-20', 14, 2).map(x => x.id), ['new', 'same']);
});

test('move commands add first, remove only present lanes and validate the source', () => {
  const issue = labels => ({qualified_id: 'p#abcd', status: 'open', labels});
  assert.deepEqual(moveArgs(issue(['bug', 'needs-triage', 'needs-info']), 'needs-triage', 'waiting'), [
    ['label', 'add', '--', 'p#abcd', 'waiting'], ['label', 'rm', '--', 'p#abcd', 'needs-triage'], ['label', 'rm', '--', 'p#abcd', 'needs-info'],
  ]);
  assert.deepEqual(moveArgs(issue(['bug']), '', 'waiting'), [['label', 'add', '--', 'p#abcd', 'waiting']]);
  assert.deepEqual(moveArgs(issue(['bug', 'waiting', 'needs-triage']), 'needs-triage', ''), [['label', 'rm', '--', 'p#abcd', 'needs-triage'], ['label', 'rm', '--', 'p#abcd', 'waiting']]);
  assert.deepEqual(moveArgs({qualified_id:'-project#abcd',status:'open',labels:['-later']}, '-later', 'waiting', ['-later','waiting']), [['label','add','--','-project#abcd','waiting'],['label','rm','--','-project#abcd','-later']]);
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
    if (args[1] === 'add') labels.push(args.at(-1));
    else labels = labels.filter(label => label !== args.at(-1));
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

test('stale sources do not write', async () => {
  const calls = [];
  const run = async (_exec, args) => {
    calls.push(args);
    return {issue: {status: 'open', labels: ['waiting']}};
  };
  const result = await moveLane(run, null, {}, 'p#1', '', 'needs-info');
  assert.match(result.error.message, /stale/);
  assert.deepEqual(calls.map(args => args[0]), ['show', 'show']);
});

test('fixture CLI executes moves and preserves unrelated labels', {skip: !process.env.FIXTURE_ISSUE}, async () => {
  const created = JSON.parse(execFileSync('kata', ['create', 'Independent lane fixture', '--json'], {encoding:'utf8'})).issue;
  const ref = `example-project#${created.short_id}`;
  const run = async (_exec, args) => JSON.parse(execFileSync('kata', args.includes('--') ? [...args.slice(0,args.indexOf('--')), '--json', ...args.slice(args.indexOf('--'))] : [...args, '--json'], {encoding: 'utf8'}));
  await run(null, ['label','add',ref,'bug']);
  await run(null, ['label','add',ref,'needs-triage']);
  const moved = await moveLane(run, null, {}, ref, 'needs-triage', 'waiting');
  assert.equal(moved.error, null);
  assert.equal(moved.refreshError, null);
  assert.deepEqual(moved.issue.labels.sort(), ['bug', 'waiting']);
  const cleared = await moveLane(run, null, {}, ref, 'waiting', NO_LANE);
  assert.equal(cleared.error, null);
  assert.deepEqual(cleared.issue.labels, ['bug']);
  const back = await moveLane(run, null, {}, ref, NO_LANE, 'needs-triage');
  assert.equal(back.error, null);
  assert.deepEqual(back.issue.labels.sort(), ['bug', 'needs-triage']);
  const shared = lanesFor({metadata:{'tern.lanes':{labels:['needs-triage', '.review']}}});
  assert.equal(shared.error, null);
  const review = await moveLane(run, null, {}, ref, 'needs-triage', '.review', shared.labels);
  assert.equal(review.error, null);
  assert.deepEqual(review.issue.labels.sort(), ['.review', 'bug']);
  const dashLanes = ['.review', '-later'];
  const later = await moveLane(run, null, {}, ref, '.review', '-later', dashLanes);
  assert.equal(later.error, null);
  assert.deepEqual(later.issue.labels.sort(), ['-later', 'bug']);
  const remove = await moveLane(run, null, {}, ref, '-later', NO_LANE, dashLanes);
  assert.equal(remove.error, null);
  assert.deepEqual(remove.issue.labels, ['bug']);
});

test('fixture CLI removes a dash-leading lane', {skip: !process.env.FIXTURE_ISSUE}, async () => {
  const created = JSON.parse(execFileSync('kata', ['create','Independent dash removal fixture','--json'], {encoding:'utf8'})).issue;
  const ref = `example-project#${created.short_id}`;
  execFileSync('kata',['label','add','--json','--',ref,'-later'],{encoding:'utf8'});
  const run = async (_exec,args) => JSON.parse(execFileSync('kata',args.includes('--') ? [...args.slice(0,args.indexOf('--')),'--json',...args.slice(args.indexOf('--'))] : [...args,'--json'],{encoding:'utf8'}));
  const result = await moveLane(run,null,{},ref,'-later',NO_LANE,['-later']);
  assert.equal(result.error,null);
  assert.deepEqual(result.issue.labels,[]);
});


test('partial write with failed refresh has unknown labels and can recover', async () => {
  let labels = ['needs-triage'], failRemove = true, failRefresh = true, shows = 0;
  const run = async (_exec, args) => {
    if (args[0] === 'show') {
      if (++shows === 2 && failRefresh) throw new Error('refresh failed');
      return {issue:{status:'open',labels:[...labels]}};
    }
    if (args[1] === 'rm' && failRemove) throw new Error('remove failed');
    labels = args[1] === 'add' ? [...labels,args.at(-1)] : labels.filter(x => x !== args.at(-1));
  };
  const first = await moveLane(run,null,{},'p#a','needs-triage','waiting');
  assert.match(first.error.message,/remove failed/);
  assert.match(first.refreshError.message,/refresh failed/);
  assert.equal(first.issue,null);
  assert.deepEqual(labels,['needs-triage','waiting']);
  failRemove = false; failRefresh = false;
  const retry = await moveLane(run,null,{},'p#a','needs-triage','waiting');
  assert.equal(retry.error,null); assert.equal(retry.refreshError,null);
  assert.deepEqual(retry.issue.labels,['waiting']);
});
