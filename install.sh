#!/bin/sh
# Installs or updates kata-herdr for Herdr on Linux or macOS: curl -fsSL https://raw.githubusercontent.com/Dangerboi/kata-herdr/main/install.sh | sh
# KATA_HERDR_BASE_URL replaces the download location (default: the latest GitHub release); HERDR_APP_HOME is the Herdr home
# it installs into (default ~/.config/herdr-app).
set -eu

die() {
	echo "install.sh: $*" >&2
	exit 1
}

fetch() { # $1 url, $2 output file
	if command -v curl >/dev/null 2>&1; then
		curl -fsSL -o "$2" "$1"
	elif command -v wget >/dev/null 2>&1; then
		wget -q -O "$2" "$1"
	else
		die "need curl or wget to download kata-herdr"
	fi
}

sha256() {
	if command -v sha256sum >/dev/null 2>&1; then
		sha256sum "$1" | cut -d ' ' -f 1
	elif command -v shasum >/dev/null 2>&1; then
		shasum -a 256 "$1" | cut -d ' ' -f 1
	else
		die "need sha256sum or shasum to verify the download"
	fi
}

# 0 when version $1 is older than $2 (both X.Y.Z).
older() {
	[ "$1" != "$2" ] && [ "$(printf '%s\n%s\n' "$1" "$2" | sort -t . -k 1,1n -k 2,2n -k 3,3n | head -n 1)" = "$1" ]
}

# The whole script is one function called last, so a download cut short runs nothing.
main() {
	base=${KATA_HERDR_BASE_URL:-https://github.com/Dangerboi/kata-herdr/releases/latest/download}
	home=${HERDR_APP_HOME:-$HOME/.config/herdr-app}
	asset=kata-herdr.tar.gz

	tmp=$(mktemp -d)
	trap 'rm -rf "$tmp"' EXIT

	echo "Downloading $asset"
	fetch "$base/$asset" "$tmp/$asset" || die "could not download $base/$asset"
	fetch "$base/checksums.txt" "$tmp/checksums.txt" || die "could not download $base/checksums.txt"
	want=$(awk -v f="$asset" '$2 == f { print $1 }' "$tmp/checksums.txt")
	[ -n "$want" ] || die "checksums.txt has no entry for $asset"
	got=$(sha256 "$tmp/$asset")
	[ "$got" = "$want" ] || die "checksum mismatch for $asset (expected $want, got $got); nothing was installed"

	mkdir "$tmp/x"
	tar -xzf "$tmp/$asset" -C "$tmp/x"
	version=$(cat "$tmp/x/version.txt")
	[ -f "$tmp/x/mods/kata-herdr/main.js" ] || die "$asset holds no mods/kata-herdr; nothing was installed"

	mkdir -p "$home/mods" "$home/layouts"
	for f in kata-herdr.json kata-herdr.svg; do
		cp "$tmp/x/layouts/$f" "$home/layouts/.$f.new"
		mv -f "$home/layouts/.$f.new" "$home/layouts/$f"
	done

	need=$(sed -n 's/^export const TERN_KATA_MIN = "\(.*\)";$/\1/p' "$tmp/x/mods/kata-herdr/lib/release.js")
	if have=$(tern-kata --version 2>/dev/null); then
		have=$(printf '%s\n' "$have" | sed -n 's/^[^0-9]*\([0-9][0-9]*\.[0-9][0-9]*\.[0-9][0-9]*\).*/\1/p' | head -n 1)
		if [ -n "$need" ] && [ -n "$have" ] && older "$have" "$need"; then
			echo "tern-kata v$have is older than v$need, which kata-herdr needs: run tern-kata update" >&2
		fi
	else
		echo "kata-herdr needs tern-kata v$need or newer on the PATH, on this machine and on each machine with spaces you open Kata in:" >&2
		echo "  curl -fsSL https://raw.githubusercontent.com/Dangerboi/tern-kata/main/install.sh | sh" >&2
	fi

	# Herdr reloads a mod when a file in its folder changes, and loads every folder in mods/, so the new folder is put together
	# beside mods/ under a hidden name, with the installer's marker already in it, and renamed into place last: the reload it
	# sets off may end the Update kata-herdr tab that runs this script.
	new="$home/.kata-herdr.new"
	old="$home/.kata-herdr.old"
	rm -rf "$new" "$old"
	cp -R "$tmp/x/mods/kata-herdr" "$new"
	printf '{"version": "%s", "installed": "%s"}\n' "$version" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >"$new/.installed"
	[ ! -e "$home/mods/kata-herdr" ] || mv "$home/mods/kata-herdr" "$old"
	if ! mv "$new" "$home/mods/kata-herdr" || [ ! -f "$home/mods/kata-herdr/main.js" ]; then
		rm -rf "$home/mods/kata-herdr" || :
		[ -e "$old" ] || die "could not move kata-herdr into $home/mods"
		mv "$old" "$home/mods/kata-herdr" || die "could not move the new kata-herdr into $home/mods, nor the one you had back from $old"
		die "could not move the new kata-herdr into $home/mods; the one you had is back in place"
	fi
	rm -rf "$old" || :
	echo "Installed kata-herdr v$version to $home/mods/kata-herdr, and the kata-herdr layout"

	if command -v herdr-app >/dev/null 2>&1; then
		if out=$(HERDR_APP_HOME="$home" herdr-app check "$home/mods/kata-herdr" 2>&1); then
			echo "herdr-app check passed"
		else
			echo "herdr-app check failed:" >&2
			echo "$out" >&2
		fi
	else
		echo "herdr-app is not on this PATH, so the mod wasn't checked; Herdr loads it when it starts"
	fi

	echo "In Herdr: the palette's Open Kata opens a Kata pane; herdr-app do layout.switch '{\"name\":\"kata-herdr\"}' shows the layout."
}

main
