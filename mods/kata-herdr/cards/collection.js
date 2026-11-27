// The Filter card (F) and the saved-view card (new, rename, edit, delete). Same contract as
// cards/index.js: new Card(props, cx) in init, invalid(), values(), render(status, t, h), release().
//   filter: props {card: 'filter', filters, text}               values() {filters, text}
//   view:   props {card: 'view', previous?, base, folderProject?, filters, text, names, projects}
//           values() {previousName, view}; h.delete(cx) runs after Ctrl+D is pressed twice.
// The runtime writes shared('kata-herdr.views') with saveView/deleteView; nothing here writes.
import { Form, field, segmented } from './form.js';
import { splitLabels } from './copy.js';
import { FIXED, statusValues } from '../lib/collections.js';
import { cleanString, validateFilters, validateView } from '../lib/filters.js';

export const STATUSES = [{value: '', label: 'Any'}, {value: 'open', label: 'Open'}, {value: 'closed', label: 'Closed'}];
export const NAME_MAX = 64;
/** Characters as a person counts them (a CJK character or an emoji is one), the unit validateView limits. */
const length = text => [...text].length;
const EMPTY = {status: '', owner: '', labels: []};

/** Status, owner, labels and search: the fields both cards share. */
class FilterFields extends Form {
  constructor(props, cx, submits = true) {
    super(props, cx);
    const f = {...EMPTY, ...(this.props.filters || {})};
    this.status = f.status || '';
    this.clampStatus(this.props.base);
    this.text('owner', {placeholder: 'Anyone (type a name or @me)', value: f.owner || '', submits}, cx);
    this.text('labels', {placeholder: 'Any label', value: (f.labels || []).join(', '), submits}, cx);
    this.text('search', {placeholder: 'No search', value: this.props.text || '', submits}, cx);
  }
  clampStatus(base) { if (!statusValues(base).includes(this.status)) this.status = ''; }
  filters() { return {status: this.status, owner: this.value('owner').trim(), labels: splitLabels(this.value('labels'))}; }
  search() { return this.value('search').trim(); }
  filterInvalid() {
    try { validateFilters(this.filters()); } catch { return 'Remove control characters from Owner or Labels.'; }
    return cleanString(this.search()) ? null : 'Remove control characters from Search.';
  }
  filterFields(t, id, tab, base) {
    const values = statusValues(base), fixed = FIXED.find(f => f.view === base?.view);
    return [
      field(t, 'Status', segmented(`${id}-status`, STATUSES.filter(s => values.includes(s.value)), this.status, t, tab, v => { this.status = v; }),
        fixed ? (base.view === 'logbook' ? 'Logbook shows closed Issues only.' : `${fixed.title} shows open Issues only.`) : ''),
      field(t, 'Owner', this.input('owner', t, tab + 3), '@me means you.'),
      field(t, 'Labels', this.input('labels', t, tab + 4), 'Comma-separated; every one must match.'),
      field(t, 'Search', this.input('search', t, tab + 5), 'Matches title, body or #id.'),
    ];
  }
}

export class FilterCard extends FilterFields {
  constructor(props, cx) { super(props, cx); this.kind = 'filter'; this.focusFirst(cx, 'owner'); }
  values() { return {filters: this.filters(), text: this.search()}; }
  invalid() { return this.filterInvalid(); }
  render(status, t, h) {
    return this.frame({t, h, status, title: 'Filter', primary: 'Apply', hint: 'Ctrl+S applies · Esc cancels',
      fields: this.filterFields(t, 'kata-filter', 1, this.props.base)});
  }
}

export class ViewCard extends FilterFields {
  constructor(props, cx) {
    const previous = props?.previous || null;
    super(previous ? {...props, filters: previous.filters, text: previous.text} : props, cx);
    this.kind = 'view';
    this.previous = previous;
    // {view: 'folder'} is runtime-only: a view saves the folder's resolved Project, or All Open when none is known.
    const base = previous?.base || this.props.base || {view: 'all-open'}, folder = this.props.folderProject;
    this.base = base.view !== 'folder' ? {...base} : folder?.uid ? {view: 'project', projectUid: folder.uid} : {view: 'all-open'};
    // The Project the card opened with stays a Base choice while the user tries fixed ones.
    this.projectBase = this.base.view === 'project' ? {...this.base} : null;
    this.clampStatus(this.base);
    this.confirming = false;
    this.text('name', {placeholder: 'Name', value: previous?.name || '', submits: true}, cx);
    this.focusFirst(cx, 'name');
  }
  name() { return this.value('name').trim(); }
  baseOptions() {
    const options = FIXED.map(f => ({value: f.view, label: f.title}));
    if (this.projectBase) {
      const project = (this.props.projects || []).find(p => p.uid === this.projectBase.projectUid);
      options.unshift({value: 'project', label: project?.name || '(Project gone)'});
    }
    return options;
  }
  pickBase(value) { this.base = value === 'project' ? {...this.projectBase} : {view: value}; this.clampStatus(this.base); }
  view() {
    const base = this.base.view === 'project' ? {view: 'project', projectUid: this.base.projectUid} : {view: this.base.view};
    return {name: this.name(), base, filters: this.filters(), text: this.search()};
  }
  values() { return {previousName: this.previous?.name ?? null, view: this.view()}; }
  invalid() {
    const name = this.name(), lower = name.toLowerCase();
    if (!name) return 'Give the view a name.';
    if (length(name) > NAME_MAX) return `Keep the name to ${NAME_MAX} characters.`;
    if (FIXED.some(f => f.title.toLowerCase() === lower || f.view === lower)) return `"${name}" is a built-in Collection.`;
    const previous = this.previous?.name.toLowerCase();
    if ((this.props.names || []).some(n => n.toLowerCase() === lower && n.toLowerCase() !== previous)) return `A view named "${name}" already exists.`;
    const filters = this.filterInvalid(); if (filters) return filters;
    try { validateView(this.view()); } catch (error) { return `${error.message}.`; }
    return null;
  }
  key(event, cx) {
    const key = event.keystroke;
    if (this.previous && (key === 'ctrl-d' || key === 'cmd-d')) {
      cx.stop_propagation();
      if (this.confirming) { this.confirming = false; this.h?.delete?.(cx); } else { this.confirming = true; cx.notify(); }
      return;
    }
    if (this.confirming && key !== 'escape') { this.confirming = false; cx.notify(); }
    super.key(event, cx);
  }
  render(status, t, h) {
    const n = length(this.name());
    return this.frame({t, h, status, title: this.previous ? 'Edit view' : 'Save view', ref: this.previous?.name || '',
      primary: 'Save', hint: this.previous ? 'Ctrl+S saves · Ctrl+D deletes · Esc cancels' : 'Ctrl+S saves · Esc cancels',
      notice: this.confirming ? `Press Ctrl+D again to delete "${this.previous.name}".` : '',
      fields: [
        field(t, 'Name', this.input('name', t, 1), 'Shown under Views in the Menu.', n ? {text: `${n}/${NAME_MAX}`, ok: n <= NAME_MAX} : null),
        field(t, 'Base', segmented('kata-view-base', this.baseOptions(), this.base.view, t, 2, v => this.pickBase(v)),
          this.base.view !== 'project' ? '' : (this.props.projects || []).some(p => p.uid === this.base.projectUid)
            ? 'The view opens nothing if its Project is gone.' : 'This Project is gone. Pick another Base, or Ctrl+D to delete.'),
        ...this.filterFields(t, 'kata-view', 10, this.base),
      ]});
  }
}
