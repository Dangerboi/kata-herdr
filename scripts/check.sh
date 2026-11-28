#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
"$root/scripts/fixture.sh" bash -c '
  set -euo pipefail
  env -u FIXTURE_ISSUE node --test "$1"/test/*.test.mjs
  kata projects list --json | jq -e ".projects | type == \"array\"" >/dev/null
  kata list --project example-project --status all --limit 0 --json | jq -e ".issues | length == 4" >/dev/null
  kata show "example-project#$FIXTURE_ISSUE" --json | jq -e "has(\"issue\") and has(\"links\") and has(\"labels\") and has(\"comments\")" >/dev/null
  node "$1/test/fixtures/handlers.mjs"
  node "$1/test/fixtures/writes.mjs"
  mkdir -p "$HERDR_APP_HOME/mods"
  cp -R "$1/mods/kata-herdr" "$HERDR_APP_HOME/mods/kata-herdr"
  herdr-app check "$HERDR_APP_HOME/mods/kata-herdr"
  mv "$HERDR_APP_HOME/mods/kata-herdr/main.js" "$HERDR_APP_HOME/mods/kata-herdr/production.js"
  for collection in inbox today upcoming deadlines all-open logbook folder; do
    cat > "$HERDR_APP_HOME/mods/kata-herdr/main.js" <<EOF
import Production from "./production.js";
export default class Harness extends Production {
  init(props, cx) { super.init(props, cx); this.state.collection = {view: "$collection"}; }
}
EOF
    herdr-app check "$HERDR_APP_HOME/mods/kata-herdr"
  done
  for card in create edit close comment; do
    cat > "$HERDR_APP_HOME/mods/kata-herdr/main.js" <<EOF
import Production from "./production.js";
export default class Harness extends Production {
  init(props, cx) { super.init({...props, card: "$card", issue: {qualified_id:"example-project#test", short_id:"test", title:"Fixture", body:"Body", owner:"", priority:1, revision:1, content_revision:1}}, cx); }
}
EOF
    herdr-app check "$HERDR_APP_HOME/mods/kata-herdr"
  done
  "$1/scripts/link-fixture.sh" "$1"
  FIXTURE_ISSUE="example-project#$FIXTURE_ISSUE" node --test "$1/test/lanes.test.mjs" "$1/test/runtime.test.mjs" "$1/test/board-runtime.test.mjs"
' _ "$root"

"$root/scripts/fixture.sh" "$root/test/fixtures/operator.sh" "$root"
