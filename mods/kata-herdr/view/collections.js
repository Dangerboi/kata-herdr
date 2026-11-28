// The Collection Menu, the context line under the top bar, and group headings in the list.
// Draws only: main.js owns the state, reads Kata and writes saved views.
//
// Render state (main.js):
//   s.collection {view, projectUid?}    s.filters {status, owner, labels}    s.text (committed search)
//   s.counts {shown, total}             s.views (readViews(...).views)       s.viewsError string|null
//   s.projects [{uid, id, name}]        s.folderProject {uid, name}|null     s.activeView name|null
//   s.size {width}                      s.menu = createMenu(cx) in init; releaseMenu(s.menu) on close
// Handlers (h): openCollection(key, cx) · openView(view, cx) · newView(cx) · editView(view, cx)
//   closeMenu(cx) · removeFilter({kind: 'status'|'owner'|'text'} | {kind: 'label', value}, cx) · clearFilters(cx)
// Keys: openMenu(s, cx) for Esc or the top bar's Menu; menuKey(event, s, h, cx) returns true when it used the key.
// The Menu body stops every key it sees, docked or overlay, so a character typed in its filter never reaches the pane.
import { div } from 'gpui-kit';
import { v_flex, h_flex, Input, InputState } from 'gpui-base';
import { FIXED, cmp } from '../lib/collections.js';

export const MENU_DOCK_MIN = 1100, SIDEBAR_W = 220, CONTEXT_H = 26, GROUP_H = 24, GROUP_SLOT = 28, ITEM_H = 26;
const OVERLAY_W = 280;
const LEVEL_TITLE = {views: 'Views', projects: 'Projects', pages: 'Pages'};

const byName = (a, b) => cmp(a.name, b.name) || cmp(a.uid ?? '', b.uid ?? '');
const sameKey = (a, b) => Boolean(a && b) && a.view === b.view && (a.view !== 'project' || a.projectUid === b.projectUid);

export const menuDocked = s => (s.size?.width ?? 0) >= MENU_DOCK_MIN;

/** Retained menu state. InputState needs a live host call, so this belongs in init. */
export function createMenu(cx) {
  const query = InputState.new({placeholder: 'Filter'});
  const menu = {open: false, level: 'top', highlight: 0, query, handle: cx.focus_handle()};
  query.on('change', (_e, cx) => { menu.highlight = 0; cx.notify(); });
  return menu;
}
export function releaseMenu(menu) { menu?.query?.release(); menu?.handle?.release(); }

export function openMenu(s, cx, level = 'top') {
  const m = s.menu;
  m.open = true; m.level = level; m.highlight = 0; m.query.set_value('');
  m.query.focus(); cx.timer?.after(60, () => { if (m.open || menuDocked(s)) m.query.focus(); });
  cx.notify();
}

/** The title the top bar shows for the current Collection. */
export function collectionTitle(s) {
  if (s.activeView) return s.activeView;
  const key = s.collection;
  if (key?.view === 'folder') return s.folderProject?.name || 'This folder';
  if (key?.view === 'project') return s.projects?.find(p => p.uid === key.projectUid)?.name ?? '(Project gone)';
  return FIXED.find(f => f.view === key?.view)?.title ?? '';
}

/** Every row of one menu level before the filter box narrows it. Pure; exported for tests. */
export function levelItems(s, level) {
  const projects = [...(s.projects ?? [])].sort(byName);
  const known = new Set(projects.map(p => p.uid));
  if (level === 'views') {
    const views = [...(s.views ?? [])].sort((a, b) => cmp(a.name.toLowerCase(), b.name.toLowerCase()));
    return [
      ...views.map(v => {
        const gone = v.base.view === 'project' && !known.has(v.base.projectUid);
        // A view whose Project is gone cannot open, but stays reachable so F2 can edit or delete it.
        return {id: `view:${v.name}`, kind: 'view', label: v.name, view: v, unavailable: gone,
          detail: gone ? '(Project gone)' : v.base.view === 'project' ? projects.find(p => p.uid === v.base.projectUid).name
            : FIXED.find(f => f.view === v.base.view)?.title ?? ''};
      }),
      {id: 'new-view', kind: 'new', label: 'Save current as view…'},
    ];
  }
  if (level === 'pages') return ['credentials', 'daemons', 'federation', 'config'].map(name => ({id: `page:${name}`, kind: 'page', name, label: name[0].toUpperCase() + name.slice(1)}));
  if (level === 'projects') return projects.map(p => ({id: `project:${p.uid}`, kind: 'collection', label: p.name, key: {view: 'project', projectUid: p.uid}}));
  // {view: 'folder'} asks Kata for the folder's binding, so a bound Project with no Issues still opens as this folder.
  const folder = s.folderProject;
  return [
    {id: 'folder', kind: 'collection', label: folder?.name || 'This folder', detail: folder ? 'This folder' : '', key: {view: 'folder'}},
    ...FIXED.map(f => ({id: f.view, kind: 'collection', label: f.title, key: {view: f.view}})),
    {id: 'level:pages', kind: 'level', level: 'pages', label: 'Pages'},
    {id: 'level:views', kind: 'level', level: 'views', label: 'Views', detail: String(s.views?.length ?? 0)},
    {id: 'level:projects', kind: 'level', level: 'projects', label: 'Projects', detail: String(s.projects?.length ?? 0)},
  ];
}

/** The rows the current level shows for a filter text. */
export function menuItems(s, query = s.menu?.query?.value() ?? '') {
  const q = query.trim().toLowerCase(), items = levelItems(s, s.menu?.level ?? 'top');
  return q ? items.filter(i => i.label.toLowerCase().includes(q)) : items;
}

/** Runs one row: open a Collection or saved view, descend a level, or start a new view. */
export function choose(item, s, h, cx) {
  if (!item || item.unavailable) return;
  const m = s.menu;
  if (item.kind === 'level') { m.level = item.level; m.highlight = 0; m.query.set_value(''); m.query.focus(); cx.notify(); return; }
  if (item.kind === 'page') h.openPage(item.name, cx);
  else if (item.kind === 'collection') h.openCollection(item.key, cx);
  else if (item.kind === 'view') h.openView(item.view, cx);
  else if (item.kind === 'new') h.newView(cx);
  m.level = 'top'; m.highlight = 0; m.query.set_value('');
  h.closeMenu(cx);
}

function up(s, h, cx) {
  const m = s.menu;
  if (m.level !== 'top') { m.level = 'top'; m.highlight = 0; m.query.set_value(''); cx.notify(); return; }
  h.closeMenu(cx);
}

/** Keeps the highlight inside the rows. */
function settle(m, items) {
  if (m.highlight >= items.length) m.highlight = Math.max(0, items.length - 1);
}

/** Keys while the menu has the keyboard. Returns true when it used the key. */
export function menuKey(event, s, h, cx) {
  const m = s.menu;
  if (!m?.open && !menuDocked(s)) return false;
  const key = event.keystroke, items = menuItems(s), query = m.query.value();
  settle(m, items);
  const step = d => { if (items.length) { m.highlight = (m.highlight + d + items.length) % items.length; cx.notify(); } };
  if (key === 'down') step(1);
  else if (key === 'up') step(-1);
  else if (key === 'enter' || key === 'right' && !query) choose(items[Math.min(m.highlight, items.length - 1)], s, h, cx);
  else if (key === 'escape') { if (query) { m.query.set_value(''); m.highlight = 0; cx.notify(); } else up(s, h, cx); }
  else if (key === 'backspace' || key === 'left') { if (query) return false; if (m.level === 'top') return key === 'backspace'; up(s, h, cx); }
  else if (key === 'f2') { const item = items[m.highlight]; if (item?.kind === 'view') { h.editView(item.view, cx); h.closeMenu(cx); } }
  else return false;
  cx.stop_propagation();
  return true;
}

function item(entry, index, s, t, h) {
  const m = s.menu, lit = index === m.highlight, current = entry.kind === 'collection' && !s.activeView && sameKey(entry.key, s.collection)
    || entry.kind === 'view' && s.activeView === entry.view.name;
  return h_flex().id(`kata-menu-${entry.id}`).h(ITEM_H).flex_none().mx(6).px(8).gap(8).items_center().rounded(6).text_size(13)
    .when(entry.unavailable, el => el.text_color(t.dim))
    .when(!entry.unavailable, el => el.cursor_pointer().text_color(current ? t.foreground : t.muted)
      .on_click((_e, cx) => choose(entry, s, h, cx)).hover(st => st.bg(t.hover).text_color(t.foreground)))
    .when(lit, el => el.bg(t.selected).text_color(t.foreground))
    .when(current, el => el.font_medium())
    .child(div().flex_1().min_w(0).truncate().child(entry.label))
    .when(Boolean(entry.detail), el => el.child(div().flex_none().max_w(90).truncate().text_size(11).text_color(t.dim).child(entry.detail)))
    .when(entry.kind === 'level', el => el.child(div().flex_none().text_size(11).text_color(t.dim).child('▸')));
}

/** The menu's column: filter box, level title, rows, and the empty line. */
function menuBody(s, t, h) {
  const m = s.menu, items = menuItems(s), query = m.query.value().trim();
  settle(m, items);
  const head = m.level === 'top' ? null : h_flex().id('kata-menu-up').h(ITEM_H).flex_none().mx(6).px(8).gap(6).items_center()
    .rounded(6).cursor_pointer().text_size(11).text_color(t.dim).hover(st => st.bg(t.hover).text_color(t.foreground))
    .on_click((_e, cx) => up(s, h, cx))
    .child(div().child('‹')).child(div().font_medium().child(LEVEL_TITLE[m.level].toUpperCase()));
  return v_flex().id('kata-menu').size_full().min_h(0).gap(2).pt(8).track_focus(m.handle)
    .on_key_down((e, cx) => { menuKey(e, s, h, cx); cx.stop_propagation(); })
    .child(div().flex_none().px(10).pb(4).child(Input.new(m.query).h(28).w_full().px(8).items_center().rounded(6)
      .border_1().border_color(t.input).bg(t.background).text_size(12.5).text_color(t.foreground)))
    .when(Boolean(head), el => el.child(head))
    .child(v_flex().id('kata-menu-items').flex_1().min_h(0).overflow_y_scroll().gap(1).pb(8)
      .children(items.map((entry, i) => item(entry, i, s, t, h)))
      .when(!items.length && Boolean(query), el => el.child(div().px(14).py(6).text_size(12).text_color(t.dim).child(`Nothing matches "${query}".`)))
      .when(m.level === 'views' && Boolean(s.viewsError), el => el.child(div().px(14).py(6).text_size(12).text_color(t.blocked).child(s.viewsError))))
    .child(div().flex_none().h(24).px(14).flex().items_center().border_t(1).border_color(t.border).text_size(11).text_color(t.dim)
      .child(m.level === 'top' ? 'Enter opens · Esc closes' : m.level !== 'views' ? 'Enter opens · Esc back'
        : items[m.highlight]?.unavailable ? 'Project gone · F2 edits or deletes · Esc back' : 'F2 edits · Esc back'));
}

/** Wide panes: the menu as a 220px left sidebar, always shown. Null when the pane is narrow. */
export function renderMenu(s, t, h) {
  if (!menuDocked(s)) return null;
  return v_flex().id('kata-menu-side').w(SIDEBAR_W).h_full().flex_none().min_h(0).bg(t.chrome).border_r(1).border_color(t.border)
    .child(menuBody(s, t, h));
}

/** Narrow panes: the menu over the body while open. Put it last inside a .relative() body. */
export function renderMenuOverlay(s, t, h) {
  if (menuDocked(s) || !s.menu?.open) return null;
  // As tall as its rows (filter 36, level title, rows of ITEM_H + 1 gap, footer 24, padding), capped by the pane.
  const rows = Math.max(1, menuItems(s).length) + (s.menu.level === 'views' && s.viewsError ? 1 : 0);
  const height = 8 + 36 + (s.menu.level === 'top' ? 0 : ITEM_H + 2) + rows * (ITEM_H + 1) + 8 + 24 + 2;
  return div().id('kata-menu-scrim').absolute().inset_0().bg(`${String(t.canvas || t.background || '#000000').slice(0, 7)}99`)
    .on_mouse_down('left', (_e, cx) => { cx.stop_propagation(); h.closeMenu(cx); })
    .child(v_flex().id('kata-menu-pop').absolute().top(6).left(8).w(OVERLAY_W).h(height).max_h('90%').rounded(8).border_1()
      .border_color(t.border).bg(t.popover).shadow_lg().overflow_hidden()
      .on_mouse_down('left', (_e, cx) => cx.stop_propagation())
      .child(menuBody(s, t, h)));
}

/** The chips the context line shows, in order. Pure; exported for tests. */
export function contextChips(s) {
  const f = s.filters ?? {status: '', owner: '', labels: []}, chips = [];
  if (f.status) chips.push({id: 'status', text: `Status ${f.status}`, remove: {kind: 'status'}});
  if (f.owner) chips.push({id: 'owner', text: `Owner ${f.owner}`, remove: {kind: 'owner'}});
  for (const label of f.labels ?? []) chips.push({id: `label:${label}`, text: `Label ${label}`, remove: {kind: 'label', value: label}});
  if (s.text) chips.push({id: 'text', text: `Search "${s.text}"`, remove: {kind: 'text'}});
  return chips;
}

export function countLine(s) {
  const {shown = 0, total = 0} = s.counts ?? {};
  const noun = n => n === 1 ? 'Issue' : 'Issues';
  if (total === null) return `${shown} ${noun(shown)} shown; total unknown`;
  return shown === total ? `${total} ${noun(total)}` : `${shown} of ${total} ${noun(total)}`;
}

function chipEl(chip, t, h) {
  return h_flex().id(`kata-chip-${chip.id}`).flex_none().h(18).pl(7).pr(3).gap(3).items_center().rounded_full().bg(t.raised)
    .text_size(11).text_color(t.muted)
    .child(div().max_w(180).truncate().child(chip.text))
    .child(div().id(`kata-chip-x-${chip.id}`).size(14).flex().items_center().justify_center().rounded_full().cursor_pointer()
      .text_color(t.dim).hover(st => st.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => h.removeFilter(chip.remove, cx)).child('×'));
}

function link(id, text, t, action) {
  return div().id(id).flex_none().px(6).py(1).rounded(5).cursor_pointer().text_size(11).text_color(t.dim)
    .hover(st => st.bg(t.hover).text_color(t.foreground)).on_click((_e, cx) => action(cx)).child(text);
}

/** The line under the top bar: counts, removable filter chips, then save or edit the view. */
export function renderContextBar(s, t, h) {
  const chips = contextChips(s), view = s.activeView && s.views?.find(v => v.name === s.activeView);
  return h_flex().id('kata-context').h(CONTEXT_H).flex_none().px(14).gap(6).items_center().border_b(1).border_color(t.border)
    .text_size(11).text_color(t.dim).overflow_hidden()
    .when(!menuDocked(s), el => el.child(link('kata-context-menu', `☰ ${collectionTitle(s)}`, t, cx => openMenu(s, cx))))
    .child(div().flex_none().child(countLine(s)))
    .children(chips.map(c => chipEl(c, t, h)))
    .child(div().flex_1().min_w(0))
    .when(chips.length > 1, el => el.child(link('kata-context-clear', 'Clear', t, cx => h.clearFilters(cx))))
    .when(Boolean(view), el => el.child(link('kata-context-edit', 'Edit view', t, cx => h.editView(view, cx))))
    .when(!view && chips.length > 0, el => el.child(link('kata-context-save', 'Save view', t, cx => h.newView(cx))));
}

/** A heading row: 24px of text at the bottom of a 28px slot, so a virtual list keeps one item height. */
export function renderGroupRow(row, t) {
  return h_flex().h(GROUP_SLOT).flex_none().mx(6).px(8).items_end()
    .child(h_flex().h(GROUP_H).w_full().gap(6).items_center().text_size(11).text_color(t.dim).font_medium()
      .child(div().flex_1().min_w(0).truncate().child(String(row.title ?? '').toUpperCase()))
      .child(div().flex_none().child(String(row.count))));
}
