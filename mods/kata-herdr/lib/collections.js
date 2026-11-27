import { apply } from './filters.js';
// Pure collection rules. Planning dates are calendar strings from Kata list.
export const FIXED = Object.freeze([
  { view: 'inbox', title: 'Inbox' }, { view: 'today', title: 'Today' },
  { view: 'upcoming', title: 'Upcoming' }, { view: 'deadlines', title: 'Deadlines' },
  { view: 'all-open', title: 'All Open' }, { view: 'logbook', title: 'Logbook' },
]);

export function localDay(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error('Invalid instant');
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function inboxProjectIds(projects) {
  return new Set(projects.filter(p => p.active !== false && p.metadata?.role === 'inbox').map(p => p.id));
}

// Status is already chosen by readCollection's read, so membership checks only Project and dates.
export function members(def, issue, inboxProjects, today) {
  const scheduled = issue.scheduled_on_date;
  const deadline = issue.deadline_on_date;
  switch (def.view) {
    case 'folder': case 'all-open': case 'logbook': return true;
    case 'project': return issue.project_uid === def.projectUid;
    case 'inbox': return inboxProjects.has(issue.project_id);
    case 'today': return !!((scheduled && scheduled <= today) || (deadline && deadline <= today));
    case 'upcoming': return !!scheduled && scheduled > today;
    case 'deadlines': return !!deadline;
    default: throw new Error(`Unknown collection: ${def.view}`);
  }
}

export function groupOf(def, issue, today) {
  const view = def.view;
  const scheduled = issue.scheduled_on_date;
  const deadline = issue.deadline_on_date;
  switch (view) {
    case 'today': return (scheduled && scheduled < today) || (deadline && deadline < today)
      ? { id: '0-overdue', title: 'Overdue' } : { id: '1-today', title: 'Today' };
    case 'upcoming': return { id: scheduled, title: scheduled };
    case 'deadlines': return deadline < today ? { id: '0-overdue', title: 'Overdue' }
      : deadline === today ? { id: '1-today', title: 'Today' } : { id: deadline, title: deadline };
    case 'logbook': {
      if (!issue.closed_at) return null;
      const day = localDay(issue.closed_at);
      return { id: day, title: day };
    }
    case 'all-open': {
      if (!issue.project_uid) throw new Error('Project UID required for grouping');
      return { id: JSON.stringify([issue.project_name, issue.project_uid]), title: issue.project_name };
    }
    case 'inbox': case 'project': case 'folder': return { id: view, title: '' };
    default: throw new Error(`Unknown collection: ${view}`);
  }
}

export const cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0;
export function groupIssues(def, issues, today) {
  const view = def.view;
  const groups = new Map();
  for (const issue of issues) {
    const group = groupOf(def, issue, today);
    if (!group) continue;
    if (!groups.has(group.id)) groups.set(group.id, { ...group, issues: [] });
    groups.get(group.id).issues.push(issue);
  }
  const result = [...groups.values()];
  for (const group of result) group.issues.sort((a, b) =>
    (view === 'deadlines' && (group.id === '0-overdue' || group.id === '1-today') ? cmp(a.deadline_on_date, b.deadline_on_date) : 0)
    || cmp(b.updated_at ?? '', a.updated_at ?? '') || cmp(a.uid ?? '', b.uid ?? ''));
  return result.sort((a, b) => view === 'logbook' ? cmp(b.id, a.id)
    : view === 'all-open' ? cmp(a.title, b.title) || cmp(a.id, b.id) : cmp(a.id, b.id));
}

export function statusValues(base) {
  return base?.view === 'folder' || base?.view === 'project' ? ['', 'open', 'closed'] : ['', base?.view === 'logbook' ? 'closed' : 'open'];
}
export function activeProject(projects, uid) {
  return projects.find(p => p.uid === uid && p.active !== false) ?? null;
}
export async function readCollection({readAll, projects, collection, filters, text = '', actor = '', today}) {
  const view = collection.view;
  const project = view === 'project' ? activeProject(projects, collection.projectUid) : null;
  if (view === 'project' && !project) return {project: null, issues: [], groups: [], total: 0};
  const status = view === 'project' || view === 'folder' ? 'all' : view === 'logbook' ? 'closed' : 'open';
  const query = ['list', ...(project ? [`--project=${project.name}`] : view === 'folder' ? [] : ['--all']), '--status', status];
  let rows, totalKnown = true;
  try { rows = await readAll(query); }
  catch (error) {
    const owner = filters.owner === '@me' ? actor : filters.owner;
    const scoped = view === 'folder' || view === 'project';
    // Kata lowercases label filters and its CLI parses them as CSV. Only push
    // values unchanged by both operations; all labels are still checked locally.
    const labels = filters.labels.filter(label => /^[a-z0-9._:/-]+$/.test(label));
    if (!error?.limit || (!owner && !labels.length && !(scoped && filters.status))) throw error;
    const narrowed = [...query];
    if (scoped && filters.status) narrowed[narrowed.indexOf('--status') + 1] = filters.status;
    if (owner) narrowed.push(`--owner=${owner}`);
    for (const label of labels) narrowed.push(`--label=${label}`);
    rows = await readAll(narrowed); totalKnown = false;
  }
  const inbox = inboxProjectIds(projects);
  const memberRows = rows.map(row => project ? {...row, project_name: project.name} : row).filter(row => members(collection, row, inbox, today));
  const issues = apply(memberRows, filters, text, actor);
  return {project, issues, groups: groupIssues(collection, issues, today), total: totalKnown ? memberRows.length : null};
}
