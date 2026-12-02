// kata-herdr's releases: which one is installed, whether a newer one is out, and the installer command that brings it here.
// Kept apart from GPUI so node tests run it.

export const REPO = "Dangerboi/kata-herdr";
export const LATEST_VERSION_URL = `https://github.com/${REPO}/releases/latest/download/version.txt`;
// The oldest tern-kata whose serve this mod speaks to (PROTOCOL in main.js). install.sh and install.ps1 read this line.
export const TERN_KATA_MIN = "0.20.0";
const RAW = `https://raw.githubusercontent.com/${REPO}/main`;
// The release check runs at most this often, whichever copy runs it: the time is kept in shared state.
export const CHECK_EVERY_MS = 60 * 60 * 1000;
// Shared state (shared.json, every copy of the mod in this app): {checked, latest, notified, off, installing}.
export const RELEASE_KEY = "kata-herdr.release";
// The installer writes this file into the mod's folder; a copy without it (a clone, a development copy) never checks.
// A hidden file, so writing it doesn't reload the mod.
export const MARKER = ".installed";

/** The version a release names, without its v; null for anything else. */
export function version(text) {
  const m = typeof text === "string" ? text.trim().match(/^v?(\d+)\.(\d+)\.(\d+)$/) : null;
  return m ? `${m[1]}.${m[2]}.${m[3]}` : null;
}

/** Whether version a is newer than b; false when either isn't a release version. */
export function newer(a, b) {
  const x = version(a), y = version(b);
  if (!x || !y) return false;
  const p = x.split(".").map(Number), q = y.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (p[i] !== q[i]) return p[i] > q[i];
  return false;
}

/** The installer's marker as {version, installed}, or null when there is none or it is unreadable. */
export function parseMarker(text) {
  try {
    const m = JSON.parse(text);
    return version(m?.version) ? { version: version(m.version), installed: typeof m.installed === "string" ? m.installed : null } : null;
  } catch {
    return null;
  }
}

/** Whether a check is due: checks on, the mod installed from a release, and the last check CHECK_EVERY_MS ago or never. */
export function checkDue(state, installed, now) {
  if (!installed || state?.off) return false;
  return !(typeof state?.checked === "number" && now - state.checked < CHECK_EVERY_MS && now >= state.checked);
}

/** The notification for a newer release, or null: one per release, never one already shown, none with checks off. */
export function notice(state, installed) {
  const latest = version(state?.latest);
  if (!installed || state?.off || !latest || !newer(latest, installed.version) || state?.notified === latest) return null;
  return {
    title: `kata-herdr v${latest} is available`,
    body: `This app runs v${installed.version}. Click to update.`,
    level: "info",
    action: { name: "tab.new", args: UPDATE_TAB },
  };
}

/** tab.new's arguments for the Update kata-herdr tab (the palette entry's too, in mod.json). */
export const UPDATE_TAB = { name: "Update kata-herdr", mod: "kata-herdr", props: { view: "update" } };

/** The command that runs the installer for this platform into the Herdr home appHome, as [program, args]. */
export function installer(platform, appHome) {
  if (platform === "windows") {
    // PowerShell also ends a single-quoted string at the typographic single quotes, so those are doubled too.
    const home = appHome.replace(/['\u2018-\u201B]/g, "$&$&");
    return ["powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command",
      `$env:HERDR_APP_HOME = '${home}'; irm ${RAW}/install.ps1 | iex`]];
  }
  const home = `'${appHome.replace(/'/g, `'\\''`)}'`;
  // Downloaded first, so a failed download fails the command; `curl | sh` would exit 0 with sh reading nothing.
  return ["sh", ["-c", `set -e; f=$(mktemp); trap 'rm -f "$f"' EXIT; curl -fsSL -o "$f" ${RAW}/install.sh; HERDR_APP_HOME=${home} sh "$f"`]];
}

/** The one-liner a person runs in a terminal for the same install, for messages. */
export function oneLiner(platform) {
  return platform === "windows" ? `irm ${RAW}/install.ps1 | iex` : `curl -fsSL ${RAW}/install.sh | sh`;
}

/** tern-kata's version from `tern-kata --version` output ("tern-kata v0.20.0"), or null. */
export function ternKataVersion(text) {
  const m = typeof text === "string" ? text.match(/v?(\d+\.\d+\.\d+)/) : null;
  return m ? m[1] : null;
}
