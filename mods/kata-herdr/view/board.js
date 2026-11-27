// The Board: Lane columns of Issue cards, a narrow one-Lane view, and the drag
// presentation. This module only draws and reports intent. It never calls Kata,
// never decides a move and holds no state; the owning runtime does all of that.
//
// Render contract
//
//   renderBoard(board, t, intents) -> Element
//
//   board = {
//     width:    measured pane width in px; under NARROW one Lane is shown (0 = not measured yet: wide)
//     columns:  Column[] in display order, from boardColumns()
//     selected: uid of the selected card, or null
//     empty:    key of the Lane chosen while it holds no card (header, chip, ← →), or null;
//               only read when nothing is selected. The cursor is cursorOf(columns, selected, empty).
//     drag:     null | {uid, from, at: {x, y}, active, over}
//               at     = pointer position relative to the Board root (event.local_position), unzoomed
//               active = past the slop: the floating copy and the Lane tint are drawn
//               over   = key of the Lane under the pointer (from hover intents), or null
//     pending:  uids whose move is in flight (Set or array); drawn dimmed, not draggable
//     notice:   one line shown above the Lanes (e.g. a failed move), or null
//     filtered: true when the context line shows a status, owner, label or search filter
//               (contextChips(state).length > 0); empty Lanes then say no card matches
//     zoom:     settings().zoom, default 1; the floating copy divides `at` by it
//     scroll:   gpui-base ScrollHandle made in init(), for the horizontal Lane row (optional)
//   }
//   Column = {key, name, tone, issues, total}  (tone is a theme() key)
//
//   intents (every handler gets cx last; any may be omitted):
//     drag({uid, lane, position, local}, cx)   left press on a card; position is window px
//     move({position, local}, cx)              pointer moved anywhere over the Board root (Herdr 0.1.18
//                                               MouseMoveEvent: {position, local_position, bounds, modifiers};
//                                               it names no button, so a move never cancels)
//     hover({lane, hovered}, cx)               pointer entered/left a Lane column or narrow Lane chip
//     drop({position, local, lane}, cx)        left release over the Board root; lane = board.drag?.over as of the last
//                                               render; the runtime's own drag.over (Lane hovers fire before the root's release) is authoritative
//     cancel({reason: 'leave'}, cx)            pointer left the Board root
//     select(issue, cx)                         card clicked
//     open(issue, cx)                           card double-clicked
//     choose(laneKey, cx)                       Lane header or narrow chip clicked
//
//   Drag lifecycle (0.1.18 press/move/release): left press on a card starts, Board moves track,
//   Lane hovers pick the destination, left release on the Board drops, and leaving the Board
//   (hover false) or Esc cancels. A release outside the Board is never reported; leaving it
//   has already cancelled by then.
//
//   The runtime decides everything else: the 4 px slop (window coordinates), Esc cancel,
//   reset on a new press, no-op on the source Lane, Done opening the Close card, and the
//   Kata writes themselves (label add, then label rm of the old Lane labels).
import { div } from 'gpui-kit';
import { h_flex, v_flex } from 'gpui-base';
import { NO_LANE, DONE, laneOf, done } from '../lib/lanes.js';

export const NARROW = 900, LANE_W = 240, LANE_GAP = 10, DRAG_SLOP = 4;
const CARD_W = LANE_W - 16, CHIP_MAX = 160;

// Tones as tern-kata names them, mapped to the colors theme() actually has.
const TONES = {'needs-triage': 'ansi3', 'needs-info': 'ansi5', 'ready-for-agent': 'ansi4', 'ready-for-human': 'ansi6', waiting: 'ansi1'};
export const laneTone = key => key === DONE ? 'done' : key === NO_LANE ? 'muted' : TONES[key] || 'accent';
export const laneName = key => key === DONE ? 'Done' : key === NO_LANE ? 'No lane' : key;
const priorityTone = p => ['ansi1', 'ansi5', 'ansi3', 'ansi4', 'muted'][Number(p)] || 'muted';
const hasPriority = issue => issue.priority !== null && issue.priority !== undefined;

/**
 * Pure: issues + lanesFor() config + a YYYY-MM-DD day -> Column[].
 * Order: No lane, each configured Lane, Done. Open cards keep the list's order.
 */
export function boardColumns(issues, config, today) {
  const labels = config?.labels ?? [];
  const keys = [NO_LANE, ...labels];
  const open = new Map(keys.map(key => [key, []]));
  for (const issue of issues ?? []) {
    if (issue.status === 'closed') continue;
    open.get(laneOf(issue, labels))?.push(issue);
  }
  const closed = done(issues ?? [], today, config?.done_days ?? 14, config?.done_cards ?? 20);
  const totalClosed = (issues ?? []).filter(i => i.status === 'closed').length;
  return [...keys.map(key => ({key, name: laneName(key), tone: laneTone(key), issues: open.get(key), total: open.get(key).length})),
    {key: DONE, name: laneName(DONE), tone: laneTone(DONE), issues: closed, total: totalClosed}];
}

const call = (intents, name, ...args) => { const fn = intents?.[name]; if (typeof fn === 'function') fn(...args); };
const isPending = (board, uid) => board.pending instanceof Set ? board.pending.has(uid) : (board.pending ?? []).includes(uid);
const domId = key => key === NO_LANE ? 'none' : key === DONE ? 'done' : key.replace(/[^a-z0-9_-]/gi, '_');
const point = p => p ? {x: p.x, y: p.y} : null;

/**
 * Pure: the Board's one cursor. The Lane is wherever the selected card sits; with no
 * selection (or a selection the columns no longer hold) it is the chosen empty Lane,
 * else No lane. Actions read `issue`, so an empty Lane acts on nothing.
 */
export function cursorOf(columns, selected, empty) {
  for (const column of columns ?? []) {
    const issue = selected == null ? null : column.issues.find(i => i.uid === selected);
    if (issue) return {issue, lane: column.key};
  }
  const lane = (columns ?? []).some(c => c.key === empty) ? empty : NO_LANE;
  return {issue: null, lane};
}

function badge(text, color, t) {
  return div().flex_none().h(16).px(5).flex().items_center().rounded(4).bg(t.raised).text_size(10).text_color(color)
    .whitespace_nowrap().child(text);
}

function labelChip(text, t) {
  return div().flex_none().max_w(120).h(16).px(6).flex().items_center().rounded_full().bg(t.raised).text_size(10)
    .text_color(t.muted).whitespace_nowrap().overflow_hidden().text_ellipsis().child(text);
}

/** The card body, shared by the Lane and the floating copy. */
function cardBody(issue, column, t, {selected = false, lanes = []} = {}) {
  const closed = issue.status === 'closed';
  const extra = (issue.labels ?? []).filter(label => !lanes.includes(label));
  const blockers = (issue.blocked_by ?? []).filter(b => b.status !== 'closed').map(b => b.short_id).filter(Boolean);
  let title = div().text_size(12).line_height(1.35).text_color(closed ? t.muted : t.foreground).whitespace_normal()
    .child(issue.title || '(untitled)');
  if (!selected) title = title.max_h(33).overflow_hidden();
  return v_flex().gap(5)
    .child(h_flex().gap(6).items_center()
      .child(div().flex_none().text_size(11).font_semibold().text_color(t[column.tone] || t.muted).child(`#${issue.short_id}`))
      .when(hasPriority(issue), el => el.child(badge(`P${issue.priority}`, t[priorityTone(issue.priority)], t)))
      .child(div().flex_1().min_w(0)))
    .child(title)
    .when(blockers.length > 0, el => el.child(div().text_size(11).text_color(t.blocked).truncate()
      .child(`blocked by ${blockers.join(', ')}`)))
    .when(extra.length > 0, el => el.child(h_flex().gap(4).flex_wrap().children(extra.slice(0, selected ? extra.length : 3).map(l => labelChip(l, t)))));
}

function card(issue, column, board, t, intents, lanes) {
  const selected = issue.uid === board.selected, pending = isPending(board, issue.uid);
  const lifted = board.drag?.active && board.drag.uid === issue.uid;
  const draggable = column.key !== DONE && !pending;
  return div().id(`card-${issue.uid}`).flex_none().w_full().p(8).rounded(8).bg(t.surface)
    .border_1().border_color(selected ? t.accent : t.border)
    .when(selected, el => el.border_2())
    .when(lifted || pending, el => el.opacity(0.45))
    .when(draggable, el => el.cursor_grab())
    .when(!draggable && !pending, el => el.cursor_pointer())
    .when(!selected, el => el.hover(s => s.bg(t.hover)))
    .when(draggable, el => el.on_mouse_down('left', (e, cx) =>
      call(intents, 'drag', {uid: issue.uid, lane: column.key, position: point(e.position), local: point(e.local_position)}, cx)))
    .on_click((e, cx) => call(intents, e.click_count >= 2 ? 'open' : 'select', issue, cx))
    .child(cardBody(issue, column, t, {selected, lanes}))
    .when(pending, el => el.child(div().pt(4).text_size(10).text_color(t.dim).child('moving…')));
}

function laneHeader(column, board, t, intents, current) {
  return v_flex().id(`lane-head-${domId(column.key)}`).flex_none().gap(6).pb(8).cursor_pointer()
    .on_click((_e, cx) => call(intents, 'choose', column.key, cx))
    .child(div().h(2).w_full().rounded_full().bg(t[column.tone] || t.muted))
    .child(h_flex().gap(6).items_center().px(2)
      .child(div().flex_1().min_w(0).truncate().text_size(12).font_semibold()
        .text_color(column.key === current ? t.foreground : t.muted).child(column.name))
      .child(div().flex_none().text_size(11).text_color(t.dim)
        .child(column.key === DONE && column.total > column.issues.length ? `${column.issues.length} of ${column.total}` : String(column.total))));
}

// Lanes hold only what the list holds, so under a filter an empty Lane means "none match",
// not "none exist". The filter itself is named on the context line above the Board.
function emptyText(column, board) {
  if (board.filtered) return 'No matching cards';
  return column.key === DONE ? 'Nothing closed lately' : 'No cards';
}

function lane(column, board, t, intents, lanes, {width = LANE_W, header = true, current = null} = {}) {
  const drag = board.drag;
  const target = drag?.active && drag.over === column.key && column.key !== drag.from;
  const body = column.issues.length
    ? v_flex().gap(8).children(column.issues.map(issue => card(issue, column, board, t, intents, lanes)))
    : div().pt(10).text_size(11).text_color(t.dim).text_center().child(emptyText(column, board));
  return v_flex().id(`lane-${domId(column.key)}`).h_full().min_h(0).flex_none().w(width).p(6).rounded(10)
    .when(target, el => el.bg(t.selected).border_1().border_color(t[column.tone] || t.accent))
    .when(!target, el => el.border_1().border_color(t.background))
    .on_hover((hovered, cx) => call(intents, 'hover', {lane: column.key, hovered}, cx))
    .when(header, el => el.child(laneHeader(column, board, t, intents, current)))
    .child(div().id(`lane-cards-${domId(column.key)}`).flex_1().min_h(0).overflow_y_scroll().child(body));
}

/** Narrow view: chips for every Lane, the focused one drawn as a column below. */
function chips(board, t, intents, cursorLane) {
  const drag = board.drag;
  return h_flex().id('board-chips').flex_none().gap(6).px(10).py(8).overflow_x_scroll().border_b(1).border_color(t.border)
    .children(board.columns.map(column => {
      const current = column.key === cursorLane;
      const target = drag?.active && drag.over === column.key && column.key !== drag.from;
      return h_flex().id(`chip-${domId(column.key)}`).flex_none().max_w(CHIP_MAX).h(24).px(8).gap(6).items_center().rounded_full()
        .cursor_pointer().border_1()
        .border_color(target || current ? t[column.tone] || t.accent : t.border)
        .bg(target ? t.selected : current ? t.raised : t.background)
        .when(!current, el => el.hover(s => s.bg(t.hover)))
        .on_hover((hovered, cx) => call(intents, 'hover', {lane: column.key, hovered}, cx))
        .on_click((_e, cx) => call(intents, 'choose', column.key, cx))
        .child(div().flex_none().size(6).rounded_full().bg(t[column.tone] || t.muted))
        .child(div().min_w(0).truncate().text_size(11).text_color(current ? t.foreground : t.muted).child(column.name))
        .child(div().flex_none().text_size(10).text_color(t.dim).child(String(column.total)));
    }));
}

function floating(board, t) {
  const drag = board.drag;
  if (!drag?.active || !drag.at) return null;
  const column = board.columns.find(c => c.key === drag.from);
  const issue = column?.issues.find(i => i.uid === drag.uid);
  if (!issue) return null;
  const zoom = Number(board.zoom) > 0 ? Number(board.zoom) : 1;
  // No handlers and no id: the copy must never take the pointer from the Lanes under it.
  return div().absolute().left(drag.at.x / zoom + 8).top(drag.at.y / zoom + 8).w(CARD_W).p(8).rounded(8)
    .bg(t.popover || t.surface).border_1().border_color(t[column.tone] || t.accent).shadow_lg().opacity(0.92)
    .child(cardBody(issue, column, t, {lanes: board.columns.map(c => c.key)}));
}

export function renderBoard(board, t, intents) {
  const columns = board.columns ?? [];
  const lanes = columns.map(c => c.key);
  const narrow = board.width > 0 && board.width < NARROW;
  const current = cursorOf(columns, board.selected, board.empty).lane;
  let content;
  if (narrow) {
    const column = columns.find(c => c.key === current) ?? columns[0];
    content = v_flex().flex_1().min_h(0).min_w(0)
      .child(chips(board, t, intents, current))
      .child(div().flex_1().min_h(0).p(10).child(column
        ? lane(column, board, t, intents, lanes, {width: '100%', header: false})
        : div().text_size(12).text_color(t.dim).child('No Lanes')));
  } else {
    let row = h_flex().id('board-lanes').flex_1().min_h(0).min_w(0).items_start().gap(LANE_GAP).p(10).overflow_x_scrollbar()
      .children(columns.map(column => lane(column, board, t, intents, lanes, {current})));
    if (board.scroll) row = row.track_scroll(board.scroll);
    content = row;
  }
  const lifted = floating(board, t);
  return v_flex().id('board').relative().flex_1().size_full().min_h(0).min_w(0).bg(t.canvas || t.background)
    .when(Boolean(board.drag?.active), el => el.cursor_grabbing())
    .on_mouse_move((e, cx) => call(intents, 'move', {position: point(e.position), local: point(e.local_position)}, cx))
    .on_mouse_up('left', (e, cx) => call(intents, 'drop', {position: point(e.position), local: point(e.local_position), lane: board.drag?.over ?? null}, cx))
    .on_hover((hovered, cx) => { if (!hovered) call(intents, 'cancel', {reason: 'leave'}, cx); })
    .when(Boolean(board.notice), el => el.child(div().flex_none().px(14).py(5).text_size(12).text_color(t.blocked)
      .border_b(1).border_color(t.border).truncate().child(board.notice)))
    .child(content)
    .when(Boolean(lifted), el => el.child(lifted));
}
