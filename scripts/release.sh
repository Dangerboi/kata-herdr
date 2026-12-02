#!/bin/sh
# Builds the release assets into DIST (default dist/) without publishing: kata-herdr.tar.gz (install.sh) and kata-herdr.zip
# (install.ps1), each holding mods/kata-herdr, the kata-herdr layout, version.txt and LICENSE; checksums.txt (the archives);
# and version.txt, which the mod's release check and the Update kata-herdr tab read.
# Usage: scripts/release.sh vX.Y.Z [DIST]
set -eu

tag=${1:?usage: scripts/release.sh vX.Y.Z [DIST]}
dist=${2:-dist}
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"

version=${tag#v}
case $version in
*[!0-9.]* | *..* | .* | *.) echo "\"$tag\" is not a release tag such as v0.2.0" >&2; exit 1 ;;
esac
scripts/release-notes.sh "$tag" >/dev/null

rm -rf "$dist"
mkdir -p "$dist"
dist=$(cd "$dist" && pwd)
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT

mkdir -p "$stage/mods" "$stage/layouts"
# The mod as git has it at this commit: no untracked or ignored files, no marker from an install.
git archive HEAD mods/kata-herdr | tar -x -C "$stage"
cp layouts/kata-herdr.json layouts/kata-herdr.svg "$stage/layouts/"
cp LICENSE "$stage/"
printf '%s\n' "$version" >"$stage/version.txt"

(cd "$stage" && tar -czf "$dist/kata-herdr.tar.gz" mods layouts version.txt LICENSE)
(cd "$stage" && zip -qr "$dist/kata-herdr.zip" mods layouts version.txt LICENSE)
printf '%s\n' "$version" >"$dist/version.txt"
(cd "$dist" && sha256sum kata-herdr.tar.gz kata-herdr.zip >checksums.txt)
