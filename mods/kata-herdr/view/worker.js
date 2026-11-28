// The worker block: a 40 px row under the Board and its popup. It states two
// observed facts only: which terminals hc reports with a herdr-kata worker
// label, and what the newest recorded Kata cron runs say. A live labeled
// terminal is not proof of the worker's lock, so nothing here claims more.
//
// Render contract (the runtime in main.js owns polling, folder and popup):
//   worker = workerState(terminals(), machine)       or workerState(null) when terminals() throws
//   runs   = null (first read pending) | {error} | runningCount(await run(exec, WORKER_ARGS, ctx))
//   renderWorkerRow({worker, runs}, t, {open})        open(cx): the row was clicked
//   renderWorkerDetail({worker, runs, machine}, t, {close})
import { div } from 'gpui-kit';
import { h_flex, v_flex } from 'gpui-base';

export const WORKER_LABEL = 'kata.worker';
export const RUN_LIMIT = 100;
export const WORKER_ARGS = ['cron', 'run', 'list', '--limit', String(RUN_LIMIT)];
export const WORKER_POLL_MS = 15000;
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

/** Pure: the parsed `kata cron run list` value -> {count, total, running}. Throws on a malformed body. */
export function runningCount(value) {
  if (!Array.isArray(value?.runs)) throw {kind: 'other', message: 'kata returned no run list'};
  const running = value.runs.filter(r => r?.status === 'running');
  return {count: running.length, total: value.runs.length, running};
}

/** Pure: the row's one line. Either read failing reads "unknown", never a guess. */
export function workerLine(worker, runs) {
  if (worker?.state === 'error' || runs?.error) return {mark: '?', text: 'unknown', tone: 'unknown'};
  if (worker?.state === 'live') {
    return {mark: '●', text: runs ? `worker terminal live · ${runs.count} running in project` : 'worker terminal live', tone: 'working'};
  }
  return {mark: '○', text: runs ? `no worker terminal · ${runs.count} running in project` : 'no worker terminal', tone: 'dim'};
}

export function renderWorkerRow({worker, runs}, t, intents = {}) {
  const line = workerLine(worker, runs);
  return h_flex().id('kata-worker').size_full().h(40).px(10).gap(6).items_center().text_size(12).bg(t.surface)
    .cursor_pointer().hover(s => s.bg(t.hover))
    .on_click((_e, cx) => intents.open?.(cx))
    .child(div().flex_none().text_color(t[line.tone] || t.muted).child(line.mark))
    .child(div().flex_1().min_w(0).truncate().text_color(line.tone === 'dim' ? t.muted : t.foreground).child(line.text));
}

const runName = run => run.workflow_name || run.job_name || run.occurrence_key || run.uid;

export function renderWorkerDetail({worker, runs, machine = null}, t, intents = {}) {
  const head = text => div().text_size(11).font_semibold().text_color(t.muted).child(text);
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
          row('run-count', `${runs.count} running of the newest ${runs.total} recorded runs`, null, t.muted),
          ...runs.running.slice(0, RUN_ROWS).map(run => row(`run-${run.uid}`, runName(run),
            run.issue_short_id ? `#${run.issue_short_id}` : run.executor_label ?? '', t.working)),
          ...(runs.running.length > RUN_ROWS ? [note(`${runs.running.length - RUN_ROWS} more running`)] : []),
        ];
  return v_flex().id('kata-worker-detail').size_full().p(12).gap(8).text_size(12).bg(t.popover || t.surface).overflow_y_scrollbar()
    .child(head(`WORKER TERMINALS ON ${machine ?? 'THIS COMPUTER'} (hc)`))
    .children(terminalRows)
    .child(note('A live labeled terminal is what hc reports, not proof of the worker\'s lock.'))
    .child(head(`CURRENT PROJECT CRON RUNS (newest ${RUN_LIMIT})`))
    .children(runRows)
    .child(h_flex().id('kata-worker-close').justify_end()
      .child(div().id('kata-worker-close-btn').px(8).py(2).rounded(4).cursor_pointer().text_color(t.muted)
        .hover(s => s.bg(t.hover)).on_click((_e, cx) => intents.close?.(cx)).child('Close')));
}
