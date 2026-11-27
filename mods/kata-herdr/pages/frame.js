// The shared frame for the Lettered Pages: head, notice/confirm bar, state lines, list and selected details.
//
// Input interface (what the runtime passes; pages never call exec or read files):
//   input = {
//     status:     'loading' | 'ready' | 'error',
//     rows:       Array<object>   already projected by lib/operator.js or lib/operator-session.js — only safe fields,
//     cursor:     number          index of the selected row (clamped here),
//     asOf:       number | null   ms of the last successful read,
//     refreshing: boolean         a read is in flight (rows may still show),
//     wide:       boolean         list beside details instead of stacked,
//     error:      {kind: 'denied'|'unsupported'|'refused'|'missing'|'unreachable'|'other', message} | null,
//                 operator-session's result.error. message is its fixed, vetted sentence and the only error
//                 text drawn (never CLI output or the kind); denied, unsupported and missing use this frame's copy,
//     actions:    string[]        actions the runtime offers here, e.g. ['create', 'revoke']; others never render,
//     confirm:    {text} | null   a pending question; Enter/Y confirms, Esc/N cancels,
//     notice:     {tone: 'ok'|'warn'|'error', text} | null   the outcome of the last action,
//   }
//   handlers = {back(cx), refresh(cx), select(index, cx), action(name, row, cx), confirm(cx), cancel(cx)}
// An action button only calls handlers.action; the runtime runs it (and asks first where it should).
import { div } from 'gpui-kit';
import { v_flex, h_flex } from 'gpui-base';

const SPINNER = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
export const EMPTY = '—';

const pad = n => String(n).padStart(2, '0');
/** `2026-11-18 17:29` in local time, or — when absent or unparsable. */
export function stamp(value) {
  if (value === null || value === undefined || value === '') return EMPTY;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return EMPTY;
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
const clock = value => { const d = new Date(value); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

/** A scalar for a detail row; objects are never stringified, so unexpected structures cannot leak. */
export function plain(value) {
  if (value === null || value === undefined || value === '') return EMPTY;
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  if (typeof value === 'number' || typeof value === 'string') return String(value);
  if (Array.isArray(value) && value.every(v => typeof v === 'string' || typeof v === 'number')) return value.length ? value.join(', ') : EMPTY;
  return EMPTY;
}

/** Only the first line, bounded: CLI messages are shown, never dumped. */
export const firstLine = (text, max = 200) => {
  const line = String(text ?? '').split('\n')[0].trim();
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
};

export const clampCursor = (cursor, length) => length ? Math.max(0, Math.min(length - 1, Number(cursor) || 0)) : -1;
const allowed = (input, name) => Array.isArray(input.actions) && input.actions.includes(name);

/**
 * Map a keystroke to an intent for the runtime to carry out. spec.keys maps a key to an action name
 * (`{n: 'create', x: 'revoke', enter: 'switch'}`); an action fires only when input.actions lists it.
 */
export function pageKey(keystroke, input, spec) {
  if (input.confirm) {
    if (keystroke === 'enter' || keystroke === 'y') return {type: 'confirm'};
    if (keystroke === 'escape' || keystroke === 'n' || keystroke === 'backspace') return {type: 'cancel'};
    return null;
  }
  if (keystroke === 'escape' || keystroke === 'backspace') return {type: 'back'};
  if (keystroke === 'r' || keystroke === 'ctrl-r') return {type: 'refresh'};
  if (keystroke === 'j' || keystroke === 'down') return {type: 'move', delta: 1};
  if (keystroke === 'k' || keystroke === 'up') return {type: 'move', delta: -1};
  const name = spec?.keys?.[keystroke];
  if (name && allowed(input, name)) return {type: 'action', name};
  return null;
}

const TONE = {ok: 'done', warn: 'ansi3', error: 'blocked'};
export const tone = (t, name) => t[TONE[name]] || t[name] || t.muted;

/** What fills the body when there is no list to show; each state reads differently. */
export function stateLine(input, spec) {
  const error = input.error, rows = input.rows || [];
  if (error && !rows.length) {
    const what = spec.noun.toLowerCase(), said = firstLine(error.message);
    switch (error.kind) {
      case 'denied': return {title: 'Permission denied', detail: `This connection may not read ${what}.`, tone: 'error'};
      case 'unsupported': return {title: 'Not supported', detail: `The installed kata does not report ${what}.`, tone: 'warn'};
      case 'refused': return {title: 'Not shown', detail: said || `${spec.title} was refused before reading.`, tone: 'warn'};
      case 'missing': return {title: "kata isn't installed", detail: "Install kata and make sure it's on PATH.", tone: 'error'};
      case 'unreachable': return {title: 'Cannot reach kata', detail: said, tone: 'error', retry: true};
      default: return {title: `Cannot read ${what}`, detail: said, tone: 'error', retry: true};
    }
  }
  if (!rows.length && (input.status === 'loading' || !input.asOf)) return {title: `Loading ${spec.noun.toLowerCase()}…`};
  if (!rows.length) return {title: spec.empty || `No ${spec.noun.toLowerCase()}`, detail: spec.emptyDetail};
  return null;
}

export function button(id, label, t, onClick, primary = false) {
  return div().id(id).h(24).px(10).flex_none().flex().items_center().rounded(6).text_size(12).cursor_pointer()
    .when(primary, el => el.bg(t.solid).text_color(t.solid_foreground).hover(s => s.opacity(0.9)))
    .when(!primary, el => el.bg(t.raised).text_color(t.foreground).hover(s => s.bg(t.hover)))
    .on_click((_e, cx) => onClick(cx)).child(label);
}

function head(spec, input, t, handlers) {
  const count = (input.rows || []).length;
  const sub = [input.asOf ? `${count}` : '', input.asOf ? `as of ${clock(input.asOf)}` : ''].filter(Boolean).join(' · ');
  return h_flex().h(42).flex_none().px(14).gap(8).items_center().border_b(1).border_color(t.border)
    .child(div().id(`${spec.id}-back`).w(20).flex_none().cursor_pointer().text_color(t.muted)
      .hover(s => s.text_color(t.foreground)).on_click((_e, cx) => handlers.back(cx)).child('←'))
    .child(div().flex_none().font_semibold().child(spec.title))
    .when(Boolean(sub), el => el.child(div().flex_none().text_size(12).text_color(t.dim).child(sub)))
    .child(div().flex_1().min_w(0))
    .children((spec.buttons || []).filter(b => allowed(input, b.action) && !b.needsRow)
      .map(b => button(`${spec.id}-${b.action}`, b.label, t, cx => handlers.action(b.action, null, cx))))
    .child(div().id(`${spec.id}-refresh`).size(24).flex_none().flex().items_center().justify_center().rounded(6).cursor_pointer()
      .text_color(t.muted).hover(s => s.text_color(t.foreground).bg(t.hover)).on_click((_e, cx) => handlers.refresh(cx))
      .child(input.refreshing || input.status === 'loading' ? div().frames(SPINNER, 90).child(SPINNER[0]) : div().child('↻')));
}

function bar(spec, input, t, handlers) {
  if (input.confirm) {
    return h_flex().h(34).flex_none().px(14).gap(8).items_center().border_b(1).border_color(t.border).bg(t.surface)
      .child(div().flex_1().min_w(0).truncate().text_size(12).child(firstLine(input.confirm.text)))
      .child(button(`${spec.id}-cancel`, 'Cancel', t, cx => handlers.cancel(cx)))
      .child(button(`${spec.id}-confirm`, 'Confirm', t, cx => handlers.confirm(cx), true));
  }
  const stale = input.error && (input.rows || []).length;
  const said = stale ? firstLine(input.error.message).replace(/\.$/, '') : '';
  const notice = stale
    ? {tone: 'warn', text: `${said ? `Refresh failed: ${said}` : 'Refresh failed'}. Showing ${spec.noun.toLowerCase()} as of ${stamp(input.asOf)}.`}
    : input.notice;
  if (!notice) return null;
  return h_flex().h(26).flex_none().px(14).items_center().text_size(12).text_color(tone(t, notice.tone)).border_b(1).border_color(t.border)
    .child(div().flex_1().min_w(0).truncate().child(firstLine(notice.text)));
}

/** A label/value card; rows whose value is an element are placed as-is. */
export function card(pairs, t) {
  return v_flex().flex_none().gap(6).p(12).rounded(8).bg(t.surface).border_1().border_color(t.border)
    .children(pairs.map(([label, value, color]) => h_flex().min_w(0).gap(8).items_start()
      .child(div().w(132).flex_none().text_size(12).text_color(t.dim).child(label))
      .child(typeof value === 'string'
        ? div().flex_1().min_w(0).text_size(12).text_color(color || (value === EMPTY ? t.dim : t.foreground)).child(value)
        : value.flex_1().min_w(0))));
}

function centered(line, t, spec, handlers) {
  return v_flex().flex_1().min_h(0).min_w(0).items_center().justify_center().gap(6).p(24)
    .child(div().text_size(14).font_semibold().text_color(line.tone ? tone(t, line.tone) : t.foreground).child(line.title))
    .when(Boolean(line.detail), el => el.child(div().max_w(480).text_size(12).text_color(t.dim).text_center().child(line.detail)))
    .when(Boolean(line.retry), el => el.child(div().mt(6).child(button(`${spec.id}-retry`, 'Retry', t, cx => handlers.refresh(cx), true))));
}

const ROW_H = 28, ROW_GAP = 2, LIST_PAD = 6, COLUMNS_H = 30;

function list(spec, input, cursor, t, handlers) {
  const rows = input.rows;
  // The column owns the width, height and border; the column headings and the rows box are w_full, so a row's cells
  // divide the list's width rather than collapsing to their content (which wrapped headings a letter a line).
  // The scroller fills a box of definite height: beside the details that is the column's full height; stacked above
  // them it is the rows' own height, capped at 45% of the body. A content-sized column would leave the scroller no height.
  const natural = rows.length * (ROW_H + ROW_GAP) + 2 * LIST_PAD + (spec.columns ? COLUMNS_H : 0);
  const column = v_flex().id(`${spec.id}-list`).min_h(0).min_w(0)
    .when(input.wide, el => el.w('42%').flex_none().h_full().border_r(1).border_color(t.border))
    .when(!input.wide, el => el.w_full().flex_none().h(natural).max_h('45%').border_b(1).border_color(t.border));
  const scroller = v_flex().id(`${spec.id}-rows`).size_full().min_h(0).min_w(0).px(LIST_PAD).pb(LIST_PAD).gap(ROW_GAP)
    .when(!spec.columns, el => el.pt(LIST_PAD))
    .children(rows.map((row, index) => {
      const selected = index === cursor;
      return h_flex().id(`${spec.id}-row-${index}`).w_full().min_w(0).min_h(ROW_H).flex_none().px(8).gap(8).items_center().rounded(6).cursor_pointer()
        .when(selected, el => el.bg(t.selected)).when(!selected, el => el.hover(s => s.bg(t.hover)))
        .on_click((_e, cx) => handlers.select(index, cx))
        .child(spec.row(row, t, selected));
    }))
    .overflow_y_scrollbar();
  return column
    .when(Boolean(spec.columns), el => el.child(div().flex_none().w_full().min_w(0).px(LIST_PAD).pt(LIST_PAD).pb(2).child(spec.columns(t))))
    .child(div().relative().w_full().flex_1().min_h(0).child(scroller));
}

function details(spec, input, row, t, handlers) {
  const buttons = (spec.buttons || []).filter(b => b.needsRow && allowed(input, b.action) && (!b.when || b.when(row)));
  return v_flex().id(`${spec.id}-details`).flex_1().min_h(0).min_w(0).p(16).gap(12).overflow_y_scrollbar()
    .child(div().flex_none().text_size(16).font_semibold().child(spec.heading(row)))
    .child(card(spec.details(row, t), t))
    .when(buttons.length > 0, el => el.child(h_flex().flex_none().gap(8)
      .children(buttons.map(b => button(`${spec.id}-${b.action}-row`, b.label, t, cx => handlers.action(b.action, row, cx))))))
    .when(Boolean(spec.footnote), el => el.child(div().flex_none().text_size(11).text_color(t.dim).child(spec.footnote)));
}

function footer(spec, input, cursor, t) {
  const hints = ['J/K move', 'R refresh', 'Esc back',
    ...(spec.hints || []).filter(h => allowed(input, h.action)).map(h => h.text)].join(' · ');
  const count = (input.rows || []).length;
  return h_flex().h(26).flex_none().px(14).gap(8).items_center().border_t(1).border_color(t.border).text_size(11).text_color(t.dim)
    .child(div().flex_1().min_w(0).truncate().child(input.confirm ? 'Enter confirm · Esc cancel' : hints))
    .when(count > 0, el => el.child(div().flex_none().child(`${cursor + 1} of ${count}`)));
}

/**
 * spec = {id, title, noun, empty?, emptyDetail?, row(row, t, selected) -> element, heading(row) -> string,
 *         details(row, t) -> [label, value, color?][], columns?(t) -> element, buttons?: {action, label, needsRow?, when?}[],
 *         hints?: {action, text}[], keys?: {[keystroke]: action}, footnote?: string, extra?(input, t, handlers) -> element|null}
 */
export function renderPage(spec, input, t, handlers) {
  input = {rows: [], ...input};
  const cursor = clampCursor(input.cursor, input.rows.length);
  const line = stateLine(input, spec), notice = bar(spec, input, t, handlers);
  const extra = spec.extra ? spec.extra(input, t, handlers) : null;
  let body;
  if (line) body = centered(line, t, spec, handlers);
  else body = (input.wide ? h_flex() : v_flex()).flex_1().min_h(0).min_w(0)
    .child(list(spec, input, cursor, t, handlers)).child(details(spec, input, input.rows[cursor], t, handlers));
  return v_flex().id(spec.id).size_full().min_h(0).bg(t.background).text_color(t.foreground).text_size(13)
    .child(head(spec, input, t, handlers))
    .when(Boolean(notice), el => el.child(notice))
    .when(Boolean(extra), el => el.child(extra))
    .child(body)
    .child(footer(spec, input, cursor, t));
}
