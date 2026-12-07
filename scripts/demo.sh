#!/bin/sh
# Starts a throwaway Herdr for screenshots: its own home, herdr-core, kata daemon and tern-kata serve under DIR (default
# /tmp/kata-herdr-demo), with this checkout's mod and layout and the acme-shop example Project, so no real Issue or session
# shows. Linux with Wayland. Needs hc, herdr-app, kata and tern-kata on the PATH, which it copies (updating the demo's
# herdr-core would write to a linked binary), and git and jq. DIR/env.sh sets a shell up to drive it; DIR/stop.sh stops it.
# Usage: scripts/demo.sh [DIR]
set -eu

root=$(cd "$(dirname "$0")/.." && pwd)
T=${1:-/tmp/kata-herdr-demo}
[ ! -e "$T" ] || { echo "$T exists: remove it or pass another folder" >&2; exit 1; }
wayland=${XDG_RUNTIME_DIR:-/run/user/$(id -u)}/${WAYLAND_DISPLAY:-wayland-0}
B="$T/home/.local/bin"
mkdir -p "$B"
for b in hc herdr-app kata tern-kata; do
	src=$(command -v "$b") || { echo "$b isn't on the PATH" >&2; exit 1; }
	cp "$(readlink -f "$src")" "$B/$b"
done

# Everything the demo starts reads its data from here: no variable may point it at a real store, home or git config. Herdr's
# terminals and the serve they start see HOME and XDG_RUNTIME_DIR, not KATA_HOME, so kata keeps its data under HOME.
unset KATA_HOME KATA_DB KATA_DSN KATA_LISTEN KATA_SERVER KATA_AUTH_TOKEN KATA_AUTH_TOKEN_FILE KATA_AUTHOR GIT_CONFIG_GLOBAL \
	XDG_CONFIG_HOME XDG_STATE_HOME XDG_DATA_HOME XDG_CACHE_HOME HC_TERMINAL_SOCKET HC_SCOPE HC_TERMINAL_ID
export HOME="$T/home" XDG_RUNTIME_DIR="$T/run" WAYLAND_DISPLAY="$wayland" SHELL=/bin/bash KATA_TELEMETRY_ENABLED=0
export PATH="$B:/usr/local/bin:/usr/bin:/bin" HERDR_APP_HOME="$HOME/.config/herdr-app"
A=$HERDR_APP_HOME
mkdir -p "$A/mods" "$A/layouts" "$XDG_RUNTIME_DIR" "$T/repos/acme-shop" "$T/repos/acme-infra"
chmod 700 "$XDG_RUNTIME_DIR"
printf 'export HOME="%s" XDG_RUNTIME_DIR="%s" WAYLAND_DISPLAY="%s" HERDR_APP_HOME="%s" PATH="%s:$PATH"\n' "$HOME" "$XDG_RUNTIME_DIR" "$wayland" "$A" "$B" >"$T/env.sh"
printf '#!/bin/sh\n. "%s"\nherdr-app do window.close; hc server stop; kata daemon stop\n' "$T/env.sh" >"$T/stop.sh"
chmod +x "$T/stop.sh"
printf '%s\n' "PS1='\\[\\e[1;32m\\]alice@acme\\[\\e[0m\\]:\\[\\e[1;34m\\]\\w\\[\\e[0m\\]\\$ '" >"$HOME/.bashrc"
cp -R "$root/mods/kata-herdr" "$A/mods/"
cp "$root/layouts/kata-herdr.json" "$root/layouts/kata-herdr.svg" "$A/layouts/"
printf '{"frame.welcomed": "skipped"}\n' >"$A/shared.json"
# Without this record Herdr shows an "Updated to <version>" toast on its first start, which would land in the pictures.
printf '{"last_run": "%s", "presented": []}\n' "$("$B/herdr-app" --version | sed 's/^[^0-9]*//; s/ .*//')" >"$A/update-notes.json"
printf '{"state": "windowed", "bounds": [20.0, 20.0, 1920.0, 1080.0]}\n' >"$A/window.json"
git config --global user.name "Alice Doe"
git config --global user.email alice@acme.example
for r in acme-shop acme-infra; do (cd "$T/repos/$r" && git init -q -b main && git commit -q --allow-empty -m init); done

kata daemon start >/dev/null
shop="$T/repos/acme-shop"
infra="$T/repos/acme-infra"
kata --workspace "$shop" init --project acme-shop --json >/dev/null
kata --workspace "$infra" init --project acme-infra --json >/dev/null
d() { date -d "$1" +%F; }
mk() { ws=$1 title=$2; shift 2; kata --workspace "$ws" create "$title" --json --as alice "$@" | jq -r .issue.short_id; }
cert_infra=$(mk "$infra" "Renew the payments TLS certificate" --body "The certificate on pay.acme.example expires next month." --priority 1 --owner carol)
pg=$(mk "$shop" "Upgrade the database to Postgres 17" --body "Move production and staging to Postgres 17." --priority 2 --owner bob)
v2=$(mk "$shop" "Checkout v2" --body "Rebuild checkout as a single page with saved wallets." --priority 1 --owner alice --label spec)
cert=$(mk "$shop" "Get the production Apple Pay merchant certificate" --body "Request it from the Apple developer account; needs an admin." --priority 1 --owner alice --meta deadline_on="$(d tomorrow)")
ap=$(printf '%s\n' "Offer Apple Pay on Safari and iOS when the device supports it." "" \
	"- Show the button only when \`ApplePaySession.canMakePayments()\` is true" \
	"- Fall back to the card form on any merchant validation error" "- Record the wallet type on the order" |
	mk "$shop" "Add Apple Pay to checkout" --priority 1 --owner alice --label feature --label payments --parent "$v2" \
		--blocked-by "$cert" --related "acme-infra#$cert_infra" --meta deadline_on="$(d '+3 days')" --body-stdin)
mk "$shop" "Validate postcode before payment" --body "Reject a postcode that doesn't match the country before the card is charged." --priority 0 --label needs-review --owner bob --parent "$v2" --meta deadline_on="$(d yesterday)" >/dev/null
mk "$shop" "Store the wallet type on orders" --body "Add a wallet column so reports can split Apple Pay from cards." --priority 2 --parent "$v2" --owner bob --meta scheduled_on="$(d '+5 days')" >/dev/null
cb=$(mk "$shop" "Cart badge shows a stale count after removing an item" --body "Remove the last item: the badge still says 1 until reload." --priority 1 --label bug)
mk "$shop" "Write a runbook for payment outages" --body "Who to page, how to switch providers, how to tell customers." --priority 3 --meta scheduled_on="$(d today)" >/dev/null
mk "$shop" "Search ignores accented characters" --body "Searching for creme misses Crème brûlée." --priority 2 --label bug --related "$cb" >/dev/null
mk "$shop" "Update the footer links" --body "Point the legal links at the new policy pages." --priority 3 >/dev/null
old=$(mk "$shop" "Remove the unused coupon banner" --body "The banner shipped last year and no campaign uses it." --priority 3)
kata --workspace "$shop" close "$old" --done -m "The banner and its styles are removed from the storefront and the build." --evidence external:demo >/dev/null
mk "$shop" "Fix refund currency" --body "EUR refunds are mailed as USD." --priority 2 --label bug --label payments --owner bob --meta work.attention=stuck --meta work.attention_msg="Needs the bank's currency table" --meta deadline_on="$(d '+6 days')" >/dev/null
mk "$shop" "Product images load slowly on mobile" --body "Serve resized WebP images below 800px." --priority 2 >/dev/null
mk "$shop" "Get the PSD2 exemption confirmed by the bank" --body "We asked the bank for a transaction-risk exemption on payments under 30 EUR." --priority 2 --owner carol >/dev/null
kata --workspace "$shop" comment "$ap" -m "Merchant validation works in the sandbox. Waiting on the production certificate." --as bob >/dev/null
kata --workspace "$shop" comment "$ap" -m "Certificate request is in. I'll test on a real device once it lands." --as alice >/dev/null
kata --workspace "$shop" close "$pg" --done -m "Production and staging run Postgres 17; migrations and backups verified." --evidence external:demo >/dev/null

cd "$shop"
setsid nohup "$B/herdr-app" >"$T/app.log" 2>&1 </dev/null &
sleep 8
herdr-app do space.new "{\"folder\":\"$shop\",\"name\":\"acme-shop\"}" >/dev/null
herdr-app do layout.switch '{"name":"kata-herdr"}' >/dev/null
echo "Demo Herdr running. Add Apple Pay to checkout is acme-shop#$ap."
echo "Drive it from a shell after: . \"$T/env.sh\"   (then herdr-app shot picture.png)"
echo "Stop it with \"$T/stop.sh\", then remove $T."
