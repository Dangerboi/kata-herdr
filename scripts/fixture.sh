#!/usr/bin/env bash
# Run a command inside a disposable Kata and Herdr environment.
set -euo pipefail
if [[ ${1:-} != --inside ]]; then
  root=$(mktemp -d /tmp/kata-herdr.XXXXXX)
  trap 'rm -rf "$root"' EXIT
  mkdir -p "$root/home" "$root/kata" "$root/app" "$root/config" "$root/state" "$root/data" "$root/cache" "$root/repo"
  printf '%s\n' '{"frame.welcomed":"skipped"}' > "$root/app/shared.json"
  printf '%s\n' '{"last_run":"0.1.18","presented":[]}' > "$root/app/update-notes.json"
  env -i PATH="$PATH" HOME="$root/home" HERDR_APP_HOME="$root/app" KATA_HOME="$root/kata" \
    XDG_CONFIG_HOME="$root/config" XDG_STATE_HOME="$root/state" XDG_DATA_HOME="$root/data" XDG_CACHE_HOME="$root/cache" \
    HC_SESSION="k${root##*.}" KATA_AUTHOR=fixture@example.invalid KATA_TELEMETRY_ENABLED=false \
    HERDR_APP_NO_SOUND=1 TMPDIR=/tmp FIXTURE_ROOT="$root" KATA_LINK_CAPTURE_DIR="${KATA_LINK_CAPTURE_DIR:-}" "$0" --inside "$@"
  exit $?
fi
shift
cd "$FIXTURE_ROOT/repo"
git init -q
kata daemon start --foreground > "$FIXTURE_ROOT/daemon.log" 2>&1 &
daemon=$!
cleanup() {
  kill "$daemon" 2> /dev/null || true
  wait "$daemon" 2> /dev/null || true
  hc server stop > /dev/null 2>&1 || true
}
trap cleanup EXIT
socket=''
for ((i = 0; i < 100; i++)); do
  socket=$(kata daemon locate --json 2> /dev/null | jq -r '.address // "" | sub("^unix://"; "")' || true)
  [[ -n "$socket" && -S "$socket" ]] && break
  kill -0 "$daemon" 2> /dev/null || {
    cat "$FIXTURE_ROOT/daemon.log" >&2
    exit 1
  }
  sleep .1
done
[[ -n "$socket" && -S "$socket" ]] || {
  echo "fixture daemon socket did not appear" >&2
  exit 1
}
kata projects create example-project --json > /dev/null
kata projects create other-project --json > /dev/null
kata projects create empty-project --json > /dev/null
mkdir -p empty
(cd empty && git init -q && kata init --project empty-project --json > /dev/null)
kata init --project example-project --json > /dev/null
kata create 'Other project issue' --project other-project --json > /dev/null
# A comment must never be mistaken for the binding.
{ printf '# name = "other-project"\n'; cat .kata.toml; } > .kata.fixture.toml
mv .kata.fixture.toml .kata.toml
parent=$(kata create 'Fixture parent' --body 'Synthetic **Markdown** body.' --priority 1 --owner fixture@example.invalid --json | jq -r '.issue.short_id')
child=$(kata create 'First child' --parent "$parent" --json | jq -r '.issue.short_id')
kata create 'Second child' --parent "$parent" --related "$child" --json > /dev/null
closed=$(kata create 'Completed child' --parent "$parent" --json | jq -r '.issue.short_id')
kata close "$closed" --wontfix -m "Synthetic fixture issue intentionally closed to exercise the completed issue display." --json > /dev/null
kata edit "$parent" --related "$child" --json > /dev/null
kata schedule "$parent" 2000-01-01 --json > /dev/null
kata schedule "$child" 2099-12-01 --json > /dev/null
kata deadline "$child" 2099-12-01 --json > /dev/null
kata comment "$parent" --body 'A synthetic comment.' --json > /dev/null
kata comment "$parent" --body 'A second synthetic comment.' --json > /dev/null
export FIXTURE_EMPTY="$PWD/empty"
export FIXTURE_ISSUE="$parent" FIXTURE_REPO="$PWD"
"$@"
