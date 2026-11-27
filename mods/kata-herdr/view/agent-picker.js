// "Start agent on this Issue": a 360 px popup listing the coding agents installed on the
// pane's machine, the folder the agent will start in, and explicit Start and Cancel.
// It draws and reports choices. It never calls kata, exec or run. The owner loads
// knownAgents(), reads the Issue again and opens the tab with tab.new in the pane's space.
//
// State the owner passes on every render:
//   issue    {qualified_id, short_id, title, status}  the Issue already resolved, or null
//   folder   string                                   where the agent tab will start
//   agents   null while loading, else knownAgents()'s array (installed and not)
//   selected agent key or null; anything not installed falls back to the first installed
//   busy     true while the owner is starting the tab
//   loadError string|null  knownAgents() rejected
//   error    string|null   starting the tab failed
// Handlers: select(key, cx), start(key, cx), cancel(cx), retry(cx) (optional; reloads agents).
// start() only ever receives the key of an installed agent from state.agents. The owner looks
// the key up again in its own list and uses that agent's `run` as argv.
import { div, svg, image } from 'gpui-kit';
import { v_flex, h_flex, Button } from 'gpui-base';

export const AGENT_PICKER_WIDTH = 360;
const ROW_H = 28, PAD = 12, GAP = 6;

/** The agents Start may use, in knownAgents() order (most picked first). */
export const installedAgents = state => (state?.agents || []).filter(a => a?.installed && a.key && Array.isArray(a.run) && a.run.length);

/** The installed agent Start would use: the selected one, else the first installed. */
function chosenAgent(state) {
  const list = installedAgents(state);
  return list.find(a => a.key === state?.selected) || list[0] || null;
}

/** Why Start can't run right now, or '' when it can. */
function blockedReason(state) {
  const issue = state?.issue;
  if (!issue) return 'Select an Issue first.';
  if (issue.status === 'closed') return `${ref(issue)} is closed. Reopen it to start an agent on it.`;
  return ''; // Loading, load failure and no installed agent are drawn in place of the rows.
}

export const canStart = state => !state?.busy && !state?.loadError && state?.agents != null && !blockedReason(state) && Boolean(chosenAgent(state));

/** The new tab's name, e.g. "#ab12 Fix the login loop". */
export function agentTabName(issue) {
  return [issue?.short_id ? `#${issue.short_id}` : '', oneLine(issue?.title)].filter(Boolean).join(' ').slice(0, 60);
}

/** One POSIX shell word: `team's café` → `'team'\''s café'`. Spaces, Unicode, `#` and `$` stay literal. */
const shellQuote = text => `'${String(text ?? '').replaceAll("'", `'\\''`)}'`;

/** A Markdown code span that holds `text` verbatim, whatever backticks it contains. */
function codeSpan(text) {
  const s = String(text ?? ''), run = Math.max(0, ...(s.match(/`+/g) || []).map(m => m.length));
  const fence = '`'.repeat(run + 1), pad = /^[`\s]|[`\s]$/.test(s) ? ' ' : '';
  return `${fence}${pad}${s}${pad}${fence}`;
}

/** The shell command an agent runs to read the Issue; `--` keeps a dash-leading ref an argument. */
const agentShowCommand = ref => `kata show -- ${shellQuote(ref)}`;

/**
 * The agent's first message, on one line. The ref and command sit in code spans the
 * reference cannot close, and the title comes last with its backticks escaped, so Markdown
 * in a title can never open a span that swallows the command.
 */
export function agentTask(issue) {
  const id = issue?.qualified_id || issue?.short_id || '';
  const title = oneLine(issue?.title).replace(/[\\`]/g, '\\$&');
  return `Work on kata issue ${codeSpan(id)}. Read it first by running ${codeSpan(agentShowCommand(id))}.` +
    (title ? ` Title: ${title}` : '');
}

/** Popup height for openOverlay({kind: "popup", width: AGENT_PICKER_WIDTH, height}). */
export function agentPickerHeight(state) {
  const rows = state?.loadError ? 1 : Math.max(1, Math.min(8, installedAgents(state).length));
  const errorLine = state?.error || blockedReason(state) ? 1 : 0;
  const extra = (state?.loadError ? 2 : 0) + (state?.agents?.length === 0 ? 1 : 0) + errorLine;
  return PAD * 2 + 22 + rows * ROW_H + 18 + extra * 18 + 30 + GAP * (3 + errorLine);
}

/** Up/Down choose, Enter starts, Esc cancels. Wire it to the owner's on_key_down. */
export function agentPickerKey(event, state, handlers, cx) {
  const key = event?.keystroke || event?.key;
  if (key === 'escape') { cx.stop_propagation(); if (!state.busy) handlers.cancel(cx); return; }
  if (key === 'enter') { cx.stop_propagation(); start(state, handlers, cx); return; }
  if (key !== 'up' && key !== 'down') return;
  cx.stop_propagation();
  const list = installedAgents(state), at = list.indexOf(chosenAgent(state));
  if (!list.length || state.busy) return;
  handlers.select(list[(at + (key === 'up' ? list.length - 1 : 1)) % list.length].key, cx);
}

export function renderAgentPicker(state, t, handlers) {
  const issue = state.issue, busy = Boolean(state.busy), chosen = chosenAgent(state);
  const blocked = blockedReason(state), error = blocked || firstLine(state.error);
  return v_flex().id('kata-agent-picker').w_full().min_h(0).p(PAD).gap(GAP).bg(t.popover).text_color(t.foreground).text_size(12.8)
    .child(h_flex().flex_none().gap(8).items_center()
      .child(div().flex_none().font_semibold().child('Start agent'))
      .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(issue ? `${ref(issue)} ${oneLine(issue.title)}` : '')))
    .child(agentRows(state, t, handlers, chosen))
    .child(div().flex_none().truncate().text_size(11).text_color(t.muted)
      .child(state.folder ? `Starts in ${state.folder}` : 'Starts in the space folder'))
    .when(Boolean(error), el => el.child(div().flex_none().text_size(12).text_color(t.blocked).child(error)))
    .child(h_flex().flex_none().gap(8).justify_end()
      .child(button('kata-agent-cancel', 'Cancel', {t, disabled: busy}, cx => handlers.cancel(cx)))
      .child(button('kata-agent-start', busy ? 'Starting…' : 'Start', {t, primary: true, disabled: !canStart(state)},
        cx => start(state, handlers, cx))));
}

function agentRows(state, t, handlers, chosen) {
  const body = v_flex().flex_none().max_h(8 * ROW_H).overflow_y_scrollbar();
  if (state.loadError) {
    return body.gap(4).child(div().text_color(t.blocked).child('Could not check installed agents'))
      .child(div().truncate().text_size(11).text_color(t.dim).child(firstLine(state.loadError)))
      .when(typeof handlers.retry === 'function', el => el.child(div().id('kata-agent-retry').text_size(12).text_color(t.muted)
        .cursor_pointer().hover(s => s.text_color(t.foreground)).on_click((_e, cx) => handlers.retry(cx)).child('Check again')));
  }
  if (state.agents == null) return body.child(note(t, 'Checking installed agents…'));
  const list = installedAgents(state);
  if (!list.length) return body.child(note(t, 'No coding agent is installed here. Install one, then try again.'));
  return body.children(list.map((a, i) => {
    const on = a === chosen, enabled = !state.busy;
    return h_flex().id(`kata-agent-${i}`).h(ROW_H).flex_none().px(8).gap(8).items_center().rounded(6)
      .when(on, el => el.bg(t.selected)).when(enabled && !on, el => el.cursor_pointer().hover(s => s.bg(t.hover)))
      .on_click((_e, cx) => { if (enabled) handlers.select(a.key, cx); })
      .child(icon(a, t))
      .child(div().flex_none().max_w(150).truncate().child(a.name || a.key))
      .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.muted).child(a.run.join(' ')))
      .when(on, el => el.child(div().flex_none().text_size(11).text_color(t.dim).child('✓')));
  }));
}

function start(state, handlers, cx) {
  const agent = chosenAgent(state);
  if (agent && canStart(state)) handlers.start(agent.key, cx);
}

function icon(a, t) {
  if (!a.icon) return div().size(14).flex_none();
  return a.tint ? svg(a.icon).size(14).flex_none().text_color(t.foreground) : image(a.icon).size(14).flex_none();
}

function button(id, text, {t, primary = false, disabled = false}, action) {
  return Button.new(id).disabled(disabled).h(30).px(14).flex().items_center().rounded(6).text_size(12.5).font_medium()
    .border_1().border_color(primary ? t.solid : t.input).bg(primary ? t.solid : t.raised).text_color(primary ? t.solid_foreground : t.foreground)
    .when(disabled, el => el.opacity(0.5)).when(!disabled, el => el.cursor_pointer().hover(s => s.opacity(0.88)))
    .on_click((_e, cx) => { if (!disabled) action(cx); }).child(text);
}

const note = (t, text) => div().w_full().min_h(ROW_H).px(8).py(5).text_color(t.dim).child(text);
const ref = issue => issue?.short_id ? `#${issue.short_id}` : issue?.qualified_id || '';
const oneLine = text => String(text ?? '').replace(/\s+/g, ' ').trim();
const firstLine = text => String(text ?? '').split('\n')[0].trim();
