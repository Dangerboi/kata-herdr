import { FIXED, groupIssues, inboxProjectIds, members } from './collections.js';
import { apply, toArgs, validateFilters } from './filters.js';

// Resolve a UID against the fresh catalog before any project-scoped read or
// create. Never fall back to the bound project when a saved project is gone.
export function activeProject(projects, uid) {
  return projects.find(p => p.uid === uid && p.active !== false) ?? null;
}

// readAll(args) is injected: it must paginate with the same args, adding
// --sort created, --limit and --cursor, and return all list issue rows.
export async function readCollection({ readAll, projects, collection, filters, text = '', actor = '', today, timeZone }) {
  const f = validateFilters(filters);
  const view = typeof collection === 'string' ? collection : collection.view;
  const project = view === 'project' ? activeProject(projects, collection.projectUid) : null;
  if (view === 'project' && !project) return { project: null, issues: [], groups: [], total: 0 };
  if (view !== 'project' && !FIXED.some(item => item.view === view)) throw new Error('Unknown collection');
  const status = view === 'project' ? (f.status || 'all') : view === 'logbook' ? 'closed' : 'open';
  const args = ['list', ...(project ? [`--project=${project.name}`] : ['--all']), '--status', status,
    ...toArgs({ ...f, status: '' }, actor)];
  const rows = await readAll(args);
  // A project-scoped list omits project_name; the catalog is authoritative.
  const inbox = inboxProjectIds(projects);
  const membersOnly = rows.map(row => project ? { ...row, project_name: project.name } : row)
    .filter(row => members(collection, row, inbox, today));
  const issues = apply(membersOnly, f, text, actor);
  return { project, issues, groups: groupIssues(collection, issues, inbox, today, timeZone), total: membersOnly.length };
}
