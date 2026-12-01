// A Pane for a space on another machine: serve runs there, on that machine's 127.0.0.1, and this machine reaches it through
// an ssh port forward that runs as an hc terminal here. One tunnel serves every Pane for that machine's serve; a serve that
// restarted listens on another port, so it gets a new tunnel and the old ones are stopped.

const TUNNEL_PREFIX = "tern-kata-tunnel-";
// Local ports for tunnels: 20000 to 59999, outside the usual ephemeral range on Linux (32768+ overlaps, so a taken port
// fails the forward and the next serve port picks another).
const PORT_BASE = 20000;
const PORT_SPAN = 40000;

/** FNV-1a of s, as 8 hex digits: hc names allow 32 characters, which a machine's name and a port can exceed. */
function hash(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/** The port serve listens on, from its endpoint's url (ws://127.0.0.1:PORT/…). */
export function urlPort(url) {
  const m = /^ws:\/\/[^/:]+:(\d+)(?:\/|$)/.exec(String(url ?? ""));
  return m ? Number(m[1]) : null;
}

/** url with its host and port replaced by this machine's end of the tunnel. */
export function localUrl(url, port) {
  return String(url).replace(/^ws:\/\/[^/]+/, `ws://127.0.0.1:${port}`);
}

/** The hc name of the tunnel to machine's serve on rport; every tunnel to machine shares tunnelPrefix(machine). */
export function tunnelPrefix(machine) {
  return `${TUNNEL_PREFIX}${hash(machine)}-`;
}

export function tunnelName(machine, rport) {
  return `${tunnelPrefix(machine)}${rport}`;
}

/** This machine's end of the tunnel: the same for every Pane, so they share it, and new for each serve port. */
export function tunnelPort(machine, rport) {
  return PORT_BASE + (parseInt(hash(`${machine}:${rport}`), 16) % PORT_SPAN);
}

/**
 * The ssh target that hc reaches machine by, from `hc machine ls --json`, or why there is none: a machine reached through
 * another one, or one that is not in this core's list (it dials in), has no target this machine can forward through.
 */
export function sshTarget(listing, machine) {
  const found = (listing?.machines ?? []).find((m) => m.name === machine);
  if (!found) return { error: `${machine} is not in \`hc machine ls\` here, so there is no ssh target to reach its tern-kata serve through` };
  if (found.via) return { error: `${machine} is reached through another machine, and kata-herdr can't forward a port through it` };
  if (!found.target) return { error: `\`hc machine ls\` names no ssh target for ${machine}` };
  return { target: String(found.target) };
}

/** The hc arguments that start the tunnel: an ssh port forward with no remote command, ended if the forward fails. */
export function tunnelArgs({ name, target, lport, rport }) {
  return ["run", "--name", name, "--bg", "--rm", "--no-parent", "--",
    "ssh", "-N", "-o", "ExitOnForwardFailure=yes", "-o", "BatchMode=yes", "-o", "ServerAliveInterval=15",
    "-L", `127.0.0.1:${lport}:127.0.0.1:${rport}`, target];
}

/** The live tunnels to machine other than keep, from `hc ls --json`: tunnels to a serve that is gone. */
export function staleTunnels(listing, machine, keep) {
  const prefix = tunnelPrefix(machine);
  return (listing?.terminals ?? [])
    .map((t) => t?.name)
    .filter((name) => typeof name === "string" && name.startsWith(prefix) && name !== keep);
}

/** How to ask whether process pid runs: kill -0 on Linux and macOS, tasklist on Windows. */
export function aliveCommand(platform, pid) {
  return platform === "windows"
    ? { cmd: "tasklist", args: ["/FI", `PID eq ${pid}`, "/NH", "/FO", "CSV"] }
    : { cmd: "kill", args: ["-0", String(pid)] };
}

/** Whether aliveCommand's result says pid runs: tasklist exits 0 either way and lists the process only if it runs. */
export function aliveFrom(platform, result, pid) {
  if (result?.code !== 0) return false;
  return platform === "windows" ? String(result.stdout ?? "").includes(`"${pid}"`) : true;
}
