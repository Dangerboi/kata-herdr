// kata-herdr: tern-kata's Pane drawn natively in Herdr. The Pane runs in `tern-kata serve`; this mod is a TSP host that
// keeps the node tree the Pane sends and draws it with GPUI (render.js). The same mod is the layout's Worker block
// (view/worker-block.js), the Open Kata issue… dialog (open-issue.js) and the Update kata-herdr tab (update.js), chosen by
// its props.

import { View, div } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle, InputState, Input, TextareaState, Textarea } from "gpui-base";
import { exec, focused, hc, home, machines, nextCommand, notify, panes, props as herdrProps, run as runCommand, setShared, settings, shared, spaces, theme, checking } from "herdr";
import { WebSocket } from "websocket";
import { TspHost, encodeKey } from "./tsp.js";
import { Renderer, str, tone, pressSpot, CONTEXT_MENU_WIDTH } from "./render.js";
import { detailSubject, dropEvent, scrollTarget, scrollerOf } from "./logic.js";
import { resolveFolder, spaceOf } from "./lib/folder.js";
import { anchorPane, kataSplit } from "./lib/link-routing.js";
import { SERVE_NAME, endpointPath, serveQuery } from "./lib/serve.js";
import { localUrl, sshTarget, tunnelArgs, tunnelName, tunnelPort, tunnels, urlPort } from "./lib/remote.js";
import { WorkerBlock } from "./view/worker-block.js";
import { OpenIssueDialog } from "./open-issue.js";
import { UpdatePane, watchReleases } from "./update.js";
import { readEndpoint, serveAlive, stopStaleServe, stopping, watchServe } from "./restart.js";

// PROTOCOL is the serve protocol this mod speaks: the endpoint file and the connection carry serve's, and a mismatch stops
// here with a message instead of a Pane drawn wrong. Keep it equal to serveProtocol in cmd/tern-kata/serve.go.
const PROTOCOL = 3;
const CELL = { w: 8, h: 20 };
const LINE_PX = 20;
const KINDS = ["col", "row", "card", "section", "text", "md", "code", "badge", "button", "icon", "spacer", "rule", "kbd", "input",
  "editor", "field", "list", "item", "table", "overlay", "empty", "select", "switch", "tabs", "toast", "progress", "calendar"];
// What this renderer draws that the Pane would otherwise gate on Tern's version (cmd/tern-kata: clientGates). It draws no
// in-place doc, so tern-kata.doc is not listed and the Pane sends the body as Markdown.
const FEATURES = ["tern-kata.hidden-menu-items", "tern-kata.outside"];
// A connection that ran this long before it dropped reconnects after BACKOFF_MS; a brief drop waits 2 s, the next 4 s, and
// the BRIEF_LIMIT-th waits for a key.
const STEADY_MS = 10000;
const BACKOFF_MS = 1000;
// Serve cuts a Pane that sends nothing for a while (cmd/tern-kata/serve.go serveSilence); the heartbeat says the mod is still
// here. A Herdr reload stops the old build's timers, so the old Pane ends without a close().
const HEARTBEAT_MS = 15000;
// How long connect waits for a serve it started, and how often a start that failed (an old serve still closing its Panes
// holds the hc name and the lock) is tried again.
const START_WAIT_MS = 20000;
const START_RETRY_MS = 1000;
// A connection that drops within STEADY_MS this many times in a row (a serve or Pane that fails the same way each time) is
// left down until a key or a click.
const BRIEF_LIMIT = 3;
// A Pane whose space's machine can't be reached tries again this often, and at once on a key or a click.
const UNREACHABLE_RETRY_MS = 30000;
// A press this recent opened the overlay that shows now (the More button), so the overlay opens at it.
const FRESH_PRESS_MS = 1000;
// Edits the Pane has not echoed once nothing was typed in the field for this long are taken as echoed: the Pane coalesced
// them into a frame of later text.
const ECHO_MS = 3000;
// How long a scroll mark (scrollBy) is drawn: long enough for the layout that scrolls to it, also on a busy machine.
const SCROLL_MARK_MS = 1000;
// A scroll op this soon after the last one counts from that one's target when the offset hasn't moved yet: later, the area
// was most likely laid out and scrolled back.
const SCROLL_SETTLE_MS = 150;
// The detail column's list (internal/view/detail.go DetailScrollID): one id for every Issue, job and run shown there.
const DETAIL_LIST = "main.columns.detail.viewport";
// Chords a native field keeps for its own editing (copy, paste, select all, undo, redo); every other Ctrl chord, Ctrl+X
// included (the Pane binds it in the step editor), goes to the Pane, as from Tern.
const FIELD_CHORDS = new Set(["c", "v", "a", "z", "y"]);

/** hc's JSON answer as {value}, or {error} saying why there is none. */
async function hcJson(args) {
  const failed = (why) => ({ error: `\`hc ${args.join(" ")}\` failed: ${String(why).trim()}` });
  try {
    const r = await hc(args);
    return r.code === 0 ? { value: JSON.parse(r.stdout) } : failed(r.stderr || r.stdout || `exit ${r.code}`);
  } catch (e) {
    return failed(e?.message ?? e);
  }
}

// Every Kata pane on screen gets the palette's Open Kata command; the first to take it opens the pane, and the others see its
// claim. Herdr gives a command no id, so the same command again within OPEN_CLAIM_MS of the first is taken as the same one.
const OPEN_KEY = "kata-herdr.open";
const OPEN_CLAIM_MS = 1000;

/** The view a mod command opens a Kata pane on: "" for Open Kata, "inbox" for Open Kata Inbox; null for another command. */
export function openCommand(command) {
  const open = String(command).match(/^(?:kata-herdr\.)?(open|open-inbox)$/)?.[1];
  return open === "open-inbox" ? "inbox" : open ? "" : null;
}

/**
 * Open Kata and Open Kata Inbox (palette): a Kata pane beside the focused pane, on its folder. The folder goes into the new
 * pane's props, so a restored pane opens on it again rather than on whatever has the focus then.
 */
export function openKata(view) {
  const now = Date.now();
  const claims = shared(OPEN_KEY);
  const last = claims && typeof claims === "object" ? claims[view] : null;
  if (typeof last === "number" && now - last >= 0 && now - last < OPEN_CLAIM_MS) return;
  setShared(OPEN_KEY, { ...(claims && typeof claims === "object" ? claims : {}), [view]: now });
  const focus = focused();
  const anchor = anchorPane(focus, panes());
  if (!anchor) {
    notify({ title: "Focus a terminal, then try again.", level: "error" });
    return;
  }
  const location = { ...resolveFolder({}, focus, panes(), spaces(), machines()), space: focus?.space ?? null };
  runCommand("pane.split", kataSplit(anchor, location, view ? { view } : {}));
}

export default class KataHerdr extends View {
  init(initial, cx) {
    const props = { ...(initial || {}), ...(herdrProps() || {}) };
    // One mod, four parts: the layout's Worker block, the Update kata-herdr tab, the Open Kata issue… dialog (mod.open gives
    // it no view), or a Pane.
    if (props.view === "worker") this.part = new WorkerBlock(props, cx);
    else if (props.view === "update") this.part = new UpdatePane(props, cx);
    else if (props.overlay && !props.view && !props.issue) this.part = new OpenIssueDialog(props, cx);
    if (this.part) return;
    this.props = props;
    this.location = resolveFolder(props, focused(), panes(), spaces(), machines());
    this.handle = cx.focus_handle();
    this.status = "starting";
    this.host = null;
    this.sock = null;
    this.size = null;
    this.workspace = null;
    this.reopen = null; // resolves the wait after a quit or a refusal: a key or a click opens the Pane again
    this.waiting = null; // why the Pane waits for reopen: "quit", "failed", "unreachable"…
    this.sentDark = null;
    this.origin = { x: 0, y: 0 };
    this.lastPress = { x: 0, y: 0 }; // in window px, from the view's origin
    this.lastPressAt = 0;
    this.heartbeat = null; // the timer task of the open socket's heartbeat
    this.renderer = new Renderer(this);
    this.fields = new Map();
    this.scrolls = new Map();
    this.resetSession();
    if (checking()) return;
    cx.spawn(async (cx) => {
      for (;;) {
        const c = String(await nextCommand());
        if (c === "focus") this.handle.focus();
        const view = openCommand(c);
        if (view !== null) openKata(view);
        // `herdr-app do kata-herdr.key-<name>` types a key and `kata-herdr.click-<text>` clicks the button whose text starts
        // with <text>, so the Pane can be driven without a person at the keyboard.
        const key = c.match(/(?:^|\.)key-(.+)$/)?.[1];
        if (key && this.reopen) this.reopen(); // as a typed key does while the Pane is closed
        else if (key && this.host) {
          // A chord such as ctrl+d: the modifiers before the last +, the key after it.
          const parts = key.length > 1 ? key.split("+") : [key];
          const name = parts.pop() || "+";
          const mods = { control: parts.includes("ctrl"), alt: parts.includes("alt"), shift: parts.includes("shift"), platform: parts.includes("cmd") };
          this.write("i", encodeKey(name, mods) ?? name);
        }
        const click = c.match(/(?:^|\.)click-(.+)$/)?.[1];
        if (click && this.host) {
          const button = this.host.nodes().find((n) => n.k === "button" && str(n.p.text ?? n.p.label ?? n.p.title).startsWith(click));
          if (button) this.renderer.action(button, button.p.actions?.click);
        }
      }
    });
    cx.spawn(async (cx) => this.run(cx));
    watchReleases(cx);
    watchServe(cx, () => !props.bin && !this.location?.machine);
  }

  async close() {
    if (this.part) return this.part.close?.();
    for (const f of this.fields.values()) f.state.release();
    this.fields.clear();
    this.releaseScrolls();
    await this.closeSocket();
  }

  releaseScrolls() {
    for (const handle of this.scrolls.values()) handle.release();
    this.scrolls.clear(); // list id -> its ScrollHandle
  }

  /** Forgets what belonged to the last Pane: a new connection is a new Pane, whose node ids and toast keys start over. */
  resetSession() {
    if (this.fieldKeyboard) this.handle.focus(); // the field that had the keyboard is released below
    for (const f of this.fields.values()) f.state.release();
    this.fields.clear(); // node id -> { state, multi, paneText, pending, lastEditAt } for natively edited fields
    this.fieldKeyboard = null; // the native field that has the keyboard
    this.releaseScrolls();
    this.detailShown = null; // what the detail showed last (detailSubject)
    this.selected = new Map(); // list id -> the selected item last scrolled to
    this.scrollMarks = new Map(); // list id -> {from, top, height, asked}: the scroll under way (scrollBy)
    this.collapsed = new Map();
    this.months = new Map();
    this.toastGone = new Set();
    this.toastsTimed = new Set();
    this.overlayAt = new Map(); // anchored overlay id -> where it opens, null for centred
    this.pressedInside = new Set();
    this.drag = null;
    this.dragAt = null;
    this.dragMoved = false;
    this.dropOver = null;
    this.dropClaimed = false;
    this.menu = null;
    this.sent = { cols: 0, rows: 0 };
    this.chain = Promise.resolve(); // a write stuck on the old socket does not hold up the new one's
  }

  closeSocket() {
    const sock = this.sock;
    this.sock = null;
    this.heartbeat?.cancel();
    this.heartbeat = null;
    return sock ? sock.close().catch(() => {}) : Promise.resolve();
  }

  // Connection: find or start serve and connect. A dropped connection (serve stopped or gone) reconnects on its own; a Pane
  // that quit or failed, a serve that does not start, a connection that keeps dropping soon after it opens, and a serve of
  // another protocol wait for a key or a click.

  async run(cx) {
    let brief = 0;
    let last = null;
    for (;;) {
      let ended;
      let began = 0;
      this.relocate();
      // The location this connection is for: the Board block's follow() replaces this.location, and a connection for the old
      // one ends at once. Drops at another location, also one left during a backoff, say nothing about this one.
      const at = this.location;
      if (at !== last) brief = 0;
      last = at;
      try {
        const sock = await this.connect(cx, at);
        if (sock && this.location !== at) await sock.close().catch(() => {});
        else if (sock) {
          began = Date.now();
          ended = await this.serve(cx, sock);
        } else ended = "refused";
      } catch (e) {
        this.status = `${e?.message ?? e}`;
        ended = e?.unreachable ? "unreachable" : e?.unstarted ? "unstarted" : "dropped";
      }
      await this.closeSocket();
      this.host = null;
      this.resetSession();
      if (this.location !== at) continue; // the Board block follows the focus: a Pane for its folder, at once
      const ran = began ? Date.now() - began : 0;
      brief = ended === "dropped" && ran <= STEADY_MS ? brief + 1 : 0;
      if (ended === "dropped" && brief < BRIEF_LIMIT) {
        cx.notify();
        await this.sleep(cx, BACKOFF_MS * 2 ** brief);
        this.status = `reconnecting (${this.status})`;
        cx.notify();
        continue;
      }
      if (ended === "quit") this.status = "tern-kata quit";
      else if (ended === "failed") this.status = `tern-kata's Pane failed: ${this.status}`;
      else if (ended === "dropped") this.status = `the connection to tern-kata serve dropped ${brief} times in a row soon after it opened (${this.status})`;
      const retry = ended === "unreachable" ? ` Trying again every ${UNREACHABLE_RETRY_MS / 1000} s; press a key or click to try now.` : " Press a key or click to open it again.";
      this.status = `${this.status.replace(/[.\s]+$/, "")}.${retry}`;
      cx.notify();
      this.waiting = ended;
      await new Promise((resolve) => {
        this.reopen = resolve;
        if (ended === "unreachable") cx.timer.after(UNREACHABLE_RETRY_MS, () => resolve());
      });
      this.reopen = null;
      this.waiting = null;
      brief = 0;
    }
  }

  /** The folder a Pane at `at` asks serve for: on another machine none, so serve uses its own working folder there. */
  folder(at) {
    return at.folder || (at.machine ? "" : home());
  }

  /**
   * A pane whose props name its place (a link, Open Kata, the dialog) resolves it again before each connection, once this
   * client lists its space or its machine: they can arrive after the pane was restored. While neither is listed (the machine
   * went away) the pane keeps the place it had. One that took its folder from the focus keeps it.
   */
  relocate() {
    const p = this.props;
    if (!Object.hasOwn(p, "folder") && !Object.hasOwn(p, "machine") && !Object.hasOwn(p, "space")) return;
    const listed = machines();
    if (p.space && !spaceOf(spaces(), p.space) && !(p.machine && listed.some((m) => m.name === p.machine))) return;
    const next = resolveFolder(p, focused(), panes(), spaces(), listed);
    if (next.folder !== this.location.folder || next.machine !== this.location.machine) this.location = next;
  }

  /** The layout's Board block follows the focused terminal: when that terminal's folder or machine changes, the Pane closes
   *  and opens again for it. A Pane opened in a tab or by a link keeps the folder it opened with. */
  follow(cx) {
    if (this.props.view !== "board" || Object.hasOwn(this.props, "folder") || checking()) return;
    const focus = focused();
    if (!focus?.cwd) return; // the focus is on a mod or nothing: keep the folder
    const next = resolveFolder(this.props, focus, panes(), spaces(), machines());
    if (next.folder === this.location.folder && next.machine === this.location.machine) return;
    this.location = next;
    if (!this.sock) {
      // A Board that waits after a failure tries the new folder at once; one the person quit stays quit. One that is
      // connecting sees the new location when its connection opens (run).
      if (this.waiting !== "quit") this.reopen?.();
      return;
    }
    cx.timer.after(0, () => this.closeSocket());
  }

  async sleep(cx, ms) {
    await new Promise((resolve) => cx.timer.after(ms, () => resolve()));
  }

  /**
   * The machine serve runs on for the Pane at `at` (null: this one) and its home, where serve keeps its endpoint file. A
   * machine that can't be reached throws `unreachable`.
   */
  async where(at) {
    const machine = at.machine ?? null;
    if (!machine) return { machine, home: home() };
    const r = await exec("printenv", ["HOME"], { on: machine }).catch((e) => ({ code: -1, stderr: `${e?.message ?? e}` }));
    const remoteHome = r.code === 0 ? String(r.stdout).trim() : "";
    if (!remoteHome) throw Object.assign(new Error(`${machine} didn't answer: ${String(r.stderr || r.stdout || "").trim()}`), { unreachable: true });
    return { machine, home: remoteHome };
  }

  /** A socket to serve for the Pane at `at`, or null when a running serve speaks another protocol (the status says why). */
  async connect(cx, at) {
    const where = await this.where(at);
    const tunnel = { attempt: 0, started: null, error: null, targetError: null, exited: false, next: 0, target: null };
    let started = null;
    let nextStart = 0;
    let running = false; // the last pass found the machine's serve running: the tunnel, not serve, is what failed
    let versionChecked = false;
    for (const until = Date.now() + START_WAIT_MS; Date.now() < until; ) {
      if (this.location !== at) return null; // the Board moved on: run opens a Pane for the new location
      const found = await readEndpoint(where);
      // A serve stopped for an older tern-kata (here or by another pane) may still be closing its Panes: its endpoint is taken
      // as gone, and the start below retries until hc frees the name.
      const ep = stopping(where, found) ? null : found;
      running = false;
      // Before the protocol check: a serve from an older tern-kata that speaks another protocol is restarted too.
      if (ep && !versionChecked) {
        versionChecked = true;
        const restart = await stopStaleServe(where, this.props.bin, ep);
        if (restart && !restart.error) {
          this.status = `restarting tern-kata serve: v${restart.from} → v${restart.to}`;
          cx.notify();
          continue;
        }
      }
      if (ep) {
        if (ep.protocol !== PROTOCOL) {
          if (await serveAlive(ep.pid, where, this.props.bin)) {
            const there = where.machine ? ` on ${where.machine}` : "";
            this.status = `A tern-kata serve ${ep.version ?? ""} speaking protocol ${ep.protocol ?? "0"} still runs (process ${ep.pid}${there}); this mod speaks ${PROTOCOL}. Stop it with \`hc kill ${SERVE_NAME}\`${there}, or install the mod and tern-kata from the same release.`;
            return null;
          }
          // A serve that is gone left its file behind; the one started below takes the lock and writes its own.
        } else if (!where.machine) {
          try {
            return await this.open(ep, at);
          } catch {
            // A stale endpoint: serve is gone. Start it below.
          }
        } else if (await serveAlive(ep.pid, where, this.props.bin)) {
          running = true;
          const sock = await this.throughTunnel(cx, at, where, ep, tunnel);
          if (sock) return sock;
        }
      }
      if (!running && (!started || started.error) && Date.now() >= nextStart) {
        this.status = where.machine ? `starting tern-kata serve on ${where.machine}` : "starting tern-kata serve";
        cx.notify();
        // hc keeps live terminal names unique, so a second start while one serve runs fails here instead of racing it; --rm
        // frees the name once serve exits.
        // The bin prop names a tern-kata other than the one on the PATH (a build to try), on the machine serve runs on.
        const on = where.machine ? ["--on", where.machine] : [];
        started = await exec("hc", ["run", ...on, "--name", SERVE_NAME, "--bg", "--rm", "--no-parent", "--", this.props.bin ?? "tern-kata", "serve", "--endpoint-file", endpointPath(where.home)])
          .then((r) => ({ error: r.code === 0 ? null : (r.stderr || r.stdout).trim() }), (e) => ({ error: `${e?.message ?? e}` }));
        nextStart = Date.now() + START_RETRY_MS;
      }
      await this.sleep(cx, 200);
    }
    if (this.location !== at) return null;
    const why = running && tunnel.error ? `the tunnel to ${where.machine} did not open: ${tunnel.error}`
      : running && tunnel.exited ? `the ssh tunnel to tern-kata serve on ${where.machine} ended as it started, on ${tunnel.attempt} local ports: check that \`ssh ${tunnel.target}\` logs in here without a prompt`
      : running && tunnel.target ? `the tunnel to tern-kata serve on ${where.machine} did not open: check that \`ssh ${tunnel.target}\` logs in here without a prompt`
      : `tern-kata serve did not start${started?.error ? `: ${started.error}` : ""}`;
    const err = new Error(why);
    err.unstarted = true;
    throw err;
  }

  /**
   * A socket to the machine's serve through this machine's end of its tunnel, or null while the tunnel is not up yet. Panes
   * for one machine share the tunnel to its serve: its hc name says the local port. With none, this starts one (and stops
   * tunnels to that machine's earlier serves). A tunnel that ended as it started (a local port another program holds, an ssh
   * that can't log in) is tried again on another port each START_RETRY_MS.
   */
  async throughTunnel(cx, at, where, ep, tunnel) {
    const { machine } = where;
    const rport = urlPort(ep.url);
    if (!rport) {
      tunnel.error = `serve's endpoint names no port: ${ep.url}`;
      return null;
    }
    // The error is the latest pass's: a listing that failed once and then read fine is no reason; the ssh target's is, until
    // a target is found.
    const live = await hcJson(["ls", "--json"]);
    tunnel.error = live.error ?? tunnel.targetError ?? null;
    if (live.error) return null; // nothing starts without knowing which tunnels run
    const [current, ...rest] = tunnels(live.value, machine, rport);
    const usable = current?.rport === rport ? current : null;
    for (const stale of usable ? rest : [current, ...rest].filter(Boolean)) await hc(["kill", stale.name]).catch(() => null);
    if (usable) {
      try {
        return await this.open({ ...ep, url: localUrl(ep.url, usable.lport) }, at);
      } catch {
        return null; // the tunnel is still opening
      }
    }
    if (tunnel.started) {
      tunnel.exited = true; // the tunnel this connect started is gone: its port is taken or ssh can't log in
      tunnel.started = null;
    }
    if (Date.now() < tunnel.next) return null;
    tunnel.next = Date.now() + START_RETRY_MS;
    this.status = `opening a tunnel to tern-kata serve on ${machine}`;
    cx.notify();
    const listing = await hcJson(["machine", "ls", "--json"]);
    const { target, error } = listing.error ? { error: listing.error } : sshTarget(listing.value, machine);
    tunnel.error = tunnel.targetError = error ?? null;
    if (error) return null;
    tunnel.target = target;
    const lport = tunnelPort(machine, rport, tunnel.attempt++);
    const name = tunnelName(machine, rport, lport);
    const r = await hc(tunnelArgs({ name, target, lport, rport })).catch((e) => ({ code: -1, stderr: `${e?.message ?? e}` }));
    // A start refused because another Pane's tunnel took the name meanwhile is fine: the next listing finds that one.
    tunnel.started = r.code === 0 ? name : null;
    return null;
  }

  open(ep, at) {
    return WebSocket.connect(`${ep.url}?${serveQuery({ token: ep.token, protocol: PROTOCOL, folder: this.folder(at), props: this.props })}`);
  }

  /**
   * Runs one Pane on sock and says how it ended: "quit" (it closed its surface), "failed" (serve sent why) or "dropped" (a
   * cut with neither: serve stopped or is gone). cmd/tern-kata/serve.go servePane ends the connection these ways.
   */
  async serve(cx, sock) {
    this.sock = sock;
    const { cols, rows } = this.grid();
    this.sent = { cols, rows };
    this.sentDark = !!settings().dark;
    this.host = new TspHost({
      send: (s) => this.write("i", s),
      hello: { term: "herdr", ver: "", kinds: KINDS, features: FEATURES, cols, cell: CELL, dark: this.sentDark },
    });
    this.write("r", String(rows));
    this.heartbeat = cx.timer.every(HEARTBEAT_MS, () => this.write("p", ""));
    this.status = "connected";
    cx.notify();
    let failure = null;
    for (;;) {
      let m;
      try {
        m = await sock.read();
      } catch (e) {
        if (failure) {
          this.status = failure;
          return "failed";
        }
        this.status = `${e?.message ?? e}`;
        return this.host.everOpened && this.host.surfaces.size === 0 ? "quit" : "dropped";
      }
      // serve's output is binary; its one text message names why the Pane failed.
      if (typeof m === "string") {
        failure = m;
        continue;
      }
      if (this.host.feed(m)) {
        this.afterFrame(cx);
        cx.notify();
      }
    }
  }

  /**
   * Queues a message to the socket open now; one queued for an earlier socket goes nowhere. Messages go as text: Herdr
   * 0.1.18 on Windows sends a Uint8Array as an empty binary message, and serve reads either kind as bytes.
   */
  write(tag, text) {
    const sock = this.sock;
    if (!sock) return;
    const frame = tag + text;
    this.chain = this.chain.then(() => sock.write(frame)).catch(() => {});
  }

  grid() {
    const zoom = settings().zoom || 1;
    const w = (this.size?.width ?? 960) / zoom;
    const h = (this.size?.height ?? 800) / zoom;
    return { cols: Math.max(20, Math.floor(w / CELL.w)), rows: Math.max(5, Math.floor(h / CELL.h)) };
  }

  /** Sends the rows first, then the width, so the Pane reads the new rows when it lays out for the new width. */
  resized() {
    if (!this.host) return;
    const { cols, rows } = this.grid();
    if (rows !== this.sent.rows) {
      this.write("r", String(rows));
      this.sent.rows = rows;
    }
    const sf = this.host.surfaceID();
    if (cols !== this.sent.cols && sf) {
      this.host.event({ ev: "resize", sf, cols, cell: CELL, visible: true });
      this.sent.cols = cols;
    }
  }

  /**
   * Runs a scroll op. Herdr scrolls an area only to one of its direct children, by the least that shows it, so the list draws
   * an invisible child as high as its visible part at the place to scroll to (render.js list), and this asks for that one.
   * Until that is laid out the handle still gives the old offset, so an op that comes meanwhile counts from the mark.
   * A reveal shows a list's own child (the card just selected); Herdr gives no position for a node deeper in one.
   */
  scrollBy(cx, { id, by }) {
    const node = this.host.findNode(id);
    const list = scrollerOf(by === "reveal" ? node?.parent : node);
    const handle = list && this.scrolls.get(list.id);
    if (!handle) return;
    const shown = list.c.filter((c) => !c.p.hidden);
    if (by === "reveal") {
      const at = shown.indexOf(node);
      if (at >= 0) handle.scroll_to_item(at);
      return;
    }
    const from = handle.offset().y;
    const height = handle.viewport_size().height;
    const under = this.scrollMarks.get(list.id);
    const at = under && under.from === from && Date.now() - under.asked < SCROLL_SETTLE_MS ? under.top : from;
    const top = scrollTarget(by, at, handle.content_size().height, height);
    if (top === at && (!under || under.top === top)) return; // a mark elsewhere may still be waiting for its layout
    const mark = { from, top, height, asked: Date.now() };
    this.scrollMarks.set(list.id, mark);
    handle.scroll_to_item(shown.length);
    // A mark left behind would keep the area as long as it was after its content got shorter.
    cx.timer.after(SCROLL_MARK_MS, (cx) => {
      if (this.scrollMarks.get(list.id) !== mark) return;
      this.scrollMarks.delete(list.id);
      cx.notify();
    });
  }

  /** State that host calls create, made outside render: scroll handles, native fields, toast timers. */
  afterFrame(cx) {
    this.resized(); // a width change while the surface was opening goes out now
    const live = new Set();
    const overlays = new Set();
    for (const n of this.host.nodes()) {
      if (n.k === "list") {
        // The detail starts at its top when it shows something else; a new handle does that also while the pane is hidden.
        const shows = n.id === DETAIL_LIST ? detailSubject(n) : null;
        if (shows && shows !== this.detailShown) {
          this.detailShown = shows;
          this.scrolls.get(n.id)?.release();
          this.scrolls.delete(n.id);
          this.scrollMarks.delete(n.id);
        }
        let handle = this.scrolls.get(n.id);
        if (!handle) {
          handle = ScrollHandle.new();
          this.scrolls.set(n.id, handle);
        }
        // Only a new selection scrolls: a refresh leaves where the person scrolled to.
        if (n.p.selected && this.selected.get(n.id) !== n.p.selected) {
          this.selected.set(n.id, n.p.selected);
          const at = n.c.filter((c) => !c.p.hidden).findIndex((c) => c.id === n.p.selected);
          if (at >= 0) handle.scroll_to_item(at);
        }
      }
      if ((n.k === "input" || n.k === "editor") && this.native(n)) {
        live.add(n.id);
        this.syncField(n);
      }
      if (n.k === "toast" && n.p.ttl && !this.toastsTimed.has(n.id)) {
        this.toastsTimed.add(n.id);
        const gone = this.toastGone; // this Pane's: a later Pane's toast of the same key is another toast
        cx.timer.after(n.p.ttl, (cx) => {
          gone.add(n.id);
          cx.notify();
        });
      }
      if (n.k === "overlay") {
        overlays.add(n.id);
        if (!this.overlayAt.has(n.id)) {
          // An anchored overlay opens at the press that opened it, when one just did (the More button); else centred.
          const fresh = Date.now() - this.lastPressAt < FRESH_PRESS_MS;
          this.overlayAt.set(n.id, fresh ? { ...this.lastPress } : null);
        }
      }
    }
    for (const op of this.host.takeScrolls()) this.scrollBy(cx, op);
    // An overlay that closed opens again where its next press is: every card's menu has the same id.
    for (const id of this.overlayAt.keys()) if (!overlays.has(id)) this.overlayAt.delete(id);
    let lostKeyboard = false;
    for (const [id, f] of this.fields) {
      if (!live.has(id)) {
        f.state.release();
        this.fields.delete(id);
        if (this.fieldKeyboard === id) {
          this.fieldKeyboard = null;
          lostKeyboard = true;
        }
      }
    }
    // Move the keyboard between the Pane and its focused field only while this view has it: a frame never takes the keyboard
    // from another pane. A field under a modal overlay is drawn, not edited, so the view takes the keyboard meanwhile.
    if (this.handle.is_focused() || this.fieldKeyboard || lostKeyboard) {
      const f = this.host.focus && this.editable(this.host.focus) && this.fields.get(this.host.focus);
      if (f && this.fieldKeyboard !== this.host.focus) f.state.focus();
      else if (!f && (this.fieldKeyboard || lostKeyboard)) this.handle.focus();
    }
  }

  /** Whether the field with this id takes edits now: one on an overlay only while that overlay is on top; any other unless a modal overlay shows. */
  editable(id) {
    const on = (n) => n.id === id || (n.c ?? []).some(on);
    const layer = this.host.region("layer");
    const top = this.topOverlay();
    if (layer && on(layer)) return !top || on(top); // a field on an overlay under the top one is drawn, not edited
    return !this.modalShown();
  }

  // Native fields. A field without a mode takes Tern's native editing (the Pane announces the edit feature): GPUI edits the
  // text and each change goes to the Pane as an edit event. A field with a mode (every single-line input of tern-kata) is
  // edited by the Pane from keys, so it is drawn, not edited.

  native(n) {
    return !n.p.mode && !n.p.readonly;
  }

  syncField(n) {
    let f = this.fields.get(n.id);
    const text = n.p.text ?? "";
    if (!f) {
      const multi = n.k === "editor";
      const opts = { placeholder: str(n.p.placeholder), value: text };
      const state = multi ? TextareaState.new({ ...opts, rows: Math.min(n.p.maxLines || 8, 8) }) : InputState.new(opts);
      if (multi) state.set_auto_grow(3, n.p.maxLines || 12);
      f = { state, multi, paneText: text, pending: [], lastEditAt: 0 };
      this.fields.set(n.id, f);
      this.place(f, n);
      state.on("change", () => this.fieldChanged(n.id));
      state.on("focus", () => {
        this.fieldKeyboard = n.id;
        if (this.host?.focus !== n.id) this.renderer.send({ ev: "focus", id: n.id });
      });
      state.on("blur", () => {
        if (this.fieldKeyboard === n.id) this.fieldKeyboard = null;
      });
      return;
    }
    // Only a change of the Pane's text counts: a frame that changes something else repeats the last text, which may be older
    // than what was typed since.
    if (text === f.paneText) return;
    f.paneText = text;
    // The Pane echoes each edit back as the field's text, in order: an echo of a value already typed past is not applied, or
    // it would undo the keys typed since.
    if (Date.now() - f.lastEditAt >= ECHO_MS) f.pending = [];
    const echo = f.pending.indexOf(text);
    if (echo >= 0) {
      f.pending.splice(0, echo + 1);
      return;
    }
    f.pending = [];
    if (text === f.state.value()) return;
    f.applying = true;
    f.state.set_value(text); // the Pane changed the text itself (a clear, an undo)
    this.place(f, n);
    f.applying = false;
  }

  /** Puts the field's caret and selection where the Pane says. */
  place(f, n) {
    const end = (n.p.text ?? "").length;
    const cursor = Math.min(n.p.cursor ?? end, end);
    const anchor = Math.min(n.p.anchor ?? cursor, end);
    f.state.set_selected_range({ start: Math.min(cursor, anchor), end: Math.max(cursor, anchor) });
  }

  fieldChanged(id) {
    const f = this.fields.get(id);
    if (!f || !this.host || f.applying) return;
    const now = f.state.value();
    const old = f.pending.length ? f.pending[f.pending.length - 1] : f.paneText;
    if (now === old) return;
    let from = 0;
    while (from < old.length && from < now.length && old[from] === now[from]) from++;
    let tail = 0;
    while (tail < old.length - from && tail < now.length - from && old[old.length - 1 - tail] === now[now.length - 1 - tail]) tail++;
    // Never cut a surrogate pair: the Pane refuses an edit whose ends fall inside one.
    if (from > 0 && isHigh(old.charCodeAt(from - 1))) from--;
    if (tail > 0 && isLow(old.charCodeAt(old.length - tail))) tail--;
    const cursor = f.state.selected_range().end;
    this.renderer.send({ ev: "edit", id, from, to: old.length - tail, text: now.slice(from, now.length - tail), cursor, len: old.length });
    f.pending.push(now);
    f.lastEditAt = Date.now();
  }

  field(n, t) {
    const p = n.p;
    const focusedHere = this.host.focus === n.id;
    const f = this.fields.get(n.id);
    const ring = focusedHere ? t.accent : tone(t, p.tone) ?? t.border;
    if (f && !this.renderer.inert) {
      const el = f.multi ? Textarea.new(f.state).min_h(LINE_PX * 3).py(4) : Input.new(f.state).h(26);
      return el.id(n.id).w_full().flex_none().px(8).rounded(6).border_1().border_color(ring).bg(t.raised).text_color(t.foreground);
    }
    // Drawn, with the caret and selection where the Pane says.
    const text = str(p.text);
    const cursor = p.cursor ?? text.length;
    const anchor = p.anchor ?? cursor;
    const [a, b] = [Math.min(cursor, anchor), Math.max(cursor, anchor)];
    const caret = () => div().w(1).h(16).bg(t.accent);
    let line = h_flex().flex_1().min_w(0).overflow_hidden().whitespace_nowrap().items_center()
      .when(!!p.mono, (e) => e.font_family(settings().font_family));
    if (!text) {
      line = line.when(focusedHere, (e) => e.child(caret())).child(h_flex().text_color(t.dim).children(this.renderer.spans(p.placeholder, t)));
    } else {
      line = line.child(div().child(text.slice(0, a)))
        .when(focusedHere && cursor === a, (e) => e.child(caret()))
        .when(b > a, (e) => e.child(div().bg(t.selection ?? t.selected).child(text.slice(a, b))))
        .when(focusedHere && cursor === b && b > a, (e) => e.child(caret()))
        .child(div().child(text.slice(b)))
        .when(!!p.ghost, (e) => e.child(div().text_color(t.dim).child(p.ghost)));
    }
    let el = h_flex().id(n.id).flex_none().gap(6).px(8).rounded(6).border_1().border_color(ring).bg(t.raised).items_center()
      .when(n.k === "editor", (e) => e.min_h(26 * 2).items_start().py(4)).when(n.k !== "editor", (e) => e.h(26))
      .when(!!p.icon, (e) => e.child(this.renderer.icon(p.icon, t, 13, t.muted)))
      .when(!!p.prefix, (e) => e.child(div().font_family(settings().font_family).text_color(t.muted).child(p.prefix)))
      .when(Array.isArray(p.prompt), (e) => e.children(this.renderer.spans(p.prompt, t)))
      .child(line)
      .when(!!p.unit || !!p.suffix, (e) => e.child(div().font_family(settings().font_family).text_color(t.muted).child(p.unit || p.suffix)));
    if (this.renderer.inert) return el;
    el = el.when(!!p.clear && !!text, (e) => e.child(div().id(`${n.id}.clear`).cursor_pointer().text_color(t.muted)
      .on_click(() => this.renderer.send({ ev: "action", id: n.id, act: "clear" })).child("⊗")));
    for (const b of p.buttons ?? []) {
      if (!b.act) continue;
      el = el.child(h_flex().id(`${n.id}.b.${b.act}`).gap(4).px(6).h(20).items_center().rounded(5).border_1().border_color(t.border)
        .when(!!b.disabled, (e) => e.opacity(0.5))
        .when(!b.disabled, (e) => e.cursor_pointer().on_click(() => this.renderer.send({ ev: "action", id: n.id, act: b.act })))
        .when(!!b.icon, (e) => e.child(this.renderer.icon(b.icon, t, 12)))
        .when(!!b.text, (e) => e.child(b.text)));
    }
    return el.cursor_text().on_click(() => {
      if (!focusedHere) this.renderer.send({ ev: "focus", id: n.id });
    });
  }

  // Keys go to the Pane as pty input, as Tern sends them. While a native field has the keyboard it edits the text itself and
  // keeps its editing chords (FIELD_CHORDS); the keys the Pane acts on around a field (Escape, Tab, other Ctrl and platform
  // chords, Enter in a one-line field) still go to the Pane. Copy, cut and select-all on the platform key stay with Herdr
  // everywhere, and outside a field paste (platform+V, Ctrl+Shift+V) goes to the Pane as a bracketed paste, which is how Tern
  // delivers one.
  key(e, cx) {
    if (this.reopen) {
      this.reopen();
      return;
    }
    const m = e.modifiers ?? {};
    const k = (e.key ?? "").toLowerCase();
    const paste = k === "v" && (m.platform || (m.control && m.shift));
    if (paste) {
      const text = cx.read_from_clipboard();
      if (text && !this.fieldKeyboard) this.write("i", `\x1b[200~${text}\x1b[201~`);
      return;
    }
    if (m.platform && (k === "c" || k === "x" || k === "a")) return;
    const f = this.fieldKeyboard && this.fields.get(this.fieldKeyboard);
    if (f) {
      const editing = (m.control || m.platform) && FIELD_CHORDS.has(k);
      const pass = !editing && (e.key === "escape" || e.key === "tab" || m.control || m.platform || (e.key === "enter" && !f.multi));
      if (!pass) return;
    }
    // A character typed with Alt (Option, AltGr) is text, not an Alt chord: the key's own letter would be the chord.
    const typed = e.key_char && !m.control && !m.platform && e.key !== "enter" && e.key !== "tab" && (!m.alt || e.key_char !== e.key);
    const bytes = typed ? e.key_char : encodeKey(e.key, m);
    if (bytes) this.write("i", bytes);
  }

  // Context menus: a right press on a node with actions.menu opens its entries at the pointer; a choice sends the entry's act.

  openMenu(node, entries, e, item = null) {
    const x = e.position.x - this.origin.x;
    const y = e.position.y - this.origin.y;
    this.menu = { node, entries: entries.filter((en) => !(typeof en === "object" && en?.hidden)), item, x, y };
  }

  menuView(t) {
    const menu = this.menu;
    const rows = [];
    const entry = (en, depth) => {
      if (en === "-" || en?.sep) {
        rows.push(div().flex_none().h(1).my(3).bg(t.border));
        return;
      }
      if (typeof en === "object" && en?.header) {
        rows.push(div().flex_none().px(8).pt(4).text_size(11).text_color(t.dim).child(str(en.header)));
        return;
      }
      const item = typeof en === "string" ? { id: en, label: en } : en;
      if (item.hidden) return;
      const disabled = !!item.disabled;
      let row = h_flex().id(`menu.${rows.length}`).flex_none().gap(8).items_center().h(24).pl(8 + depth * 12).pr(8).rounded(5)
        .when(item.checked != null, (e) => e.child(div().w(12).child(item.checked ? "✓" : "")))
        .when(!!item.icon, (e) => e.child(this.renderer.icon(item.icon, t, 13)))
        .child(div().flex_1().whitespace_nowrap().text_color(item.danger ? t.ansi1 : t.foreground).child(item.label ?? item.id))
        .when(Array.isArray(item.keys) && item.keys.length > 0, (e) => e.child(div().text_size(11).text_color(t.dim).child(item.keys.join(" "))));
      if (disabled || item.items) row = row.opacity(item.items ? 1 : 0.45);
      else {
        row = row.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => {
          const extra = {};
          if (menu.item) extra.item = menu.item;
          if (item.checked != null) extra.checked = !item.checked;
          this.renderer.action(menu.node, item.id, extra);
          this.menu = null;
          cx.notify();
        });
      }
      rows.push(row);
      for (const sub of item.items ?? []) entry(sub, depth + 1);
    };
    for (const en of menu.entries) entry(en, 0);
    // Opened at the press like an anchored overlay (render.js pressSpot), at most as tall as the room there: a scroll area
    // would size to nothing, as an auto-height one does.
    const { spot, room } = pressSpot(menu, this.size, CONTEXT_MENU_WIDTH, "start");
    return spot.child(
      v_flex().id("menu").min_w(CONTEXT_MENU_WIDTH).max_h(room).overflow_hidden()
        .p(4).gap(1).rounded(8).border_1().border_color(t.border).bg(t.popover).text_size(12.5)
        .on_mouse_down("left", () => this.pressedInside.add("menu"))
        .children(rows));
  }

  // Drag: the root follows the pointer across the window once a drag is armed (render.js dragSource), and the release
  // reorders within the drag container or sends the drop target's act.

  finishDrag() {
    const ev = this.dragMoved ? dropEvent((id) => this.host?.findNode(id), this.drag, this.dropOver) : null;
    this.drag = null;
    this.dragAt = null;
    this.dropOver = null;
    if (ev) this.renderer.send(ev);
  }

  /** Sends the outside act of every node a left press landed outside of, then forgets which nodes were pressed. */
  pressedOutside() {
    if (this.menu && !this.pressedInside.has("menu")) this.menu = null;
    for (const n of this.host?.nodes() ?? []) {
      const act = n.p.actions?.outside;
      if (act && n.k !== "overlay" && !this.pressedInside.has(n.id)) this.renderer.action(n, act);
    }
    this.pressedInside.clear();
  }

  // Theme helpers render.js uses.

  shade(alpha) {
    return this.fade(this.theme.foreground, alpha);
  }

  backdrop() {
    return this.fade(this.theme.canvas ?? this.theme.background, 0.7);
  }

  fade(color, alpha) {
    if (typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color)) {
      return color + Math.round(alpha * 255).toString(16).padStart(2, "0");
    }
    return color;
  }

  render(cx) {
    if (this.part) return this.part.render(cx);
    this.follow(cx);
    const t = theme();
    this.theme = t;
    const dark = !!settings().dark;
    const sf = this.host?.surfaceID();
    if (sf && dark !== this.sentDark) {
      this.host.event({ ev: "theme", sf, dark });
      this.sentDark = dark;
    }
    const root = v_flex()
      .id("kata-root")
      .track_focus(this.handle)
      .on_key_down((e, cx) => this.key(e, cx))
      .on_mouse_down("left", (e, cx) => {
        if (this.reopen) {
          this.reopen();
          return;
        }
        this.origin = { x: e.position.x - (e.local_position?.x ?? 0), y: e.position.y - (e.local_position?.y ?? 0) };
        this.lastPress = { x: e.position.x - this.origin.x, y: e.position.y - this.origin.y };
        this.lastPressAt = Date.now();
        if (!this.fields.has(this.host?.focus)) this.handle.focus();
        if (!this.drag) this.dragMoved = false;
        this.pressedOutside();
        cx.notify();
      })
      .on_mouse_move((e, cx) => {
        this.origin = { x: e.position.x - (e.local_position?.x ?? 0), y: e.position.y - (e.local_position?.y ?? 0) };
        if (this.drag && !this.dropClaimed && this.dropOver) {
          this.dropOver = null;
          cx.notify();
        }
        this.dropClaimed = false;
      })
      .on_hover((hovered, cx) => {
        // A release outside the view drops nothing: the target under the pointer is forgotten when it leaves.
        if (!hovered && this.dropOver) {
          this.dropOver = null;
          cx.notify();
        }
      })
      .on_window_mouse_move((e, cx) => {
        if (!this.drag) return;
        if (e.pressed_button !== "left") {
          this.drag = null;
          this.dragAt = null;
          this.dragMoved = false;
          cx.notify();
          return;
        }
        if (!this.dragMoved && Math.hypot(e.position.x - this.drag.x, e.position.y - this.drag.y) > 5) this.dragMoved = true;
        if (this.dragMoved) {
          this.dragAt = { x: e.position.x - this.origin.x, y: e.position.y - this.origin.y };
          cx.notify();
        }
      })
      .on_window_mouse_up("left", (e, cx) => {
        if (!this.drag) return;
        this.finishDrag();
        cx.notify();
      })
      .on_size_change((size, cx) => { this.size = size; this.resized(); cx.notify(); })
      .size_full()
      .min_h(0)
      .relative()
      .bg(t.background)
      .text_color(t.foreground)
      .text_size(13)
      .p(10)
      .gap(8);
    if (!this.host || this.host.surfaces.size === 0) {
      return root.child(div().text_color(t.muted).child(`tern-kata: ${this.status}`));
    }
    const main = this.host.region("main");
    const dock = this.host.region("dock");
    const layer = this.host.region("layer");
    const r = this.renderer;
    // GPUI hands a press to every element under the pointer, so while a modal overlay shows, the regions under it take none.
    r.inert = this.modalShown();
    root.child(v_flex().flex_1().min_h(0).gap(8).when(!!main, (el) => el.children(r.children(main, t))));
    if (dock) root.child(v_flex().flex_none().gap(4).pt(6).border_t_1().border_color(t.border).children(r.children(dock, t)));
    r.inert = false;
    if (layer && layer.c.length) {
      // An overlay under the top one (the card under its calendar) takes no press: a press there is outside the top one, and
      // the field under the pointer must not take the keyboard and move the Pane's focus.
      const top = this.topOverlay();
      root.children(layer.c.filter((n) => !n.p.hidden).map((n) => {
        r.inert = n.k === "overlay" && n !== top;
        return r.node(n, t);
      }));
      r.inert = false;
    }
    if (this.drag && this.dragMoved && this.dragAt) root.child(this.dragPreview(t));
    if (this.menu) root.child(this.menuView(t));
    return root;
  }

  /** Whether a modal overlay shows: the regions under it take no press and no edit. */
  modalShown() {
    return !!this.host?.region("layer")?.c.some((n) => !n.p.hidden && n.p.modal);
  }

  /** The overlay drawn on top, or null: the one that takes presses while others show. */
  topOverlay() {
    const shown = this.host?.region("layer")?.c.filter((n) => n.k === "overlay" && !n.p.hidden) ?? [];
    return shown[shown.length - 1] ?? null;
  }

  /** The dragged node drawn under the pointer, where the press took it, inert. */
  dragPreview(t) {
    const n = this.host.findNode(this.drag.id);
    if (!n) return div();
    const zoom = settings().zoom || 1; // pointer and bounds are in window px
    const r = this.renderer;
    r.inert = true;
    const el = r.node(n, t);
    r.inert = false;
    return div().absolute().left((this.dragAt.x - this.drag.dx) / zoom).top((this.dragAt.y - this.drag.dy) / zoom)
      .when(this.drag.w > 0, (e) => e.w(this.drag.w / zoom)).opacity(0.85).child(el);
  }
}

function isHigh(code) {
  return code >= 0xd800 && code <= 0xdbff;
}

function isLow(code) {
  return code >= 0xdc00 && code <= 0xdfff;
}
