#!/usr/bin/env bash
# The local checks (the pr-gate runs this): the node tests, the layout's JSON, then `herdr-app check` loading the mod as each
# of its parts (a Pane, the Board block, a link's Pane, the Worker block and its popup, the Open Kata issue… dialog, the
# Update kata-herdr tab) in a throwaway Herdr home. Needs node and herdr-app on the PATH (git, jq and GNU timeout for the tests of the CI scripts); it starts no tern-kata serve and
# reads no kata data.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
node --test "$root"/test/*.test.mjs
node -e 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"))' "$root/layouts/kata-herdr.json"

home=$(mktemp -d)
trap 'rm -rf "$home"' EXIT
mod="$home/mods/kata-herdr"
mkdir -p "$home/mods"
cp -R "$root/mods/kata-herdr" "$mod"
mv "$mod/main.js" "$mod/production.js"
for props in '{}' '{"view":"board"}' '{"view":"inbox"}' '{"issue":"demo#ab12","folder":"/tmp"}' '{"view":"worker"}' \
  '{"view":"worker","detail":true,"overlay":"o"}' '{"overlay":"o"}' '{"view":"update"}'; do
  cat > "$mod/main.js" <<EOF
import Production from "./production.js";
export default class Harness extends Production {
  init(props, cx) { super.init({...props, ...$props}, cx); }
}
EOF
  if ! out=$(HERDR_APP_HOME="$home" herdr-app check "$mod" 2>&1); then
    printf 'herdr-app check failed with props %s:\n%s\n' "$props" "$out" >&2
    exit 1
  fi
  printf '%s\n' "$out" | grep -v -i -e 'libEGL' -e 'MESA' -e '^$' | sed "s|\$| ($props)|"
done
