#!/usr/bin/env bash
set -euo pipefail
kata daemon stop >/dev/null
cat >"$KATA_HOME/config.toml" <<'CONFIG'
[auth]
token = "fixture-bootstrap-required-for-scoped-creds"
require_token_identity = true
CONFIG
export KATA_AUTH_TOKEN=fixture-bootstrap-required-for-scoped-creds
kata daemon start --foreground >"$FIXTURE_ROOT/identity-daemon.log" 2>&1 &
fixture_pid=$!
trap 'kill "$fixture_pid" 2>/dev/null || true; wait "$fixture_pid" 2>/dev/null || true' EXIT
for ((i=0;i<100;i++)); do
  if kata tokens list --json > /dev/null 2>&1; then break; fi
  kill -0 "$fixture_pid"
  sleep .1
done
node "$1/test/fixtures/operator.mjs"
