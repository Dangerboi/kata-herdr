import test from 'node:test';
import assert from 'node:assert/strict';
import { inboxProjectIds, localDay, members, groupIssues } from '../mods/kata-herdr/lib/collections.js';
import { apply, readViews, saveView, deleteView } from '../mods/kata-herdr/lib/filters.js';
import { readCollection } from '../mods/kata-herdr/lib/collections.js';

const day = '2030-12-01';
const ids = inboxProjectIds([{ id: 1, metadata: { role: 'inbox' }, active: true }, { id: 2, metadata: { role: 'inbox' }, active: false }, { id: 3, metadata: {} }]);
const issue = (extra = {}) => ({ uid: 'u1', project_id: 1, project_uid: 'p1', project_name: 'app', short_id: 'same', qualified_id: 'app#same', status: 'open', metadata: {}, updated_at: '2030-01-01T00:00:00Z', ...extra });
const filters = { status: '', owner: '', labels: [] };
const view = { name: 'My work', base: { view: 'project', projectUid: 'p1' }, filters, text: 'hello' };

test('membership covers all fixed collections and project identity', () => {
  assert.equal(members({ view: 'inbox' }, issue(), ids, day), true);
  assert.equal(members({ view: 'inbox' }, issue({ project_id: 2 }), ids, day), false);
  assert.equal(members({ view: 'today' }, issue({ deadline_on_date: day }), ids, day), true);
  assert.equal(members({ view: 'today' }, issue({ scheduled_on_date: '2030-11-30' }), ids, day), true);
  assert.equal(members({ view: 'upcoming' }, issue({ scheduled_on_date: '2030-12-02' }), ids, day), true);
  assert.equal(members({ view: 'upcoming' }, issue({ scheduled_on_date: day }), ids, day), false);
  assert.equal(members({ view: 'upcoming' }, issue({ metadata: {scheduled_on:'2030-12-01T01:00:00Z'}, scheduled_on_date:day }), ids, day), false);
  assert.equal(members({ view: 'deadlines' }, issue({ deadline_on_date: '2031-01-01' }), ids, day), true);
  assert.equal(members({ view: 'logbook' }, issue({ status: 'closed' }), ids, day), true);
  assert.equal(members({ view: 'project', projectUid: 'p2' }, issue(), ids, day), false);
});

test('projected planning dates stay calendar days while closed instants use local time', () => {
  assert.equal(localDay(new Date(2030, 11, 1, 0, 30)), '2030-12-01');
});

test('grouping sorts by project name and preserves separate projects and issue identities', () => {
  const rows = ['tern', 'app 2', 'tern-kata', 'app', 'app'].map((name, i) => issue({ uid: `u${i}`, project_uid: `p${i}`, project_name: name }));
  const groups = groupIssues({ view: 'all-open' }, rows, day);
  assert.deepEqual(groups.map(g => g.title), ['app', 'app', 'app 2', 'tern', 'tern-kata']);
  assert.equal(new Set(groups.map(g => g.id)).size, 5);
  assert.equal(new Set(groups.flatMap(g => g.issues.map(i => i.uid))).size, 5);
  assert.deepEqual(groupIssues({ view: 'today' }, [issue({ uid: 'a', scheduled_on_date: day }), issue({ uid: 'b', deadline_on_date: '2030-11-30' })], day).map(g => g.title), ['Overdue', 'Today']);
  assert.deepEqual(groupIssues({ view: 'deadlines' }, [issue({ uid: 'a', deadline_on_date: '2030-11-30' }), issue({ uid: 'b', deadline_on_date: '2030-11-29' })], day)[0].issues.map(i => i.uid), ['b', 'a']);
  const closed = new Date(2030, 11, 1, 0, 30).toISOString();
  assert.equal(groupIssues({ view:'logbook' }, [issue({status:'closed', closed_at:closed})], day)[0].title, '2030-12-01');
});

test('filters use AND labels, actor and qualified ref', () => {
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
  const readAll = async args => { calls.push(args); return args.includes('--project=other') ? rows.filter(row => row.project_uid === 'p2').map(({project_name, ...row}) => row) : rows; };
  const opts = { readAll, projects, filters: { status: '', owner: '@me', labels: ['bug'] }, actor: 'alice', today: day };
  const inbox = await readCollection({ ...opts, collection: {view:'inbox'} });
  assert.deepEqual(calls[0], ['list', '--all', '--status', 'open']);
  assert.deepEqual(inbox.issues.map(i => i.uid), ['u1']);
  const project = await readCollection({ ...opts, collection: { view: 'project', projectUid: 'p2' } });
  assert.deepEqual(calls[1], ['list', '--project=other', '--status', 'all']);
  assert.deepEqual(project.issues.map(i => i.uid), ['u2']);
  assert.equal(project.groups[0].issues[0].project_name, 'other');
  assert.equal((await readCollection({ ...opts, collection: { view: 'project', projectUid: 'p3' } })).issues.length, 0);
  assert.equal(calls.length, 2);
  await readCollection({ ...opts, collection: {view:'logbook'} });
  assert.deepEqual(calls[2], ['list', '--all', '--status', 'closed']);
  const countRows = [issue({uid:'a', owner:'alice'}), issue({uid:'b', owner:'bob'})];
  const counted = await readCollection({...opts, readAll:async () => countRows, collection:{view:'all-open'}, filters:{...filters, owner:'alice'}});
  assert.equal(counted.total, 2); assert.deepEqual(counted.issues.map(i => i.uid), ['a']);
  const folderCalls = [];
  const empty = await readCollection({...opts, readAll:async query => {folderCalls.push(query); return [];}, collection:{view:'folder'}, filters});
  assert.deepEqual(folderCalls, [['list','--status','all']]); assert.deepEqual(empty.issues, []);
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
  assert.deepEqual(readViews({version:1, views:[view, {name:'bad'}, {...view, name:'MY WORK'}]}).views, [view]);
  assert.throws(() => readViews({version:2, views:[view]}), /Unsupported/);
  const invalid = {name:'bad'};
  assert.deepEqual(saveView({version:1, views:[invalid, view]}, {...view, name:'New'}, 'My work').views, [invalid, {...view, name:'New'}]);
  state = saveView(state, { ...view, name: 'Renamed' }, 'My work');
  assert.deepEqual(deleteView(state, 'renamed'), { version: 1, views: [] });
});

test('owner-filtered Project excludes an oversized unrelated issue after transport cap', async () => {
  const {listAll} = await import('../mods/kata-herdr/lib/kata.js');
  const calls = [], page = {limit:1};
  const exec = async (_command, args) => {
    calls.push(args);
    if (!args.includes('--owner=alice')) return {code:0, stdout:'x'.repeat(8388608)};
    const cursor = args.includes('--cursor');
    return {code:0, stdout:JSON.stringify({kata_api_version:1, issues:[issue({uid:cursor?'second':'first',owner:'alice',title:'Match'})], complete:cursor, ...(!cursor && {next_cursor:'next'})})};
  };
  const result = await readCollection({readAll:query => listAll(exec, {}, query, page), projects:[{uid:'p1',name:'app'}], collection:{view:'project',projectUid:'p1'}, filters:{...filters,owner:'@me'}, actor:'alice', today:day});
  assert.deepEqual(result.issues.map(i => i.uid), ['first','second']);
  assert.equal(result.total,null); assert.equal(calls.length,3); assert.ok(calls[2].includes('--cursor'));
});

test('cap fallback is bounded to useful Project or folder filters and preserves failures', async () => {
  const limit = {kind:'other',limit:true,message:'oversized'}, calls = [];
  const opts = {projects:[{uid:'p1',name:'app'}], collection:{view:'folder'}, filters:{...filters,status:'closed'}, today:day};
  const result = await readCollection({...opts, readAll:async query => { calls.push(query); if (calls.length === 1) throw limit; return [issue({status:'closed'})]; }});
  assert.deepEqual(calls, [['list','--status','all'], ['list','--status','closed']]);
  assert.equal(result.total,null); assert.equal(result.issues.length,1);
  for (const override of [{collection:{view:'all-open'}, filters:{...filters,status:'open'}}, {filters}, {filters:{...filters,owner:'@me'}, actor:''}]) {
    let count = 0;
    await assert.rejects(readCollection({...opts,...override,readAll:async()=>{count++; throw limit;}}), error => error === limit);
    assert.equal(count,1);
  }
  const other = {kind:'other',message:'offline'};
  await assert.rejects(readCollection({...opts,readAll:async()=>{throw other;}}), error => error === other);
  let count = 0;
  await assert.rejects(readCollection({...opts,readAll:async()=>{count++; throw limit;}}), error => error === limit);
  assert.equal(count,2);
});

test('fixed Collections retry capped cross-project reads with the resolved owner and preserve membership', async () => {
  const {listAll} = await import('../mods/kata-herdr/lib/kata.js');
  const projects = [{id:1,uid:'p1',name:'app',metadata:{role:'inbox'}},{id:2,uid:'p2',name:'other'}];
  const rows = [issue({uid:'match',owner:'alice',labels:['bug'],title:'Find',scheduled_on_date:day,deadline_on_date:day,closed_at:'2030-12-01T12:00:00Z'}), issue({uid:'other',project_id:2,project_uid:'p2',owner:'alice',labels:[],title:'Other',scheduled_on_date:'2030-12-02'})];
  for (const [view, expected] of [['all-open',['match']],['inbox',['match']],['today',['match']],['upcoming',[]],['deadlines',['match']],['logbook',['match']]]) {
    const calls = [];
    const readAll = query => listAll(async (_cmd,args) => {
      calls.push(args);
      if (!args.includes('--owner=alice')) return {code:0,stdout:'x'.repeat(8388608)};
      return {code:0,stdout:JSON.stringify({kata_api_version:1,issues:rows.map(row => ({...row,status:view === 'logbook' ? 'closed' : 'open'})),complete:true})};
    }, {}, query, {limit:1});
    const result = await readCollection({readAll,projects,collection:{view},filters:{status:'',owner:'@me',labels:['bug']},text:'find',actor:'alice',today:day});
    assert.deepEqual(result.issues.map(i=>i.uid),expected,view); assert.equal(result.total,null);
    assert.equal(calls.length,2); assert.ok(calls[1].includes('--all')); assert.equal(calls[1][calls[1].indexOf('--status')+1],view === 'logbook' ? 'closed' : 'open');
  }
});

test('cap fallback uses only labels whose CLI encoding and case preserve the filter', async () => {
  const calls = [];
  const opts = {projects:[],collection:{view:'all-open'},filters:{status:'',owner:'',labels:['bug','Bug','a,b','has"quote']},today:day};
  const result = await readCollection({...opts,readAll:async query => {calls.push(query); if (calls.length===1) throw {limit:true}; return [issue({labels:['bug','Bug','a,b','has"quote']})];}});
  assert.deepEqual(calls[1],['list','--all','--status','open','--label=bug']); assert.equal(result.issues.length,1); assert.equal(result.total,null);
  let count=0;
  await assert.rejects(readCollection({...opts,filters:{...opts.filters,labels:['Bug','a,b']},readAll:async()=>{count++;throw {limit:true};}}));
  assert.equal(count,1);
});
