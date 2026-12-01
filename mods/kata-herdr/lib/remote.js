// A Pane for a space on another machine: serve runs there, on that machine's 127.0.0.1, and this machine reaches it through
// an ssh port forward that runs as an hc terminal here. The terminal's name carries the machine, serve's port and the local
// port, so every Pane for that machine finds the tunnel to its serve and the local port to connect to, and stops tunnels to
// a serve that is gone (one that restarted listens on another port).

const TUNNEL_PREFIX = "tern-kata-tun-";
// Local ports for tunnels: 20000 to 59999. A port another program holds fails the forward (ExitOnForwardFailure); the next
// attempt hashes to another port.
const PORT_BASE = 20000;
const PORT_SPAN = 40000;

/** FNV-1a of s, as 8 hex digits: hc names allow 32 characters, which a machine's name and two ports can exceed. */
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

/** Every tunnel to machine shares this name prefix. */
export function tunnelPrefix(machine) {
  return `${TUNNEL_PREFIX}${hash(machine).slice(0, 6)}-`;
}

/** The hc name of a tunnel from lport here to machine's serve on rport: at most 32 characters. */
export function tunnelName(machine, rport, lport) {
  return `${tunnelPrefix(machine)}${rport}-${lport}`;
}

/** The local port of the attempt-th try at a tunnel to machine's serve on rport. */
export function tunnelPort(machine, rport, attempt = 0) {
  return PORT_BASE + (parseInt(hash(`${machine}:${rport}:${attempt}`), 16) % PORT_SPAN);
}

/**
 * machine's live tunnels in `hc ls --json`, as {name, rport, lport}: the one to serve's port with the lowest local port first,
 * so every Pane picks the same one, then the rest, which tunnel to a serve that is gone or duplicate it.
 */
export function tunnels(listing, machine, rport) {
  const prefix = tunnelPrefix(machine);
  const found = (listing?.terminals ?? []).flatMap((t) => {
    const name = t?.name;
    const m = typeof name === "string" && name.startsWith(prefix) ? /^(\d+)-(\d+)$/.exec(name.slice(prefix.length)) : null;
    return m ? [{ name, rport: Number(m[1]), lport: Number(m[2]) }] : [];
  });
  return found.sort((a, b) => (b.rport === rport) - (a.rport === rport) || a.lport - b.lport);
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

/**
 * How to ask whether serve's process pid runs: on another machine (taken to run Linux or macOS) ps, whose answer names the
 * program, so a pid a reboot gave to another program doesn't count; here kill -0, or tasklist on Windows.
 */
export function aliveCommand(platform, pid) {
  if (platform === "remote") return { cmd: "ps", args: ["-o", "comm=", "-p", String(pid)] };
  return platform === "windows"
    ? { cmd: "tasklist", args: ["/FI", `PID eq ${pid}`, "/NH", "/FO", "CSV"] }
    : { cmd: "kill", args: ["-0", String(pid)] };
}

/**
 * Whether aliveCommand's result says pid runs: tasklist exits 0 either way and lists the process only if it runs; ps names the
 * program, which must be one serve runs as (programs: tern-kata, and the bin prop's when a pane names a build; another pane may
 * have started serve without it). Linux cuts a command name to 15 characters.
 */
export function aliveFrom(platform, result, pid, programs = ["tern-kata"]) {
  if (result?.code !== 0) return false;
  const out = String(result.stdout ?? "");
  if (platform === "remote") return programs.some((p) => out.includes(String(p).split(/[\\/]/).pop().slice(0, 15)));
  return platform === "windows" ? out.includes(`"${pid}"`) : true;
}
