// Updating kata-herdr from Herdr: the Update kata-herdr tab (props.view === 'update', from the palette or the release
// notification) runs the release installer for this platform, or `tern-kata update`, and says what it did; watchReleases,
// run by every Kata pane, looks for a newer release once an hour and posts one notification per release.
import { div } from 'gpui-kit';
import { h_flex, v_flex } from 'gpui-base';
import { appHome, checking, exec, home, notify, readTextFile, setShared, settings, shared, theme, window as herdrWindow } from 'herdr';
import { LATEST_VERSION_URL, MARKER, RELEASE_KEY, TERN_KATA_MIN, checkDue, installer, newer, notice, oneLiner, parseMarker, version } from './lib/release.js';
import { VERSION_ARGS, parseVersion } from './lib/serve.js';
import { stopStaleServe } from './restart.js';

// How often a Kata pane asks whether a check is due; the check itself runs at most hourly (CHECK_EVERY_MS).
const TICK_MS = 10 * 60 * 1000;
const INSTALL_TIMEOUT_MS = 600000;

const markerPath = () => `${appHome()}/mods/kata-herdr/${MARKER}`;
const platform = () => herdrWindow()?.platform ?? 'linux';

async function installed() {
  try { return parseMarker(await readTextFile(markerPath())); } catch { return null; }
}

/** The latest release's version, or {error}. */
async function latestRelease() {
  try {
    const r = await exec('curl', ['-fsSL', LATEST_VERSION_URL], {timeout: 30000});
    const v = r.code === 0 ? version(r.stdout) : null;
    return v ?? {error: (r.stderr || r.stdout || `curl exit ${r.code}`).trim()};
  } catch (e) {
    return {error: String(e?.message ?? e)};
  }
}

/** tern-kata on this computer: parseVersion's answer ({version: null} for a development build), or {error} when it doesn't run. */
async function ternKata() {
  try {
    const r = await exec('tern-kata', VERSION_ARGS, {timeout: 15000});
    if (r.code !== 0) return {error: (r.stderr || r.stdout || `exit ${r.code}`).trim()};
    return parseVersion(r.stdout);
  } catch (e) {
    return {error: String(e?.message ?? e)};
  }
}

const GO_INSTALL = 'go install github.com/Dangerboi/tern-kata/cmd/tern-kata@latest';

/**
 * Whether Update runs `tern-kata update` for t: a release build, or an older tern-kata that doesn't say and prints a release.
 * A development build is left alone even when `tern-kata update` would replace it (a dev-install build).
 */
function ternUpdates(t) {
  return !!t?.version && t.selfUpdate !== false;
}

function postNotice(state, mine) {
  const n = notice(state, mine);
  if (!n) return;
  notify(n);
  setShared(RELEASE_KEY, {...(shared(RELEASE_KEY) ?? {}), notified: version(state.latest)});
}

/** Runs in every Kata pane: an hourly release check shared by all of them, and one notification per newer release. */
export function watchReleases(cx) {
  if (checking()) return;
  const tick = async () => {
    const mine = await installed();
    const state = shared(RELEASE_KEY) ?? {};
    if (!checkDue(state, mine, Date.now())) return postNotice(state, mine);
    // Taken before the request, so the other panes don't check too.
    setShared(RELEASE_KEY, {...state, checked: Date.now()});
    const latest = await latestRelease();
    const next = {...(shared(RELEASE_KEY) ?? {}), ...(typeof latest === 'string' ? {latest} : {})};
    setShared(RELEASE_KEY, next);
    postNotice(next, mine);
  };
  void tick();
  cx.timer.every(TICK_MS, () => void tick());
}

export class UpdatePane {
  constructor(props, cx) {
    this.props = props;
    this.mine = undefined; // the installer's marker, null for a copy it didn't install, undefined while read
    this.latest = undefined; // a version, or {error}
    this.tern = undefined;
    this.restart = null; // this computer's serve, stopped for running an older tern-kata: {from, to, error}
    this.task = 'mod'; // what running, done and failed are about: 'mod' (the installer) or 'tern' (tern-kata update)
    this.withMod = false; // the running update installs kata-herdr after tern-kata
    this.ternUpdated = false; // this update's `tern-kata update` succeeded
    this.phase = 'checking'; // checking, ready, running, done, failed
    this.output = '';
    this.note = null;
    if (checking()) return;
    // Only looks: the tab can open again by itself (an app restart, a mod reload), so installing waits for a click.
    this.check(cx);
  }
  close() {}
  /** Reads what is installed and what is out. */
  check(cx) {
    this.phase = 'checking';
    this.note = null;
    cx.notify();
    cx.spawn(async cx => {
      [this.mine, this.latest, this.tern, this.restart] = await Promise.all([installed(), latestRelease(), ternKata(), stopStaleServe({machine: null, home: home()})]);
      const state = shared(RELEASE_KEY) ?? {};
      // An install that finished (its marker, written to the second, is no older than the claim) no longer holds the claim;
      // Herdr reloaded the tab that ran it.
      const done = state.installing && this.mine?.installed && Date.parse(this.mine.installed) >= state.installing - 2000;
      setShared(RELEASE_KEY, {...state, ...(typeof this.latest === 'string' ? {checked: Date.now(), latest: this.latest} : {}), ...(done ? {installing: null} : {})});
      this.phase = 'ready';
      cx.notify();
    });
  }
  /** Takes the app's one-install claim, or says another tab holds it; whether this tab may install. */
  claim(cx) {
    // One install at a time per app: two tabs (the palette's and the notification's) would race on the same folders.
    const state = shared(RELEASE_KEY) ?? {};
    if (state.installing && Date.now() - state.installing < INSTALL_TIMEOUT_MS) {
      this.note = 'Another Update kata-herdr tab is installing now. Check again once it ends.';
      cx.notify();
      return false;
    }
    setShared(RELEASE_KEY, {...state, installing: Date.now()});
    return true;
  }
  release() {
    setShared(RELEASE_KEY, {...(shared(RELEASE_KEY) ?? {}), installing: null});
  }
  /** Update, Install, Reinstall: tern-kata, then kata-herdr; modOnly skips tern-kata (Install kata-herdr only). */
  install(cx, modOnly = false) {
    if (this.phase === 'running' || !this.claim(cx)) return;
    // tern-kata first: a kata-herdr release often needs the tern-kata released with it, and installing the mod reloads this
    // tab, which ends whatever it runs. A development build, a go install build, or none, is left alone.
    const tern = !modOnly && ternUpdates(this.tern);
    this.withMod = true;
    this.ternUpdated = false;
    this.task = tern ? 'tern' : 'mod';
    this.phase = 'running';
    this.output = '';
    this.note = null;
    cx.notify();
    const [program, args] = installer(platform(), appHome());
    cx.spawn(async cx => {
      if (tern && !(this.ternUpdated = await this.runTern())) {
        this.phase = 'failed';
        this.release();
        cx.notify();
        return;
      }
      this.task = 'mod';
      // Taken again: the claim lapses after INSTALL_TIMEOUT_MS, and tern-kata's update used some of it.
      setShared(RELEASE_KEY, {...(shared(RELEASE_KEY) ?? {}), installing: Date.now()});
      cx.notify();
      const before = this.output ? `${this.output}\n\n` : '';
      try {
        // When the installer swaps the mod's folder, Herdr reloads this mod: this copy ends and the new one reads the marker.
        const r = await exec(program, args, {timeout: INSTALL_TIMEOUT_MS});
        this.output = `${before}${r.stdout ?? ''}${r.stderr ?? ''}`.trim();
        this.phase = r.code === 0 ? 'done' : 'failed';
      } catch (e) {
        this.output = `${before}${e?.message ?? e}`;
        this.phase = 'failed';
      }
      this.release();
      this.mine = await installed();
      cx.notify();
    });
  }
  /** Runs `tern-kata update` into this.output, then stops the serve it left behind so the panes start the new one. */
  async runTern() {
    let ok = false;
    try {
      const r = await exec('tern-kata', ['update'], {timeout: INSTALL_TIMEOUT_MS});
      this.output = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim();
      ok = r.code === 0;
    } catch (e) {
      this.output = String(e?.message ?? e);
    }
    [this.tern, this.restart] = await Promise.all([ternKata(), stopStaleServe({machine: null, home: home()})]);
    return ok;
  }
  /** Update tern-kata: tern-kata alone, under the same claim, since tern-kata takes its own lock while it updates. */
  updateTern(cx) {
    if (this.phase === 'running' || !this.claim(cx)) return;
    this.withMod = false;
    this.task = 'tern';
    this.phase = 'running';
    this.output = '';
    this.note = null;
    cx.notify();
    cx.spawn(async cx => {
      this.phase = await this.runTern() ? 'ready' : 'failed';
      this.release();
      cx.notify();
    });
  }
  toggleChecks(cx) {
    const state = shared(RELEASE_KEY) ?? {};
    setShared(RELEASE_KEY, {...state, off: !state.off});
    cx.notify();
  }
  summary() {
    const mine = this.mine, latest = this.latest;
    if (this.phase === 'checking') return 'Looking for the latest release…';
    if (this.phase === 'running') return this.task === 'tern' ? 'Updating tern-kata…' : `Installing kata-herdr${typeof latest === 'string' ? ` v${latest}` : ''}…`;
    if (this.phase === 'done') return mine ? `kata-herdr v${mine.version} is installed.` : 'The installer finished.';
    if (this.phase === 'failed' && this.task === 'tern') return this.withMod
      ? '`tern-kata update` failed, so kata-herdr was not installed: its output is below. Install kata-herdr only installs it without updating tern-kata (a tern-kata built with go install, for one, is updated with go install).'
      : '`tern-kata update` failed: its output is below.';
    if (this.phase === 'failed') return `The installer failed: its output is below. ${this.ternUpdated ? 'tern-kata was updated; kata-herdr was not' : 'Nothing was'} replaced unless it says so.`;
    if (typeof latest !== 'string') return `Couldn't read the latest release: ${latest?.error ?? 'no answer'}.`;
    if (!mine) return `kata-herdr v${latest} is the latest release. This copy wasn't put here by the install script (it was copied by hand, from Herdr's gallery or from a clone), so it isn't checked for updates; Install replaces it with v${latest}.`;
    if (newer(latest, mine.version)) return `kata-herdr v${latest} is out; this app runs v${mine.version}.`;
    return `kata-herdr v${mine.version} is the latest release${mine.installed ? ` (installed ${new Date(mine.installed).toLocaleString()})` : ''}.`;
  }
  ternLine() {
    const t = this.tern;
    if (!t) return null;
    if (t.error) return {warn: true, text: `tern-kata doesn't run on this computer (${t.error}). kata-herdr needs tern-kata v${TERN_KATA_MIN} or newer on the PATH: see github.com/Dangerboi/tern-kata.`};
    if (t.build === 'go-install') return t.version && newer(TERN_KATA_MIN, t.version)
      ? {warn: true, text: `tern-kata v${t.version} is older than v${TERN_KATA_MIN}, which kata-herdr needs. It was built with go install, so Update leaves it alone: run \`${GO_INSTALL}\`.`}
      : {warn: false, text: `${t.line} on this computer, built with go install: Update leaves it alone, and \`${GO_INSTALL}\` updates it.`};
    if (!t.version) return {warn: false, text: `${t.line} on this computer: a development build, taken as new enough and left alone by Update.`};
    if (newer(TERN_KATA_MIN, t.version)) return {warn: true, text: `tern-kata v${t.version} is older than v${TERN_KATA_MIN}, which kata-herdr needs: Update or Update tern-kata brings it up to date.`};
    return {warn: false, text: `tern-kata v${t.version} on this computer. Update, Install and Reinstall bring it to its latest release before kata-herdr, and Update tern-kata updates it alone; machines with remote spaces need \`tern-kata update\` run there.`};
  }
  serveLine() {
    const r = this.restart;
    if (!r) return null;
    if (r.error) return {warn: true, text: `tern-kata serve v${r.from} still runs beside tern-kata v${r.to}, and hc couldn't stop it (${r.error}). Stop it by hand; the next Kata pane starts v${r.to}.`};
    return {warn: false, text: `tern-kata serve v${r.from} was stopped for tern-kata v${r.to}: Kata panes reconnect to the new one.`};
  }
  render(cx) {
    const t = theme();
    const busy = this.phase === 'checking' || this.phase === 'running';
    const button = (id, label, primary, act) => div().id(id).px(10).h(26).flex().items_center().rounded(6)
      .when(primary, e => e.bg(t.solid).text_color(t.solid_foreground)).when(!primary, e => e.border_1().border_color(t.border))
      .when(!busy, e => e.cursor_pointer().on_click((_e, cx) => act(cx))).when(busy, e => e.opacity(0.5)).child(label);
    const mine = this.mine, latest = this.latest;
    const offer = typeof latest === 'string' && (!mine || newer(latest, mine.version));
    const tern = this.ternLine(), serve = this.serveLine();
    const off = !!(shared(RELEASE_KEY) ?? {}).off;
    return v_flex().id('kata-herdr-update').size_full().p(16).gap(12).text_size(13).bg(t.background).text_color(t.foreground)
      .child(div().text_size(15).font_semibold().child('Update kata-herdr'))
      .child(div().text_color(this.phase === 'failed' ? t.blocked : t.foreground).child(this.summary()))
      .when(!!tern, e => e.child(div().text_size(12).text_color(tern.warn ? t.blocked : t.muted).child(tern.text)))
      .when(!!serve, e => e.child(div().text_size(12).text_color(serve.warn ? t.blocked : t.muted).child(serve.text)))
      .when(!!this.note, e => e.child(div().text_size(12).text_color(t.blocked).child(this.note)))
      .child(h_flex().gap(8)
        .child(button('kata-herdr-update-install', offer ? (mine ? 'Update' : 'Install') : 'Reinstall', offer, cx => this.install(cx)))
        .when(this.phase === 'failed' && this.task === 'tern' && this.withMod, e => e.child(button('kata-herdr-update-mod-only', 'Install kata-herdr only', false, cx => this.install(cx, true))))
        .child(button('kata-herdr-update-check', 'Check again', false, cx => this.check(cx)))
        .when(ternUpdates(this.tern), e => e.child(button('kata-herdr-update-tern', 'Update tern-kata', false, cx => this.updateTern(cx))))
        .when(!!mine, e => e.child(button('kata-herdr-update-toggle', off ? 'Turn update checks on' : 'Turn update checks off', false, cx => this.toggleChecks(cx)))))
      .child(div().text_size(12).text_color(t.muted).child(mine
        ? (off ? 'Update checks are off: no notification says when a release is out.' : 'Kata panes look for a new release once an hour and say when one is out.')
        : `From a terminal: ${oneLiner(platform())}`))
      .when(!!this.output, e => e.child(v_flex().id('kata-herdr-update-output').flex_1().min_h(0).overflow_y_scrollbar().p(8).rounded(6)
        .bg(t.raised).text_size(12).font_family(settings().font_family).children(this.output.split('\n').map(line => div().child(line || ' ')))));
  }
}
