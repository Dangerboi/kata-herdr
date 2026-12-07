// The worker block: a 40 px row under the Board and its popup. It states observed
// facts only: which terminals hc reports with a herdr-kata worker label, the
// Project's running Kata cron runs (with kata's stale marks), and the Project's
// cron pause. A live labeled
// terminal is not proof of the worker's lock, so nothing here claims more.
//
// Render contract (view/worker-block.js owns polling, folder and popup):
//   worker = workerState(terminals(), machine)       or workerState(null) when terminals() throws
//   runs   = null (first read pending) | {error} | runningCount(await run(exec, RUNNING_ARGS, ctx), true)
//            (WORKER_ARGS and runningCount(…, false) on a kata that refuses --status)
//   pause  = null | pausedFrom(await run(exec, CAPABILITIES_ARGS, ctx))
//   renderWorkerRow({worker, runs, pause}, t, {open})        open(cx): the row was clicked
//   renderWorkerDetail({worker, runs, pause, machine}, t, {close})
import { div } from 'gpui-kit';
import { h_flex, v_flex } from 'gpui-base';

export const WORKER_LABEL = 'kata.worker';
export const RUN_LIMIT = 100;
export const WORKER_ARGS = ['cron', 'run', 'list', '--limit', String(RUN_LIMIT)];
export const RUNNING_ARGS = ['cron', 'run', 'list', '--status', 'running', '--limit', String(RUN_LIMIT)];
export const CAPABILITIES_ARGS = ['cron', 'capabilities'];
export const WORKER_POLL_MS = 15000;
export const STATUS_RETRY_MS = 5 * 60 * 1000;
export const WORKER_POPUP = {width: 380, height: 300};
const RUN_ROWS = 6;

// Remote terminals carry a "<machine>/" address prefix; this computer's are bare.
export function machineOf(terminal) {
  if (typeof terminal?.machine === 'string') return terminal.machine || null;
  const address = String(terminal?.address ?? '');
  const slash = address.indexOf('/');
  return slash > 0 ? address.slice(0, slash) : null;
}

/** Pure: terminals() -> {state: 'error'|'none'|'live', live}. Only live labeled terminals on `machine` count. */
export function workerState(list, machine = null) {
  if (!Array.isArray(list)) return {state: 'error', live: []};
  const live = list.filter(t => t?.state === 'live' && machineOf(t) === (machine || null)
    && String(t?.labels?.[WORKER_LABEL] ?? '').startsWith('herdr-kata-'));
  return {state: live.length ? 'live' : 'none', live};
}

/** Pure: true when kata refused `--status` (a daemon or CLI older than 0.25). */
export function refusedStatus(error) {
  return error?.code === 'daemon_api_too_old' || (error?.kind === 'usage' && /unknown flag/.test(error.message ?? ''));
}

/** Pure: the parsed `kata cron run list` value -> {count, total, running, stale, more, filtered}. `filtered`: the list came from `--status running`. Throws on a malformed body. */
export function runningCount(value, filtered = false) {
  if (!Array.isArray(value?.runs)) throw {kind: 'other', message: 'kata returned no run list'};
  const running = filtered ? value.runs : value.runs.filter(r => r?.status === 'running');
  const stale = running.filter(r => r?.staleness?.stale === true).length;
  return {count: running.length, total: value.runs.length, running, stale, more: filtered && Boolean(value.next_before_uid), filtered};
}

/** Pure: whether a refused `--status` (noted at `since`, ms) still decides the read; it expires so a kata upgrade is noticed. */
export function statusFallbackActive(since, now, retryMs = STATUS_RETRY_MS) {
  return since != null && now - since < retryMs;
}

/** Pure: an RFC3339 instant as local `YYYY-MM-DD HH:MM`; anything unparsable comes back unchanged. */
export function shortTime(value) {
  const d = new Date(value);
  if (typeof value !== 'string' || Number.isNaN(d.getTime())) return value;
  const two = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** Pure: the popup's note under the run rows when more runs are running than are listed. */
export function overflowNote(runs, shown = RUN_ROWS) {
  if (runs.running.length <= shown) return null;
  return runs.more ? `${countText(runs)} running, ${shown} shown` : `${runs.running.length - shown} more running`;
}

/** Pure: the popup's PROJECT CRON lines for a pause from pausedFrom. */
export function pauseLines(pause) {
  if (pause?.invalid === true) return ['Pause unreadable in kata; pause or resume the Project\'s cron again'];
  return [pause.paused_by && `Paused by ${pause.paused_by}`, pause.paused_at && `Paused ${shortTime(pause.paused_at)}`, pause.reason].filter(Boolean);
}

/** Pure: the count as shown; `100+` when kata has more running runs than one page. */
export function countText(runs) {
  return runs.more ? `${RUN_LIMIT}+` : String(runs.count);
}

/** Pure: the stale clause; a lower bound when kata has more running runs than the page read. */
export function staleText(runs) {
  return runs.stale > 0 ? ` (${runs.stale}${runs.more ? '+' : ''} stale)` : '';
}

/** Pure: the parsed `kata cron capabilities` value -> the Project's cron pause, or null. */
export function pausedFrom(value) {
  const pause = value?.project_pause;
  return pause && typeof pause === 'object' ? pause : null;
}

/** Pure: the row's one line. Either read failing reads "unknown", never a guess. */
export function workerLine(worker, runs, pause = null) {
  if (worker?.state === 'error' || runs?.error) return {mark: '?', text: 'unknown', tone: 'unknown'};
  const count = runs ? ` · ${countText(runs)} running in project${staleText(runs)}` : '';
  const cron = pause ? ' · cron paused' : '';
  const live = worker?.state === 'live';
  const lead = live ? 'worker terminal live' : 'no worker terminal';
  const text = `${lead}${cron}${count}`;
  return {mark: live ? '●' : '○', text, tone: live ? 'working' : 'dim', paused: Boolean(pause), lead: `${lead}`, rest: count};
}

export function renderWorkerRow({worker, runs, pause = null}, t, intents = {}) {
  const line = workerLine(worker, runs, pause);
  const tone = line.tone === 'dim' ? t.muted : t.foreground;
  const label = line.paused
    ? h_flex().flex_1().min_w(0).gap(0)
        .child(div().flex_none().text_color(tone).child(line.lead))
        .child(div().flex_none().text_color(t.blocked).child(' · cron paused'))
        .child(div().flex_1().min_w(0).truncate().text_color(tone).child(line.rest))
    : div().flex_1().min_w(0).truncate().text_color(tone).child(line.text);
  return h_flex().id('kata-worker').size_full().h(40).px(10).gap(6).items_center().text_size(12).bg(t.surface)
    .cursor_pointer().hover(s => s.bg(t.hover))
    .on_click((_e, cx) => intents.open?.(cx))
    .child(div().flex_none().text_color(line.paused ? t.blocked : t[line.tone] || t.muted).child(line.mark))
    .child(label);
}

const runName = run => run.workflow_name || run.job_name || run.occurrence_key || run.uid;

export function renderWorkerDetail({worker, runs, pause = null, machine = null}, t, intents = {}) {
  const head = (text, color = t.muted) => div().text_size(11).font_semibold().text_color(color).child(text);
  const note = text => div().text_size(11).text_color(t.dim).child(text);
  const row = (key, left, right, tone) => h_flex().id(key).gap(8)
    .child(div().flex_1().min_w(0).truncate().text_color(tone ?? t.foreground).child(left))
    .child(div().flex_none().text_color(t.dim).child(right ?? ''));
  const terminalRows = worker?.state === 'error'
    ? [div().text_color(t.blocked).child('hc terminal list unavailable.')]
    : worker?.live.length
      ? worker.live.map(x => row(`t-${x.address}`, `${x.address} · ${x.labels[WORKER_LABEL]}`, 'live', t.working))
      : [div().text_color(t.muted).child(`No live terminal labeled ${WORKER_LABEL}=herdr-kata-… on ${machine ?? 'this computer'}.`)];
  const runRows = !runs
    ? [div().text_color(t.muted).child('Reading Kata cron runs…')]
    : runs.error
      ? [div().text_color(t.blocked).child(`Kata error: ${runs.error.message || runs.error}`)]
      : [
          row('run-count', runs.filtered
            ? `${countText(runs)} running${staleText(runs)}`
            : `${runs.count} running of the newest ${runs.total} recorded runs`, null, t.muted),
          ...runs.running.slice(0, RUN_ROWS).map(run => run.staleness?.stale === true
            ? row(`run-${run.uid}`, runName(run), `stale since ${shortTime(run.staleness.stale_at)}`, t.blocked)
            : row(`run-${run.uid}`, runName(run), run.issue_short_id ? `#${run.issue_short_id}` : run.executor_label ?? '', t.working)),
          ...(overflowNote(runs) ? [note(overflowNote(runs))] : []),
        ];
  return v_flex().id('kata-worker-detail').size_full().p(12).gap(8).text_size(12).bg(t.popover || t.surface).overflow_y_scrollbar()
    .child(head(`WORKER TERMINALS ON ${machine ?? 'THIS COMPUTER'} (hc)`))
    .children(terminalRows)
    .child(note('A live labeled terminal is what hc reports, not proof of the worker\'s lock.'))
    .children(pause ? [
      head('PROJECT CRON', t.blocked),
      ...pauseLines(pause).map((text, i) => div().id(`pause-${i}`).text_color(t.blocked).child(text)),
    ] : [])
    .child(head(runs?.filtered ? 'PROJECT CRON RUNS' : `CURRENT PROJECT CRON RUNS (newest ${RUN_LIMIT})`))
    .children(runRows)
    .child(h_flex().id('kata-worker-close').justify_end()
      .child(div().id('kata-worker-close-btn').px(8).py(2).rounded(4).cursor_pointer().text_color(t.muted)
        .hover(s => s.bg(t.hover)).on_click((_e, cx) => intents.close?.(cx)).child('Close')));
}
