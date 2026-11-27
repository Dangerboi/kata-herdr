import { FIXED } from './collections.js';

export const VIEWS_KEY = 'kata-herdr.views';
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const exact = (value, keys) => object(value) && Object.keys(value).every(k => keys.includes(k));
const cleanString = value => typeof value === 'string' && !/[\u0000-\u001f\u007f-\u009f]/u.test(value);

export function validateFilters(filters) {
  if (!exact(filters, ['status', 'owner', 'labels']) ||
      !['', 'open', 'closed'].includes(filters.status) || !cleanString(filters.owner) ||
      !Array.isArray(filters.labels) || filters.labels.some(label => !cleanString(label) || !label.trim()) ||
      new Set(filters.labels).size !== filters.labels.length) throw new Error('Invalid filters');
  return { status: filters.status, owner: filters.owner, labels: [...filters.labels] };
}

export function apply(issues, filters, text = '', actor = '') {
  const f = validateFilters(filters);
  if (!cleanString(text)) throw new Error('Invalid search text');
  if (f.owner === '@me' && !actor) throw new Error('Actor required for @me');
  const owner = f.owner === '@me' ? actor : f.owner;
  const query = text.toLowerCase();
  return issues.filter(issue => (!f.status || issue.status === f.status) &&
    (!owner || issue.owner === owner) && f.labels.every(label => (issue.labels ?? []).includes(label)) &&
    (!query || [issue.title, issue.body, issue.short_id, issue.qualified_id].some(value => (value ?? '').toLowerCase().includes(query))));
}

export function validateView(view) {
  if (!exact(view, ['name', 'base', 'filters', 'text']) || !cleanString(view.name) ||
      !view.name.trim() || view.name !== view.name.trim() || [...view.name].length > 64 ||
      FIXED.some(f => [f.title, f.view].some(s => s.toLowerCase() === view.name.toLowerCase())) ||
      !exact(view.base, ['view', 'projectUid']) || !cleanString(view.base.view) ||
      !cleanString(view.text)) throw new Error('Invalid saved view');
  if (view.base.view === 'project') {
    if (!cleanString(view.base.projectUid) || !view.base.projectUid.trim()) throw new Error('Project UID required');
  } else if (!FIXED.some(f => f.view === view.base.view) || 'projectUid' in view.base) throw new Error('Invalid view base');
  return { name: view.name, base: { ...view.base }, filters: validateFilters(view.filters), text: view.text };
}

// Undefined/null means the shared key has never been written. All other input,
// including a future version or malformed data, must be refused before writing.
export function readViews(value) {
  if (value == null) return { version: 1, views: [] };
  if (!exact(value, ['version', 'views']) || value.version !== 1 || !Array.isArray(value.views)) throw new Error('Unsupported or invalid saved views');
  const views = [], names = new Set();
  for (const entry of value.views) {
    try { const view = validateView(entry), name = view.name.toLowerCase(); if (!names.has(name)) { names.add(name); views.push(view); } } catch { /* Skip invalid records in a supported envelope. */ }
  }
  return { version: 1, views };
}

export function saveView(value, view, previousName = null) {
  const state = readViews(value);
  const next = validateView(view);
  const old = previousName == null ? -1 : state.views.findIndex(v => v.name.toLowerCase() === previousName.toLowerCase());
  if (previousName != null && old < 0) throw new Error('Saved view not found');
  if (state.views.some((v, i) => i !== old && v.name.toLowerCase() === next.name.toLowerCase())) throw new Error('Duplicate saved view');
  const records = value == null ? [] : [...value.views];
  if (old < 0) records.push(next);
  else {
    const index = records.findIndex(record => { try { return validateView(record).name.toLowerCase() === previousName.toLowerCase(); } catch { return false; } });
    records[index] = next;
  }
  return {version: 1, views: records};
}

export function deleteView(value, name) {
  const state = readViews(value);
  if (!state.views.some(v => v.name.toLowerCase() === name.toLowerCase())) throw new Error('Saved view not found');
  const records = [...value.views];
  const index = records.findIndex(record => { try { return validateView(record).name.toLowerCase() === name.toLowerCase(); } catch { return false; } });
  records.splice(index, 1);
  return {version: 1, views: records};
}
