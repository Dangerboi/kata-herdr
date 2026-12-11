// Restarting a tern-kata serve that an update left behind. serve runs until it is stopped, so after `tern-kata update` the
// panes keep talking to the old binary. Its endpoint file names its version: a serve whose release differs from the
// tern-kata a pane would start now is stopped, and the panes start the new one as they reconnect.
import { checking, exec, hc, home, readTextFile, setShared, shared, window as herdrWindow } from 'herdr';
import { SERVE_NAME, endpointPath, releaseVersion, staleServe } from './lib/serve.js';
import { aliveCommand, aliveFrom } from './lib/remote.js';

// Shared state: {[machine, '' for this one]: token} of the stale serve a pane is stopping or stopped, so the other panes
// neither stop the serve that replaces it nor connect to the old one meanwhile. Cleared when the serve turns out to have
// ended already or hc can't stop it, so the next pane tries again. A token names one serve's run; a pid can come back.
export const STOPPED_KEY = 'kata-herdr.serve-stopped';
// How often a Kata pane compares this machine's serve with its tern-kata, for an update run from a terminal.
const WATCH_MS = 60 * 1000;

/** The release of the tern-kata at bin (the PATH's by default) on machine; null for a development build or none. */
export async function binaryVersion(bin, machine) {
  try {
    const r = await exec(bin ?? 'tern-kata', ['--version'], {timeout: 15000, on: machine});
    return r.code === 0 ? releaseVersion(r.stdout) : null;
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
  return !!ep && (shared(STOPPED_KEY) ?? {})[machineKey(where)] === serveId(ep);
}

function forget(where, ep) {
  const stopped = shared(STOPPED_KEY) ?? {};
  if (stopped[machineKey(where)] === serveId(ep)) setShared(STOPPED_KEY, {...stopped, [machineKey(where)]: null});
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
  setShared(STOPPED_KEY, {...(shared(STOPPED_KEY) ?? {}), [machineKey(where)]: serveId(ep)});
  // An endpoint file left by a serve that ended is nothing to stop.
  if (!await serveAlive(ep.pid, where, bin)) {
    forget(where, ep);
    return null;
  }
  const r = await hc(['kill', where.machine ? `${where.machine}/${SERVE_NAME}` : SERVE_NAME])
    .catch(e => ({code: -1, stderr: String(e?.message ?? e)}));
  // hc can answer not_found for a serve that ended on the hangup and whose terminal --rm removed: what counts is the process.
  if (r.code === 0 || !await serveAlive(ep.pid, where, bin)) return restart;
  forget(where, ep);
  return {...restart, error: String(r.stderr || r.stdout || `exit ${r.code}`).trim()};
}

/**
 * Runs in every Kata pane: stops this computer's serve once a minute when tern-kata was updated under it. The first look is a
 * minute in: a Pane that connects checks its serve as it does.
 */
export function watchServe(cx, bin) {
  if (checking()) return;
  cx.timer.every(WATCH_MS, () => void stopStaleServe({machine: null, home: home()}, bin));
}
