// Top bar, footer, connection warning and the whole-pane states (loading, errors, empty Project).
import { div } from 'gpui-kit';
import { v_flex, h_flex } from 'gpui-base';
import { when } from '../lib/format.js';
import { collectionTitle } from './collections.js';

export const HEADER_H = 42, WARNING_H = 26, FOOTER_H = 26;
const SPINNER = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];

/** The disconnected line shows only after a failure that follows a success. */
export const warningShown = state => Boolean(state.error && (state.lastOk || state.foreign));

/** `#ab12`, from an issue, a LinkPeer or an IssueRef. */
export const shortRef = item => item?.short_id ? `#${item.short_id}` : '';

/** A small rounded label (Project name, issue labels). */
export function chip(text, t, max = 0) {
  const el = div().flex_none().h(18).px(6).flex().items_center().rounded_full().bg(t.raised).border_1().border_color(t.border).text_size(11).text_color(t.muted)
    .whitespace_nowrap().overflow_hidden().text_ellipsis().child(String(text));
  return max ? el.max_w(max) : el;
}

/** The top bar's Project chip: the Project read, or "This folder" for a bound folder whose Project has no Issues yet. */
const projectChip = state => state.project || (state.collection?.view === 'folder' && state.lastOk ? 'This folder' : '');

export function renderHeader(state, t, handlers) {
  const open = state.issues.filter(i => i.status !== 'closed').length, closed = state.issues.length - open;
  const narrowDetail = !state.wide && state.focus === 'detail';
  return h_flex().h(HEADER_H).flex_none().px(14).gap(8).items_center().border_b(1).border_color(t.border)
    .when(narrowDetail, el => el.child(div().id('kata-back').w(20).flex_none().cursor_pointer().text_color(t.muted)
      .hover(s => s.text_color(t.foreground)).on_click((_e, cx) => handlers.back(cx)).child('←')))
    .when(!narrowDetail, el => el.child(div().id('kata-menu-button').h(24).px(8).flex_none().flex().items_center().gap(4).rounded(6)
      .cursor_pointer().text_size(12).text_color(t.muted).hover(s => s.text_color(t.foreground).bg(t.hover))
      .on_click((_e, cx) => handlers.openMenu(cx)).child('☰ Menu')))
    .child(div().flex_none().font_semibold().child('Kata'))
    .when(Boolean(projectChip(state)), el => el.child(chip(projectChip(state), t, 200)))
    .child(div().flex_1().min_w(0))
    .when(state.issues.length > 0, el => el.child(div().flex_none().text_size(12).text_color(t.dim).child(`${open} open · ${closed} closed`)))
    .child(div().id('kata-refresh').size(24).flex_none().flex().items_center().justify_center().rounded(6).cursor_pointer()
      .text_size(16).text_color(t.muted).hover(s => s.text_color(t.foreground).bg(t.hover))
      .on_click((_e, cx) => handlers.refresh(cx))
      .child(state.loading ? div().frames(SPINNER, 90).child(SPINNER[0]) : div().child('↻')));
}

/** kata refuses a request its daemon API predates; this is not a lost connection. */
const tooOld = error => error?.code === 'daemon_api_too_old';

export function renderConnectionWarning(state, t, handlers) {
  if (!warningShown(state)) return null;
  return h_flex().h(WARNING_H).flex_none().px(14).items_center().text_size(12).text_color(t.blocked)
    .border_b(1).border_color(t.border)
    .child(div().flex_1().min_w(0).truncate().child(!state.lastOk
      ? 'Cannot read the Issue list. The opened Issue is still shown.'
      : state.error.limit
      ? `Cannot read the full Issue list. Showing Issues as of ${when(state.lastOk)}.`
      : tooOld(state.error)
        ? `Kata daemon is too old for this pane. Showing Issues as of ${when(state.lastOk)}.`
        : `Disconnected from kata. Showing Issues as of ${when(state.lastOk)}.`))
    .when(!state.lastOk, el => el.child(div().id('kata-list-retry').cursor_pointer().on_click((_e, cx) => handlers.refresh(cx)).child('Retry')));
}

// The write keys come first: they are what the footer is there to teach.
const WRITE_HINTS = 'N new · E edit · T claim · X close · C comment · W agent';
const COLLECTION_HINTS = 'Esc menu · / search · Shift+S status · Shift+G filter · Shift+X clear · Shift+P projects · Shift+I inbox · Shift+C/D/F/K pages';
export function renderFooter(state, t, _handlers) {
  const comments = state.tab === 'comments' && (state.detail?.comments || []).length > 0;
  const hints = state.focus === 'detail'
    ? `${comments ? '↑↓ comment · Shift+R reply · ' : ''}${WRITE_HINTS} · ←→ tab · ${state.wide ? 'Tab list' : 'Esc back'}`
    : `${WRITE_HINTS} · ${COLLECTION_HINTS} · ↑↓ move · ←→ fold · Enter open · Ctrl+R refresh`;
  // Count Issues, not render rows: group headings are rows too.
  const issues = state.rows.filter(row => row.issue), index = issues.findIndex(row => row.issue.uid === state.selected);
  return h_flex().h(FOOTER_H).flex_none().px(14).gap(8).items_center().border_t(1).border_color(t.border).text_size(11).text_color(t.dim)
    .child(div().flex_1().min_w(0).truncate().when(Boolean(state.action), el => el.text_color(t.muted)).child(hints))
    .when(issues.length > 0, el => el.child(div().flex_none().child(`${index >= 0 ? index + 1 : 0} of ${issues.length}`)));
}

export function message(state) {
  const error = state.error;
  if (error && !state.lastOk) {
    if (error.kind === 'missing') return {title: "kata isn't installed", detail: "Install kata and make sure it's on PATH."};
    if (error.kind === 'unbound') return {title: 'No kata project here', detail: 'Run kata init in this repo. The pane checks again every 5 seconds; Refresh checks now.'};
    if (tooOld(error)) return {title: 'Kata daemon too old', detail: String(error.message || '').split('\n')[0], retry: true};
    if (error.limit) return {title: 'Issue list too large', detail: String(error.message || '').split('\n')[0], retry: true};
    return {title: 'Cannot reach kata', detail: String(error.message || '').split('\n')[0], retry: true};
  }
  if (!state.lastOk) return {title: 'Loading issues…'};
  return collectionEmpty(state);
}

const EMPTY = {
  inbox: 'Inbox is empty', today: 'Nothing due today', upcoming: 'Nothing scheduled ahead',
  deadlines: 'No deadlines', 'all-open': 'No open Issues', logbook: 'No closed Issues',
};

/** Why a read that worked shows no Issues: a gone Project, filters, a missing Inbox, or an empty Collection.
 *  Filters are checked first: "none pass" only when the Collection itself has members. */
export function collectionEmpty(state) {
  const key = state.collection || {}, title = collectionTitle(state), f = state.filters || {};
  if (state.error) return {title: `Cannot read ${title || 'Issues'}`, detail: String(state.error.message || '').split('\n')[0], retry: true};
  if (key.view === 'project' && !(state.projects || []).some(p => p.uid === key.projectUid)) {
    return state.activeView
      ? {title: 'This view’s Project is gone', detail: 'Its Project was removed or archived. In the Menu’s Views, F2 edits or deletes it.'}
      : {title: 'Project gone', detail: 'It was removed or archived. Esc opens the Menu.'};
  }
  if (state.counts?.total === null) return {title: 'No Issues match', detail: 'The total is unknown because an Issue exceeds the output limit. Shift+C clears the filters.'};
  const total = state.counts?.total ?? 0;
  if (total > 0 && (f.status || f.owner || (f.labels || []).length || state.text)) {
    return {title: 'No Issues match', detail: `${total} ${total === 1 ? 'Issue' : 'Issues'} in ${title}, none pass the filters. Shift+C clears them.`};
  }
  if (key.view === 'inbox' && !(state.projects || []).some(p => p.metadata?.role === 'inbox')) {
    return {title: 'No Project has role inbox', detail: 'Give a Project the inbox role and its open Issues collect here.'};
  }
  if (key.view === 'folder' || key.view === 'project' || !key.view) {
    const where = key.view === 'folder' && !state.folderProject ? 'this folder' : title || 'this Project';
    return {title: `No Issues in ${where}`, detail: 'N creates one.', create: true};
  }
  const bound = state.folderProject;
  return {title: EMPTY[key.view] || 'No Issues', detail: bound ? `N creates one in ${bound.name}.` : '', create: Boolean(bound)};
}

export function renderEmpty(state, t, handlers) {
  const m = message(state);
  return v_flex().flex_1().h_full().min_w(0).min_h(0).items_center().justify_center().gap(6).p(24)
    .child(div().text_size(14).font_semibold().text_color(m.retry ? t.blocked : t.foreground).child(m.title))
    .when(Boolean(m.detail), el => el.child(div().max_w(480).text_size(12).text_color(t.dim).text_center().child(m.detail)))
    .when(Boolean(m.retry), el => el.child(div().id('kata-retry').mt(6).h(26).px(12).flex().items_center().rounded(6)
      .bg(t.solid).text_color(t.solid_foreground).text_size(12).cursor_pointer().hover(s => s.opacity(0.9))
      .on_click((_e, cx) => handlers.refresh(cx)).child('Retry')))
    .when(Boolean(m.create), el => el.child(div().id('kata-empty-create').mt(6).h(26).px(12).flex().items_center().rounded(6)
      .bg(t.solid).text_color(t.solid_foreground).text_size(12).cursor_pointer().hover(s => s.opacity(0.9))
      .on_click((_e, cx) => handlers.act?.('create', cx)).child('New Issue')));
}
