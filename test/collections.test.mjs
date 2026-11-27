import test from 'node:test';
import assert from 'node:assert/strict';
import { FIXED, inboxProjectIds, localDay, members, groupIssues } from '../mods/kata-herdr/lib/collections.js';
import { apply, readViews, saveView, deleteView } from '../mods/kata-herdr/lib/filters.js';
import { activeProject, readCollection } from '../mods/kata-herdr/lib/collections.js';

const day = '2030-12-01';
const ids = inboxProjectIds([{ id: 1, metadata: { role: 'inbox' }, active: true }, { id: 2, metadata: { role: 'inbox' }, active: false }, { id: 3, metadata: {} }]);
const issue = (extra = {}) => ({ uid: 'u1', project_id: 1, project_uid: 'p1', project_name: 'app', short_id: 'same', qualified_id: 'app#same', status: 'open', metadata: {}, updated_at: '2030-01-01T00:00:00Z', ...extra });
const filters = { status: '', owner: '', labels: [] };
const view = { name: 'My work', base: { view: 'project', projectUid: 'p1' }, filters, text: 'hello' };

test('membership covers all fixed collections and project identity', () => {
  assert.deepEqual(FIXED.map(f => f.view), ['inbox', 'today', 'upcoming', 'deadlines', 'all-open', 'logbook']);
  assert.equal(members('inbox', issue(), ids, day), true);
  assert.equal(members('inbox', issue({ project_id: 2 }), ids, day), false);
  assert.equal(members('today', issue({ deadline_on_date: day }), ids, day), true);
  assert.equal(members('today', issue({ scheduled_on_date: '2030-11-30' }), ids, day), true);
  assert.equal(members('upcoming', issue({ scheduled_on_date: '2030-12-02' }), ids, day), true);
  assert.equal(members('upcoming', issue({ scheduled_on_date: day }), ids, day), false);
  assert.equal(members('deadlines', issue({ deadline_on_date: '2031-01-01' }), ids, day), true);
  assert.equal(members('logbook', issue({ status: 'closed' }), ids, day), true);
  assert.equal(members('all-open', issue({ status: 'closed' }), ids, day), false);
  assert.equal(members({ view: 'project', projectUid: 'p2' }, issue(), ids, day), false);
});

test('projected planning dates stay calendar days while closed instants use local time', () => {
  const raw = issue({ metadata: { scheduled_on: '2030-12-01T01:00:00Z' }, scheduled_on_date: day });
  assert.equal(members('upcoming', raw, ids, '2030-11-30'), true);
  assert.equal(localDay('2026-03-08T09:30:00Z', 'America/Los_Angeles'), '2026-03-08');
  assert.equal(localDay('2026-11-01T08:30:00Z', 'America/Los_Angeles'), '2026-11-01');
  assert.equal(groupIssues('logbook', [issue({ status: 'closed', closed_at: '2030-12-01T01:00:00Z' })], day, 'America/Los_Angeles')[0].title, '2030-11-30');
});

test('grouping sorts by project name and preserves separate projects and issue identities', () => {
  const rows = ['tern', 'app 2', 'tern-kata', 'app', 'app'].map((name, i) => issue({ uid: `u${i}`, project_uid: `p${i}`, project_name: name }));
  const groups = groupIssues('all-open', rows, day, 'UTC');
  assert.deepEqual(groups.map(g => g.title), ['app', 'app', 'app 2', 'tern', 'tern-kata']);
  assert.equal(new Set(groups.map(g => g.id)).size, 5);
  assert.equal(new Set(groups.flatMap(g => g.issues.map(i => i.uid))).size, 5);
  assert.deepEqual(groupIssues('today', [issue({ uid: 'a', scheduled_on_date: day }), issue({ uid: 'b', deadline_on_date: '2030-11-30' })], day, 'UTC').map(g => g.title), ['Overdue', 'Today']);
  assert.deepEqual(groupIssues('deadlines', [issue({ uid: 'a', deadline_on_date: '2030-11-30' }), issue({ uid: 'b', deadline_on_date: '2030-11-29' })], day, 'UTC')[0].issues.map(i => i.uid), ['b', 'a']);
});

test('filters use AND labels, actor and qualified ref; args are separate argv', () => {
  const f = { status: 'open', owner: '@me', labels: ['bug', 'urgent'] };
  const rows = [issue({ owner: 'alice', labels: ['bug', 'urgent'], title: 'Fix it' }), issue({ uid: 'u2', owner: 'alice', labels: ['bug'], title: 'Fix it' })];
  assert.deepEqual(apply(rows, f, 'APP#SAME', 'alice').map(i => i.uid), ['u1']);
});

test('queries use project catalog, fixed status and injectable pagination', async () => {
  // Project API fixture shape from Kata TestListProjectsRetainsInboxDesignation.
  const projects = [{ id: 1, uid: 'p1', name: 'inbox', metadata: { role: 'inbox' }, active: true },
    { id: 2, uid: 'p2', name: 'other', metadata: {}, active: true },
    { id: 3, uid: 'p3', name: 'archived', metadata: {}, active: false }];
  const rows = [issue({ labels: ['bug'], owner: 'alice', scheduled_on_date: day }), issue({ uid: 'u2', project_id: 2, project_uid: 'p2', project_name: 'other', labels: ['bug'], owner: 'alice' })];
  const calls = [];
  const readAll = async args => { calls.push(args); return rows; };
  const opts = { readAll, projects, filters: { status: '', owner: '@me', labels: ['bug'] }, actor: 'alice', today: day, timeZone: 'UTC' };
  const inbox = await readCollection({ ...opts, collection: {view:'inbox'} });
  assert.deepEqual(calls[0], ['list', '--all', '--status', 'open']);
  assert.deepEqual(inbox.issues.map(i => i.uid), ['u1']);
  const project = await readCollection({ ...opts, collection: { view: 'project', projectUid: 'p2' } });
  assert.deepEqual(calls[1], ['list', '--project=other', '--status', 'all']);
  assert.deepEqual(project.issues.map(i => i.uid), ['u2']);
  assert.equal(project.groups[0].issues[0].project_name, 'other');
  assert.equal(activeProject(projects, 'p2').name, 'other');
  assert.equal(activeProject(projects, 'p3'), null);
  assert.equal((await readCollection({ ...opts, collection: { view: 'project', projectUid: 'p3' } })).issues.length, 0);
  assert.equal(calls.length, 2);
  await readCollection({ ...opts, collection: {view:'logbook'} });
  assert.deepEqual(calls[2], ['list', '--all', '--status', 'closed']);
});

test('saved views validate before every write and reject unknown schema', () => {
  let state = saveView(undefined, view);
  assert.deepEqual(readViews(state), { version: 1, views: [view] });
  assert.throws(() => saveView(state, { ...view, name: 'my WORK' }), /Duplicate/);
  assert.throws(() => saveView(state, { ...view, name: 'All Open' }), /Invalid/);
  assert.throws(() => saveView(state, { ...view, name: 'bad\nname' }), /Invalid/);
  assert.throws(() => saveView(state, { ...view, base: { view: 'project' } }), /Project UID/);
  assert.throws(() => saveView({ version: 2, views: [] }, view), /Unsupported/);
  assert.throws(() => deleteView({ version: 2, views: [] }, 'x'), /Unsupported/);
  assert.throws(() => saveView({ version: 1, views: [], extra: 1 }, view), /Unsupported/);
  assert.throws(() => saveView(state, { ...view, filters: { ...filters, status: 'bogus' } }), /Invalid/);
  state = saveView(state, { ...view, name: 'Renamed' }, 'My work');
  assert.deepEqual(deleteView(state, 'renamed'), { version: 1, views: [] });
});

test('counts include members excluded by interactive filters and preserve valid saved records', async () => {
  const rows = [issue({uid:'a', owner:'alice'}), issue({uid:'b', owner:'bob'})];
  const result = await readCollection({readAll: async () => rows, projects: [], collection: {view:'all-open'}, filters:{...filters, owner:'alice'}, today:day});
  assert.equal(result.total, 2); assert.deepEqual(result.issues.map(i => i.uid), ['a']);
  assert.deepEqual(readViews({version:1, views:[view, {name:'bad'}, {...view, name:'MY WORK'}]}).views, [view]);
  assert.throws(() => readViews({version:2, views:[view]}), /Unsupported/);
  const invalid = {name:'bad'};
  assert.deepEqual(saveView({version:1, views:[invalid, view]}, {...view, name:'New'}, 'My work').views, [invalid, {...view, name:'New'}]);
});

test('empty bound folder stays empty when other projects contain issues', async () => {
  const calls = [];
  const result = await readCollection({readAll: async query => { calls.push(query); return []; }, projects:[{uid:'other',name:'other'}], collection:{view:'folder'}, filters:{status:'',owner:'',labels:[]}, today:'2026-11-27'});
  assert.deepEqual(calls, [['list','--status','all']]);
  assert.deepEqual(result.issues, []);
  assert.equal(result.folderProject, null);
});
