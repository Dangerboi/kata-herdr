// The nested Issue list: column header, one virtual row per visible tree row.
import { div } from 'gpui-kit';
import { v_flex, h_flex, v_virtual_list, Scrollbar } from 'gpui-base';
import { settings } from 'herdr';
import { renderGroupRow } from './collections.js';
import { age, priorityTone, dateBadge } from '../lib/format.js';

const ROW_H = 28, COLUMNS_H = 26, INDENT = 16, GAP = 6, EDGE = 28, ROWS_TOP = 4;
const TRANSPARENT = '#00000000';
// Sized to their content (#xxxx ids, P0-P4, "Children"/"1/3", "Updated"/"23h ago") so the Title column keeps the rest.
const W = {fold: 12, id: 48, priority: 22, children: 48, owner: 96, updated: 52};
// The list is 46% of the pane beside the detail; Owner needs a pane at least this wide to leave the Title room.
const SPLIT = 0.46, OWNER_MIN = 640, TITLE_MIN = 72, DATE_CHAR = 6.2;
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

const hasPriority = issue => issue.priority !== null && issue.priority !== undefined;
const badgeTone = (badge, t) => badge?.kind === 'overdue' ? t.ansi1 : badge?.kind === 'today' ? t.ansi3 : t.dim;
// on_size_change reports window pixels; widths here are style pixels, which zoom scales.
const listWidth = state => (state.wide ? state.size.width * SPLIT : state.size.width) / (Number(settings().zoom) || 1);

function compactDate(badge, now = new Date()) {
  if (!badge) return '';
  if (badge.kind === 'overdue') return `${badge.days}d late`;
  if (badge.kind === 'today') return 'due today';
  const [y, m, d] = badge.date.split('-').map(Number);
  return `${badge.kind === 'due' ? 'due' : 'from'} ${MONTHS[m - 1]} ${d}${y === now.getFullYear() ? '' : ` '${String(y).slice(2)}`}`;
}

/** Which optional columns to draw: a column with no value in any row is dropped; Owner hides beside the detail. */
function columns(state) {
  const issues = state.rows.map(row => row.issue).filter(Boolean);
  return {
    priority: issues.some(hasPriority),
    children: issues.some(i => i.child_counts?.total > 0),
    owner: !state.wide && state.size.width >= OWNER_MIN && issues.some(i => i.owner),
  };
}

/** Pixels left for the Title column at the top level, or Infinity before the pane has been measured. */
export function titleRoom(state, cols) {
  if (!state.size.width) return Infinity;
  const fixed = [W.fold, W.id, cols.priority && W.priority, cols.children && W.children, cols.owner && W.owner, W.updated].filter(Boolean);
  return listWidth(state) - EDGE - fixed.reduce((a, b) => a + b, 0) - fixed.length * GAP;
}

function cell(width, el) { return el.w(width).flex_none().whitespace_nowrap().overflow_hidden(); }

function header(cols, t) {
  return h_flex().h(COLUMNS_H).flex_none().mx(6).pl(8).pr(8).gap(GAP).items_center().text_size(11).text_color(t.dim)
    .border_b(1).border_color(t.border)
    .child(div().w(W.fold).flex_none())
    .child(cell(W.id, div().child('ID')))
    .when(cols.priority, el => el.child(cell(W.priority, div().child('P'))))
    .child(div().flex_1().min_w(0).child('Title'))
    .when(cols.children, el => el.child(cell(W.children, div().text_right().child('Children'))))
    .when(cols.owner, el => el.child(cell(W.owner, div().child('Owner'))))
    .child(cell(W.updated, div().text_right().child('Updated')));
}

function row(entry, state, cols, room, t) {
  const issue = entry.issue, closed = issue.status === 'closed', selected = issue.uid === state.selected;
  const counts = issue.child_counts, badge = closed ? null : dateBadge(issue.deadline_on_date, issue.scheduled_on_date);
  // The title comes first; the date follows it only when the title still keeps a readable width.
  const date = badge ? compactDate(badge) : '';
  const showDate = Boolean(date) && room - entry.depth * INDENT - GAP - date.length * DATE_CHAR >= TITLE_MIN;
  const fold = entry.hasChildren ? (state.folded.has(issue.uid) ? '▸' : '▾') : '';
  return h_flex().h(ROW_H).flex_none().mx(6).pl(8 + entry.depth * INDENT).pr(8).gap(GAP).items_center().rounded(6).cursor_pointer()
    // A 1 px edge on every row keeps content still; only the selected row's is drawn, so it reads in light themes.
    .border_1().border_color(selected ? t.border : TRANSPARENT)
    .when(selected, el => el.bg(state.focus === 'list' ? t.selected : t.hover))
    .when(!selected, el => el.hover(s => s.bg(t.hover)))
    .child(div().w(W.fold).flex_none().text_size(10).text_color(t.dim).child(fold))
    .child(cell(W.id, div().text_size(11).text_color(t.dim).child(`#${issue.short_id}`)))
    .when(cols.priority, el => el.child(cell(W.priority, div().text_size(12)
      .text_color(hasPriority(issue) ? t[priorityTone(issue.priority)] : t.dim).child(hasPriority(issue) ? `P${issue.priority}` : ''))))
    .child(h_flex().flex_1().min_w(0).overflow_hidden().gap(GAP).items_center()
      .child(div().flex_1().min_w(0).truncate().text_color(closed ? t.muted : t.foreground).child(issue.title || '(untitled)'))
      .when(showDate, el => el.child(div().flex_none().whitespace_nowrap().text_size(11).text_color(badgeTone(badge, t)).child(date))))
    .when(cols.children, el => el.child(cell(W.children, div().text_right().text_size(12).text_color(t.muted)
      .child(counts?.total ? `${counts.total - counts.open}/${counts.total}` : ''))))
    .when(cols.owner, el => el.child(cell(W.owner, div().truncate().text_size(12).text_color(issue.owner ? t.muted : t.dim).child(issue.owner || '—'))))
    .child(cell(W.updated, div().text_right().text_size(12).text_color(t.dim).child(age(issue.updated_at))));
}

export function renderList(state, t, handlers) {
  const cols = columns(state), rows = state.rows, room = titleRoom(state, cols);
  // h_full: the body row is an h_flex, which centers a column of content height instead of stretching it.
  // The width is a percentage so it never mixes window-pixel sizes with GPUI lengths.
  const column = v_flex().id('kata-list').h_full().min_h(0).min_w(0).pt(4)
    .when(state.wide, el => el.w('46%').flex_none().border_r(1).border_color(t.border))
    .when(!state.wide, el => el.flex_1());
  if (!rows.length) return column.child(div().p(14).text_size(12).text_color(t.dim).child(state.loading ? 'Loading issues…' : 'No Issues'));
  let list = v_virtual_list('kata-rows', rows.length, ROW_H, index => rows[index].issue?.uid || rows[index].id,
    range => rows.slice(range.start, range.end).map(entry => entry.kind === 'group' ? renderGroupRow(entry, t) : row(entry, state, cols, room, t)))
    .absolute().inset_0()
    .on_item_click((uid, cx) => {
      const entry = rows.find(r => r.issue?.uid === uid);
      if (!entry) return;
      // No click_count on a virtual-list click: a click on the selected row opens it.
      if (uid === state.selected) handlers.open(entry.issue, cx); else handlers.select(entry.issue, cx);
    });
  if (state.listScroll) list = list.track_scroll(state.listScroll);
  return column.child(header(cols, t))
    // The rows take whatever the column leaves below the column header: a definite box from layout, no measured pixels.
    // ROWS_TOP keeps the first (often selected) row off the column rule.
    .child(div().relative().w_full().flex_1().min_h(0).mt(ROWS_TOP).child(list).child(Scrollbar.vertical('kata-rows').absolute().inset_0()));
}
