// What a Pane asks of tern-kata serve when it connects (cmd/tern-kata/serve.go clientPane): its folder, the Issue it opens
// on and the Page it starts on; where serve says it listens, and whether it is one an update left behind. Kept apart from
// GPUI so node tests run it.
import { newer } from "./release.js";

// The hc terminal name serve runs under; hc keeps it unique, so one serve runs per machine.
export const SERVE_NAME = "tern-kata-serve";

/** serve's default endpoint file (cmd/tern-kata/serve.go defaultEndpointFile), passed to serve explicitly as well. */
export function endpointPath(home) {
  return `${home}/.cache/tern-kata/serve.json`;
}

/** The release a `tern-kata --version` line names ("tern-kata v0.23.0"); null for a development build or anything else. */
export function releaseVersion(text) {
  const m = typeof text === "string" ? text.trim().match(/^(?:tern-kata\s+)?v?(\d+\.\d+\.\d+)$/) : null;
  return m ? m[1] : null;
}

// Asks tern-kata what it is: tern-kata 0.24 and later answer with one line of JSON, and an older one ignores --json.
export const VERSION_ARGS = ["--version", "--json"];

/**
 * What `tern-kata --version --json` printed: {version, line, build, selfUpdate}. version is the release number (null for a
 * development build, which a go install of a commit is too, or a dirty go install), line what to call the build, build
 * release, go-install (a go install of a tag or @latest, dirty or not) or development, and selfUpdate whether
 * `tern-kata update` replaces it. An older tern-kata prints the plain line instead, which leaves build and selfUpdate null.
 */
export function parseVersion(stdout) {
  const text = typeof stdout === "string" ? stdout.trim() : "";
  let json = null;
  try { json = JSON.parse(text); } catch { /* the plain line */ }
  if (json && typeof json === "object" && typeof json.version === "string") {
    return {
      version: releaseVersion(json.version),
      line: `tern-kata ${json.version}`,
      build: typeof json.build === "string" ? json.build : null,
      selfUpdate: typeof json.self_update === "boolean" ? json.self_update : null,
    };
  }
  return {version: releaseVersion(text), line: text, build: null, selfUpdate: null};
}

/**
 * Whether a serve that reports serveVersion (its endpoint file's version) is one an update left behind: both are releases
 * and the tern-kata a pane would start now is newer. A development build on either side is never taken as stale, nor a
 * serve newer than the binary: a pane's bin prop naming a newer build started it, and the PATH's panes leave it running.
 */
export function staleServe(serveVersion, binaryVersion) {
  return newer(releaseVersion(binaryVersion), releaseVersion(serveVersion));
}

/** The Issue in serve's form, <project>/<short_id>, from kata's <project>#<short_id>; '' for none. */
export function serveIssue(ref) {
  if (typeof ref !== "string" || !ref) return "";
  const at = ref.lastIndexOf("#");
  return at > 0 ? `${ref.slice(0, at)}/${ref.slice(at + 1)}` : ref;
}

/**
 * Why serve can't open the Issue project#id, or null: tern-kata opens an Issue by <project>/<short_id> and refuses a Project
 * name that holds / ? # % or \ (model.ParseIssueRef), though kata allows all but #.
 */
export function unservable(ref) {
  const at = typeof ref === "string" ? ref.lastIndexOf("#") : -1;
  const project = at > 0 ? ref.slice(0, at) : "";
  return /[/?#%\\]/.test(project) ? `tern-kata can't open Issues of the Project "${project}": its name holds / ? # % or \\` : null;
}

/** The Page serve opens the Pane on: the layout's Board block and Open Kata Inbox name theirs in the view prop. */
export function servePage(view) {
  return view === "board" || view === "inbox" ? view : "";
}

/** The connection's query string. */
export function serveQuery({ token, protocol, folder, props = {} }) {
  const pairs = [["token", token], ["protocol", String(protocol)], ["cwd", folder], ["issue", serveIssue(props.issue)], ["page", servePage(props.view)]];
  return pairs.filter(([, value]) => value).map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join("&");
}
