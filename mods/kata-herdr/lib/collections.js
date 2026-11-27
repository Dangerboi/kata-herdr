// Pure collection rules. Inputs are Kata list rows; dated rows must first be
// enriched with localPlanningDates using `show <qualified_id> --planning-dates`.
export const FIXED = Object.freeze([
  { view: 'inbox', title: 'Inbox' }, { view: 'today', title: 'Today' },
  { view: 'upcoming', title: 'Upcoming' }, { view: 'deadlines', title: 'Deadlines' },
  { view: 'all-open', title: 'All Open' }, { view: 'logbook', title: 'Logbook' },
]);

export function localDay(value, timeZone) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error('Invalid instant');
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  const part = name => parts.find(p => p.type === name).value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

// Kata's list projections use the issue's timezone, not the pane's timezone.
// Preserve a missing date, and reject an incomplete planning response rather
// than quietly classifying with the wrong calendar.
export function localPlanningDates(issue, planning, timeZone) {
  const result = { ...issue };
  for (const field of ['scheduled_on', 'deadline_on']) {
    const present = issue.metadata?.[field] != null;
    const entry = planning?.[field];
    if (present && (!entry || typeof entry.instant !== 'string')) throw new Error(`Missing ${field} instant`);
    result[`${field}_date`] = present ? localDay(entry.instant, timeZone) : null;
  }
  return result;
}

export function inboxProjectIds(projects) {
  return new Set(projects.filter(p => p.active !== false && p.metadata?.role === 'inbox').map(p => p.id));
}

export function members(def, issue, inboxProjects, today) {
  const view = typeof def === 'string' ? def : def.view;
  if (view === 'project') return issue.project_uid === def.projectUid;
  if (view === 'logbook') return issue.status === 'closed';
  if (issue.status !== 'open') return false;
  const scheduled = issue.scheduled_on_date;
  const deadline = issue.deadline_on_date;
  switch (view) {
    case 'inbox': return inboxProjects.has(issue.project_id);
    case 'today': return !!((scheduled && scheduled <= today) || (deadline && deadline <= today));
    case 'upcoming': return !!scheduled && scheduled > today;
    case 'deadlines': return !!deadline;
    case 'all-open': return true;
    default: throw new Error(`Unknown collection: ${view}`);
  }
}

export function groupOf(def, issue, today, timeZone) {
  const view = typeof def === 'string' ? def : def.view;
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
      const day = localDay(issue.closed_at, timeZone);
      return { id: day, title: day };
    }
    case 'all-open': {
      if (!issue.project_uid) throw new Error('Project UID required for grouping');
      return { id: JSON.stringify([issue.project_name, issue.project_uid]), title: issue.project_name };
    }
    case 'inbox': case 'project': return { id: view, title: typeof def === 'string' ? (FIXED.find(x => x.view === view)?.title ?? '') : (def.title ?? '') };
    default: throw new Error(`Unknown collection: ${view}`);
  }
}

const cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0;
export function groupIssues(def, issues, inboxProjects, today, timeZone) {
  const view = typeof def === 'string' ? def : def.view;
  const groups = new Map();
  for (const issue of issues) {
    if (!members(def, issue, inboxProjects, today)) continue;
    const group = groupOf(def, issue, today, timeZone);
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
