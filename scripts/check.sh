#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
"$root/scripts/fixture.sh" bash -c '
  set -euo pipefail
  node --test "$1"/test/*.test.mjs
  kata projects list --json | jq -e ".projects | type == \"array\"" >/dev/null
  kata list --project example-project --status all --limit 0 --json | jq -e ".issues | length == 4" >/dev/null
  kata show "example-project#$FIXTURE_ISSUE" --json | jq -e "has(\"issue\") and has(\"links\") and has(\"labels\") and has(\"comments\")" >/dev/null
  node "$1/test/fixtures/writes.mjs"
  mkdir -p "$HERDR_APP_HOME/mods"
  cp -R "$1/mods/kata-herdr" "$HERDR_APP_HOME/mods/kata-herdr"
  herdr-app check "$HERDR_APP_HOME/mods/kata-herdr"
  for card in create edit close comment; do
    CARD_KIND="$card" python3 - "$1/mods/kata-herdr/main.js" "$HERDR_APP_HOME/mods/kata-herdr/main.js" <<'"'"'PY'"'"'
import os, pathlib, sys
source = pathlib.Path(sys.argv[1]).read_text()
needle = "const props = {...(initial || {}), ...(herdrProps() || {})};"
assert needle in source
source = source.replace(needle, needle + " Object.assign(props, {card: " + repr(os.environ["CARD_KIND"]) + ", issue: {qualified_id: \"example-project#test\", short_id: \"test\", title: \"Fixture\", revision: 1}});")
pathlib.Path(sys.argv[2]).write_text(source)
PY
    herdr-app check "$HERDR_APP_HOME/mods/kata-herdr"
  done
' _ "$root"
