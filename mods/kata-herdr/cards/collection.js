// The Filter card (F) and the saved-view card (new, rename, edit, delete). Same contract as
// cards/index.js: new Card(props, cx) in init, invalid(), values(), render(status, t, h), release().
//   filter: props {card: 'filter', filters, text}               values() {filters, text}
//   view:   props {card: 'view', previous?, base, folderProject?, filters, text, names, projects}
//           values() {previousName, view}; h.delete(cx) runs after Ctrl+D is pressed twice.
//           base is the pane's Collection as it is, {view: 'folder'} included. folderProject is the
//           Project Kata binds the folder to, whether or not it has Issues, and null only when the
//           folder is unbound. projects is the active catalog; every one is a Base choice.
//           A folder base saves as its Project; with no folderProject the card asks for a Base.
// The runtime writes shared('kata-herdr.views') with saveView/deleteView; nothing here writes.
import { div } from 'gpui-kit';
import { RadioGroup, Radio } from 'gpui-base';
import { Form, field, segmented } from './form.js';
import { splitLabels } from './copy.js';
import { FIXED, cmp, statusValues } from '../lib/collections.js';
import { cleanString, validateFilters, validateView } from '../lib/filters.js';

export const STATUSES = [{value: '', label: 'Any'}, {value: 'open', label: 'Open'}, {value: 'closed', label: 'Closed'}];
export const NAME_MAX = 64;
// The Project list: rows shown before it scrolls, and its Tab stops, which sit between Base (2–8) and the filters.
const PROJECT_ROWS = 5, PROJECT_ROW_H = 26, PROJECT_TAB = 20, PROJECT_TABS = 50;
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
    const tab = props?.card === 'view' ? PROJECT_TAB + PROJECT_TABS : 1;
    this.choice('status', 'status', STATUSES, tab, cx);
    this.text('owner', {placeholder: 'Anyone (type a name or @me)', value: f.owner || '', submits, tab: tab + 3}, cx);
    this.text('labels', {placeholder: 'Any label', value: (f.labels || []).join(', '), submits, tab: tab + 4}, cx);
    this.text('search', {placeholder: 'No search', value: this.props.text || '', submits, tab: tab + 5}, cx);
  }
  /** No Base yet (an unbound folder's new view) narrows nothing until one is picked. */
  statuses(base) { return base ? statusValues(base) : statusValues({view: 'project'}); }
  clampStatus(base) { if (!this.statuses(base).includes(this.status)) this.status = ''; }
  filters() { return {status: this.status, owner: this.value('owner').trim(), labels: splitLabels(this.value('labels'))}; }
  search() { return this.value('search').trim(); }
  filterInvalid() {
    try { validateFilters(this.filters()); } catch { return 'Remove control characters from Owner or Labels.'; }
    return cleanString(this.search()) ? null : 'Remove control characters from Search.';
  }
  filterFields(t, id, tab, base) {
    const values = this.statuses(base), fixed = FIXED.find(f => f.view === base?.view);
    const options = STATUSES.filter(s => values.includes(s.value));
    const handles = this.choices.get('status').handles;
    return [
      field(t, 'Status', segmented(`${id}-status`, options, this.status, t, tab, v => { this.status = v; }, options.map((_, i) => this.stop(tab + i, handles[i]))),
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
    // {view: 'folder'} is runtime-only: a view saves the Project Kata binds the folder to. An
    // unbound folder has none, so the card waits for a Base rather than guess one.
    const base = previous?.base || this.props.base || null, folder = this.props.folderProject;
    this.base = base?.view !== 'folder' ? base && {...base} : folder?.uid ? {view: 'project', projectUid: folder.uid} : null;
    // The last Project picked comes back when the user returns to Project from a fixed Collection.
    this.projectUid = this.base?.view === 'project' ? this.base.projectUid : folder?.uid || null;
    this.clampStatus(this.base);
    this.confirming = false;
    this.choice('base', 'base', [{}, ...FIXED], 2, cx);
    this.choice('projects', 'projects', [...(this.props.projects || []), {}], PROJECT_TAB, cx);
    this.text('name', {placeholder: 'Name', value: previous?.name || '', submits: true, tab: 1}, cx);
    this.focusFirst(cx, 'name');
  }
  name() { return this.value('name').trim(); }
  /** Active Projects by name; a saved view's missing Project stays listed so the user sees what it pointed at. */
  projects() {
    const list = (this.props.projects || []).filter(p => p.active !== false)
      .sort((a, b) => cmp(String(a.name).toLowerCase(), String(b.name).toLowerCase()) || cmp(a.uid, b.uid));
    const uid = this.base?.view === 'project' ? this.base.projectUid : null;
    if (uid && !list.some(p => p.uid === uid)) list.push({uid, name: '(Project gone)', gone: true});
    return list;
  }
  baseOptions() {
    const options = FIXED.map(f => ({value: f.view, label: f.title}));
    if (this.projects().length) options.unshift({value: 'project', label: 'Project'});
    return options;
  }
  pickBase(value) {
    if (value === 'project') {
      const projects = this.projects(), uid = projects.some(p => p.uid === this.projectUid) ? this.projectUid : projects[0]?.uid;
      if (!uid) return;
      this.base = {view: 'project', projectUid: uid};
    } else this.base = {view: value};
    this.clampStatus(this.base);
  }
  pickProject(uid) { this.projectUid = uid; this.base = {view: 'project', projectUid: uid}; this.clampStatus(this.base); }
  view() {
    if (!this.base) return {name: this.name(), base: null, filters: this.filters(), text: this.search()};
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
    if (!this.base) return 'Pick a Base: this folder has no Kata Project.';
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
  /** One row per Project, in a box that scrolls past PROJECT_ROWS, so a long catalog never pushes the filters away. */
  projectField(t) {
    const projects = this.projects(), uid = this.base.projectUid, gone = projects.find(p => p.uid === uid)?.gone;
    const list = RadioGroup.new('kata-view-project').axis('vertical').accessibility_label('kata-view-project')
      .flex().flex_col().gap(1).children(projects.map((p, i) => {
        const on = p.uid === uid;
        const handle = this.stop(PROJECT_TAB + (i / (projects.length + 1)) * (PROJECT_TABS - 1), this.choices.get('projects').handles[i]);
        return Radio.new(`kata-view-project-${i}`).checked(on).track_focus(handle).focus(s => s.text_color(t.accent)).tab_index(PROJECT_TAB + Math.min(i, PROJECT_TABS - 1))
          .set_position(i + 1, projects.length).h(PROJECT_ROW_H).flex_none().px(10).flex().items_center().rounded(5).text_size(12.5)
          .when(on, el => el.bg(t.selected).text_color(t.foreground).font_medium())
          .when(!on, el => el.text_color(p.gone ? t.dim : t.muted).cursor_pointer().hover(s => s.bg(t.hover).text_color(t.foreground)))
          .on_change((_checked, cx) => { if (!p.gone) { this.pickProject(p.uid); cx.notify(); } })
          .child(div().flex_1().min_w(0).truncate().child(p.name));
      }));
    const box = div().id('kata-view-projects').w_full().flex_none().p(2).rounded(7).border_1().border_color(t.input).bg(t.background)
      .when(projects.length > PROJECT_ROWS, el => el.h(PROJECT_ROWS * (PROJECT_ROW_H + 1) + 4).overflow_y_scroll())
      .child(list);
    return field(t, 'Project', box, gone ? 'This Project is gone. Pick another, or Ctrl+D to delete.' : 'The view opens nothing if its Project is gone.');
  }
  render(status, t, h) {
    const n = length(this.name());
    return this.frame({t, h, status, title: this.previous ? 'Edit view' : 'Save view', ref: this.previous?.name || '',
      primary: 'Save', hint: this.previous ? 'Ctrl+S saves · Ctrl+D deletes · Esc cancels' : 'Ctrl+S saves · Esc cancels',
      notice: this.confirming ? `Press Ctrl+D again to delete "${this.previous.name}".` : '',
      fields: [
        field(t, 'Name', this.input('name', t, 1), 'Shown under Views in the Menu.', n ? {text: `${n}/${NAME_MAX}`, ok: n <= NAME_MAX} : null),
        field(t, 'Base', segmented('kata-view-base', this.baseOptions(), this.base?.view ?? null, t, 2, v => this.pickBase(v), {wrap: true, handles: this.baseOptions().map((_, i) => this.stop(2 + i, this.choices.get('base').handles[i]))}),
          this.base ? '' : 'This folder has no Kata Project. Pick what the view shows.'),
        ...(this.base?.view === 'project' ? [this.projectField(t)] : []),
        ...this.filterFields(t, 'kata-view', PROJECT_TAB + PROJECT_TABS, this.base),
      ]});
  }
}
