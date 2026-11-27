// A one-row block: what hc shows about herdr-kata worker terminals, and what
// Kata has recorded about cron runs. It reports only those visible facts. A
// labeled live terminal is not proof of herdr-kata's PID lock, its project or
// its holds, and Kata has no "held" run status, so neither is claimed here.
// Standalone: Herdr stages each mod independently; cross-mod imports are not a supported dependency.
// Keep this response version guard aligned with kata-herdr/lib/kata.js.
import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { exec, terminals, spaces, theme, props, checking, openOverlay, closeOverlay } from "herdr";

// herdr-kata names its terminal and sets kata.worker to "herdr-kata-" plus 8 hex digits.
export const WORKER_LABEL = "kata.worker";
const WORKER_NAME = /^herdr-kata-[0-9a-f]{8}$/;
export const RUN_STATUSES = Object.freeze(["running", "succeeded", "failed", "cancelled", "unknown"]);
export const RUN_LIMIT = 100;
const REFRESH_MS = 15000;

// A supplied location is a pair: never combine a fixture or popup folder with
// the active space's machine (or vice versa). Null machine means this computer.
export function resolveContext(p, spaceList) {
  const explicit = Object.hasOwn(p, "folder") || Object.hasOwn(p, "machine");
  const space = explicit ? null : spaceList.find((s) => s.active);
  return { ...p, folder: explicit ? p.folder : space?.folder, machine: explicit ? (p.machine ?? null) : (space?.machine ?? null) };
}

function contextKey(p) {
  return JSON.stringify([p.folder ?? null, p.machine ?? null, p.project ?? null, p.kata_home ?? null]);
}

// Remote terminals carry a "<machine>/" address prefix; this computer's are bare.
export function machineOf(terminal) {
  if (typeof terminal?.machine === "string") return terminal.machine || null;
  const address = String(terminal?.address ?? "");
  const slash = address.indexOf("/");
  return slash > 0 ? address.slice(0, slash) : null;
}

// Worker terminals on one machine, from terminals() (or hc's list).
// state: "error" (no list), "none", "finished" (labeled, none live) or "live".
export function workerTerminals(list, machine = null) {
  if (!Array.isArray(list)) return { state: "error", live: [], finished: [] };
  const mine = list.filter((t) => machineOf(t) === (machine || null) && WORKER_NAME.test(String(t?.labels?.[WORKER_LABEL] ?? "")));
  const live = mine.filter((t) => t.state === "live");
  const finished = mine.filter((t) => t.state !== "live");
  return { state: live.length ? "live" : finished.length ? "finished" : "none", live, finished };
}

function firstLine(text) {
  return String(text ?? "").trim().split("\n")[0].slice(0, 200);
}

// An exec result from `kata cron run list --json`. Errors stay errors: a failed
// or unreadable call is never shown as "no runs".
export function runSummary(result) {
  if (!result || typeof result !== "object") return { state: "error", error: "no result from kata" };
  let body = null;
  try {
    body = JSON.parse(result.stdout);
  } catch {
    body = null;
  }
  if (result.code !== 0) {
    let error = body?.error?.message;
    if (!error) {
      try {
        error = JSON.parse(result.stderr)?.error?.message;
      } catch {
        error = null;
      }
    }
    return { state: "error", error: error || firstLine(result.stderr) || `kata exited ${result.code}` };
  }
  if (body?.kata_api_version !== 1) return { state: "error", error: `Unsupported kata JSON version: ${body?.kata_api_version ?? "missing"}` };
  if (!Array.isArray(body.runs)) return { state: "error", error: "kata returned no run list" };
  const counts = Object.fromEntries(RUN_STATUSES.map((s) => [s, 0]));
  let other = 0;
  for (const run of body.runs) {
    if (Object.hasOwn(counts, run?.status)) counts[run.status] += 1;
    else other += 1;
  }
  const open = body.runs.filter((r) => r?.status === "running" || r?.status === "unknown");
  return { state: "ok", total: body.runs.length, counts, other, more: Boolean(body.next_before_uid), open };
}

// Where to ask: props.project picks the project, else kata resolves it from folder.
// props.kata_home is for fixtures only (exec has no env option).
export function runListCall(p) {
  const args = ["cron", "run", "list", "--json", "--limit", String(RUN_LIMIT)];
  if (p?.project) args.push("--project", String(p.project));
  const options = { timeout: 10000 };
  if (p?.folder) options.cwd = p.folder;
  if (p?.machine) options.on = p.machine;
  if (p?.kata_home) return { command: "env", args: [`KATA_HOME=${p.kata_home}`, "kata", ...args], options };
  return { command: "kata", args, options };
}

export function workerText(w) {
  if (w.state === "error") return { mark: "?", text: "terminals unavailable", tone: "blocked" };
  if (w.state === "live") return { mark: "●", text: w.live.length > 1 ? `${w.live.length} worker terminals live` : "worker terminal live", tone: "working" };
  if (w.state === "finished") return { mark: "○", text: "worker terminal finished", tone: "dim" };
  return { mark: "○", text: "no worker terminal", tone: "dim" };
}

export function runsText(r) {
  if (!r || r.state === "loading") return { text: "runs …", tone: "dim" };
  if (r.state === "unset") return { text: "no project folder", tone: "dim" };
  if (r.state === "error") return { text: "runs unavailable", tone: "blocked" };
  if (r.total === 0) return { text: "no runs recorded", tone: "dim" };
  const parts = [];
  if (r.counts.running) parts.push(`${r.counts.running} running`);
  if (r.counts.unknown) parts.push(`${r.counts.unknown} unknown`);
  if (!parts.length) parts.push("none running");
  const text = parts.join(" · ") + (r.more ? ` (newest ${RUN_LIMIT})` : "");
  return { text, tone: r.counts.running ? "working" : r.counts.unknown ? "unknown" : "dim" };
}

export function statusLine(w, r) {
  const a = workerText(w);
  const b = runsText(r);
  return `${a.mark} ${a.text} · ${b.text}`;
}

function runName(run) {
  return run.workflow_name || run.job_name || run.occurrence_key || run.uid;
}

export default class KataWorker extends View {
  init(_props, cx) {
    this.input = { ...(props() ?? {}) };
    this.cfg = resolveContext(this.input, spaces());
    this.key = contextKey(this.cfg);
    this.generation = 0;
    this.runs = this.cfg.folder || this.cfg.project ? { state: "loading" } : { state: "unset" };
    this.busy = null;
    if (checking()) return;
    if (this.runs.state !== "unset") this.refresh(cx);
    cx.timer.every(REFRESH_MS, (cx) => this.refresh(cx));
  }

  syncContext() {
    const cfg = resolveContext(this.input, spaces());
    const key = contextKey(cfg);
    if (key === this.key) return false;
    this.cfg = cfg;
    this.key = key;
    this.generation++;
    this.busy = null;
    this.runs = cfg.folder || cfg.project ? { state: "loading" } : { state: "unset" };
    return true;
  }

  refresh(cx) {
    this.syncContext();
    if (!this.cfg.folder && !this.cfg.project) return;
    if (this.busy) return;
    const generation = this.generation;
    this.busy = generation + 1;
    const call = runListCall(this.cfg);
    cx.spawn(async (cx) => {
      let result;
      try {
        result = runSummary(await exec(call.command, call.args, call.options));
      } catch (e) {
        result = { state: "error", error: firstLine(e?.message ?? e) || "kata could not run" };
      }
      // A space can change while exec is in flight, before the next render.
      if (this.syncContext()) {
        this.refresh(cx);
        cx.notify();
        return;
      }
      if (generation !== this.generation) return;
      this.runs = result;
      this.busy = null;
      cx.notify();
    });
  }

  worker() {
    try {
      return workerTerminals(terminals(), this.cfg.machine);
    } catch {
      return workerTerminals(null);
    }
  }

  render(cx) {
    if (this.syncContext() && !checking() && this.runs.state !== "unset") {
      cx.spawn(async (cx) => { await cx.sleep(0); this.refresh(cx); });
    }
    return this.cfg.detail ? this.renderDetail() : this.renderRow();
  }

  renderRow() {
    const t = theme();
    const w = this.worker();
    const a = workerText(w);
    const b = runsText(this.runs);
    return h_flex().id("root").size_full().h(40).px(10).gap(6).items_center().text_size(12).bg(t.surface)
      .hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => {
        openOverlay({ mod: "kata-herdr-worker", kind: "popup", width: 380, height: 300, props: { ...this.cfg, detail: true } });
        this.refresh(cx);
      })
      .child(div().text_color(t[a.tone]).child(a.mark))
      .child(div().text_color(a.tone === "dim" ? t.muted : t.foreground).child(a.text))
      .child(div().text_color(t.dim).child("·"))
      .child(div().flex_1().truncate().text_color(b.tone === "dim" ? t.muted : t[b.tone]).child(b.text));
  }

  renderDetail() {
    const t = theme();
    const w = this.worker();
    const r = this.runs;
    const head = (text) => div().text_size(11).font_semibold().text_color(t.muted).child(text);
    const row = (key, left, right, tone) => h_flex().id(key).gap(8).child(div().flex_1().truncate().text_color(tone ?? t.foreground).child(left)).child(div().text_color(t.dim).child(right ?? ""));
    const terms = [...w.live, ...w.finished];
    const runRows = r.state === "ok"
      ? [
          row("counts", RUN_STATUSES.map((s) => `${r.counts[s]} ${s}`).join(" · ") + (r.other ? ` · ${r.other} other` : ""), null, t.muted),
          ...r.open.slice(0, 6).map((run) => row(`run-${run.uid}`, `${run.status} · ${runName(run)}`, run.issue_short_id ? `#${run.issue_short_id}` : run.executor_label ?? "", run.status === "running" ? t.working : t.unknown)),
          ...(r.open.length > 6 ? [div().text_color(t.dim).child(`${r.open.length - 6} more running or unknown`)] : []),
          ...(r.more ? [div().text_color(t.dim).child(`Counts cover the newest ${RUN_LIMIT} runs only.`)] : []),
        ]
      : [div().text_color(r.state === "error" ? t.blocked : t.muted).child(r.state === "error" ? `Kata error: ${r.error}` : runsText(r).text)];
    return v_flex().id("detail").size_full().p(12).gap(8).text_size(12).bg(t.popover).overflow_y_scrollbar()
      .child(head("WORKER TERMINAL (hc)"))
      .children(w.state === "error"
        ? [div().text_color(t.blocked).child("Terminal list unavailable.")]
        : terms.length
          ? terms.map((x) => row(`t-${x.address}`, `${x.address} · ${x.labels[WORKER_LABEL]}`, x.state, x.state === "live" ? t.working : t.muted))
          : [div().text_color(t.muted).child(`No terminal labeled ${WORKER_LABEL}=herdr-kata-… on ${this.cfg.machine ?? "this computer"}.`)])
      .child(div().text_size(11).text_color(t.dim).child("A labeled live terminal is what hc reports. It does not confirm the worker's lock, project or holds."))
      .child(head("KATA CRON RUNS"))
      .children(runRows)
      .child(h_flex().id("close").justify_end().child(div().id("close-btn").px(8).py(2).rounded(4).text_color(t.muted).hover((s) => s.bg(t.hover))
        .on_click(() => closeOverlay(props().overlay)).child("Close")));
  }
}
