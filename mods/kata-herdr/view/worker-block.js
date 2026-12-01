// The layout's Worker block and its popup (props.view === 'worker'): it polls herdr-kata's worker terminals and the
// Project's running cron runs, and draws them with view/worker.js. It follows the folder the Board block resolves: the
// focused terminal's, kept while the focus is on a mod or nothing.
import { checking, closeOverlay, exec, focused, machines, openOverlay, panes, spaces, terminals, theme } from 'herdr';
import { resolveFolder } from '../lib/folder.js';
import { run } from '../lib/kata.js';
import { workerState, runningCount, renderWorkerRow, renderWorkerDetail, WORKER_ARGS, WORKER_POLL_MS, WORKER_POPUP } from './worker.js';

export class WorkerBlock {
  constructor(props, cx) {
    this.props = props; this.context = null; this.runs = null; this.version = 0;
    this.sync();
    if (checking()) return;
    this.refresh(cx);
    cx.timer.every(WORKER_POLL_MS, cx => { this.sync(); this.refresh(cx); });
  }
  location() {
    const focus = focused();
    if (this.context && !this.props.detail && !focus?.cwd) return this.context;
    return {...resolveFolder(this.props, focus, panes(), spaces(), machines()), kata_home: this.props.kata_home};
  }
  /** Follows the folder the focus moved to; true when it changed, which drops the runs read for the old one. */
  sync() {
    const next = this.location();
    if (JSON.stringify(next) === JSON.stringify(this.context)) return false;
    this.context = next; this.runs = null; this.version++; return true;
  }
  refresh(cx) {
    if (this.busy) { this.queued = true; return; }
    this.busy = true;
    const context = {...this.context}, version = this.version;
    cx.spawn(async cx => {
      try { const runs = runningCount(await run(exec, WORKER_ARGS, context)); if (version === this.version) this.runs = runs; }
      catch (error) { if (version === this.version) this.runs = {error}; }
      finally { this.busy = false; cx.notify(); if (this.queued) { this.queued = false; this.refresh(cx); } }
    });
  }
  render(cx) {
    if (!checking() && !this.pending && JSON.stringify(this.location()) !== JSON.stringify(this.context)) {
      this.pending = true;
      cx.timer.after(0, cx => { this.pending = false; if (this.sync()) this.refresh(cx); });
    }
    let worker; try { worker = workerState(terminals(), this.context.machine); } catch { worker = workerState(null); }
    const state = {worker, runs: this.runs, machine: this.context.machine};
    if (this.props.detail) return renderWorkerDetail(state, theme(), {close: () => closeOverlay(this.props.overlay)});
    return renderWorkerRow(state, theme(), {open: () => openOverlay({mod: 'kata-herdr', kind: 'popup', ...WORKER_POPUP, props: {view: 'worker', detail: true, ...this.context}})});
  }
}
