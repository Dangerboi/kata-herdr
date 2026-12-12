// Restarting a tern-kata serve that an update left behind. A serve from tern-kata 0.24 or later stops by itself once its
// binary is replaced; an older one runs until it is stopped, so after `tern-kata update` the panes keep talking to the old
// binary. Its endpoint file names its version: a serve whose release is older than the tern-kata a pane would start now is
// stopped, and the panes start the new one as they reconnect.
import { checking, exec, hc, home, readTextFile, setShared, shared, window as herdrWindow } from 'herdr';
import { SERVE_NAME, VERSION_ARGS, endpointPath, parseVersion, releaseVersion, staleServe } from './lib/serve.js';
import { aliveCommand, aliveFrom } from './lib/remote.js';

// Shared state: {[machine, '' for this one]: {id, at}} of the stale serve a pane is stopping or stopped (id: its token; a
// pid can come back), so the other panes neither stop the serve that replaces it nor connect to the old one meanwhile.
// Cleared when the serve turns out to have ended already or hc can't stop it, and taken as lapsed after STOP_HOLD_MS (a
// reload or a quit mid-stop, a kill that left it running), so a later check tries again.
export const STOPPED_KEY = 'kata-herdr.serve-stopped';
const STOP_HOLD_MS = 60 * 1000;
// How often this computer's serve is compared with the PATH's tern-kata, for an update run from a terminal: one look for the
// whole app, whichever pane's timer fires first (shared key WATCH_KEY holds the last look's time).
const WATCH_MS = 60 * 1000;
const WATCH_KEY = 'kata-herdr.serve-watch';

/**
 * The release of the tern-kata at bin (the PATH's by default) on machine, a go install build's too; null for a development
 * build or none.
 */
export async function binaryVersion(bin, machine) {
  try {
    const r = await exec(bin ?? 'tern-kata', VERSION_ARGS, {timeout: 15000, on: machine});
    return r.code === 0 ? parseVersion(r.stdout).version : null;
  } catch {
    return null;
  }
}

/** Whether serve's process pid still runs on where's machine; bin names the build a pane starts serve from, if any. */
export async function serveAlive(pid, where, bin) {
  if (!pid) return false;
  const platform = where.machine ? 'remote' : herdrWindow()?.platform;
  const {cmd, args} = aliveCommand(platform, pid);
  try {
    return aliveFrom(platform, await exec(cmd, args, {on: where.machine}), pid, ['tern-kata', bin].filter(Boolean));
  } catch {
    return false;
  }
}

export async function readEndpoint(where) {
  try {
    return JSON.parse(await readTextFile(endpointPath(where.home), {on: where.machine}));
  } catch {
    return null;
  }
}

const machineKey = where => where.machine ?? '';
const serveId = ep => ep.token ?? ep.pid;

/** Whether ep is a serve a pane is stopping or stopped for an older tern-kata: a pane takes its endpoint as gone. */
export function stopping(where, ep) {
  const record = (shared(STOPPED_KEY) ?? {})[machineKey(where)];
  const age = Date.now() - (record?.at ?? 0);
  return !!ep && record?.id === serveId(ep) && age >= 0 && age < STOP_HOLD_MS;
}

/** Drops the record taken at `at` for ep's serve; one a later pane took again after it lapsed is that pane's. */
function forget(where, ep, at) {
  const stopped = shared(STOPPED_KEY) ?? {};
  const record = stopped[machineKey(where)];
  if (record?.id === serveId(ep) && record.at === at) setShared(STOPPED_KEY, {...stopped, [machineKey(where)]: null});
}

/**
 * Stops where's serve ({machine, home}; machine null for this one) when it runs an older release than the tern-kata at bin.
 * ep is its endpoint, read when not given. Returns null for a current serve or none, else {pid, from, to} and, when hc
 * couldn't stop it, error. Each stale serve is stopped once, by the first pane that finds it; the others get the same
 * answer while it stops.
 */
export async function stopStaleServe(where, bin, ep) {
  ep ??= await readEndpoint(where);
  if (!ep || !releaseVersion(ep.version)) return null; // none, or a development build's
  const to = await binaryVersion(bin, where.machine);
  if (!staleServe(ep.version, to)) return null;
  const restart = {pid: ep.pid, from: releaseVersion(ep.version), to};
  if (stopping(where, ep)) return restart;
  // Taken before the checks below are awaited, so a pane that reads the same endpoint meanwhile doesn't stop the serve
  // started after it.
  const at = Date.now();
  setShared(STOPPED_KEY, {...(shared(STOPPED_KEY) ?? {}), [machineKey(where)]: {id: serveId(ep), at}});
  // An endpoint file left by a serve that ended is nothing to stop.
  if (!await serveAlive(ep.pid, where, bin)) {
    forget(where, ep, at);
    return null;
  }
  const r = await hc(['kill', where.machine ? `${where.machine}/${SERVE_NAME}` : SERVE_NAME])
    .catch(e => ({code: -1, stderr: String(e?.message ?? e)}));
  // hc can answer not_found for a serve that ended on the hangup and whose terminal --rm removed: what counts is the process.
  if (r.code === 0 || !await serveAlive(ep.pid, where, bin)) return restart;
  forget(where, ep, at);
  return {...restart, error: String(r.stderr || r.stdout || `exit ${r.code}`).trim()};
}

/**
 * Runs in every Kata pane: stops this computer's serve once a minute when the PATH's tern-kata was updated under it. The first
 * look is a minute in: a Pane that connects checks its serve as it does. watching() says whether this pane takes part: one
 * whose serve is on another machine doesn't, nor one with a bin prop, whose build checks only as it connects (a newer build
 * looking every minute would stop the PATH's serve each time a PATH pane started it again).
 */
export function watchServe(cx, watching) {
  if (checking()) return;
  cx.timer.every(WATCH_MS, () => {
    if (!watching()) return;
    const last = shared(WATCH_KEY);
    // A little early counts: every pane's timer runs on its own clock.
    if (typeof last === 'number' && Date.now() - last < WATCH_MS - 5000 && Date.now() >= last) return;
    setShared(WATCH_KEY, Date.now());
    void stopStaleServe({machine: null, home: home()});
  });
}
