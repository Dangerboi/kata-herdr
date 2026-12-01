// What a Pane asks of tern-kata serve when it connects (cmd/tern-kata/serve.go clientPane): its folder, the Issue it opens
// on and the Page it starts on. Kept apart from GPUI so node tests run it.

/** The Issue in serve's form, <project>/<short_id>, from kata's <project>#<short_id>; '' for none. */
export function serveIssue(ref) {
  if (typeof ref !== "string" || !ref) return "";
  const at = ref.lastIndexOf("#");
  return at > 0 ? `${ref.slice(0, at)}/${ref.slice(at + 1)}` : ref;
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
