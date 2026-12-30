---
type: Guide
title: Development
description: Build, test, and release the kata-herdr mod.
generated: { by: omp/claude-opus-5-6, at: 2026-12-22T19:21:37Z }
---

# Development

Back to the [guide index](README.md).

## Checks

`scripts/check.sh` runs the node tests (`npm test`), checks the layout's JSON, and loads the mod with `herdr-app check` as each of its parts: a Pane, the Board block, a link's Pane, the Worker block and its popup, the Open Kata issue… dialog and the Update kata-herdr tab. It reads no kata data and starts no serve. It needs `node` and `herdr-app` on the `PATH`, and the node tests of the CI scripts need `git`, `jq` and GNU `timeout` (without it they are skipped). Hosted CI runs the node tests on pull requests and on pushes to `main`, unless the same tree already passed under the same `.github` (a re-run always tests): the pass is recorded as a `refs/ci/ok/` ref and deleted 30 days later.

`main` takes a pull request whose head has the status `verified` and whose branch is up to date with `main`. `gh pr checks <number> --required --watch` waits for it. `.github/workflows/verdict.yml` posts it when the hosted runs of the head are done (failure once a run has failed), and the maintainer's local push gate may post it seconds after a push of a head it has checked. The newest post counts, so a hosted failure takes an early approval back; when the pull request is merged by then, or the failure is on `main`, the workflow opens an issue labelled `ci-audit`, which is fixed before other work. A pull request whose base branch changed after its runs started needs new runs to get the status: push a commit, or close and reopen it.

The node tests run the mod's logic and its runtime against stand-ins for Herdr's modules (`test/stubs`), and run `install.sh` against a release that `scripts/release.sh` builds into a temporary folder.

## Trying a change in Herdr

Copy the mod and the layout from your clone into your Herdr home; Herdr reloads the mod as the files change:

```sh
HERDR_HOME="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
mkdir -p "$HERDR_HOME/mods" "$HERDR_HOME/layouts"
rsync -a --delete --exclude .installed mods/kata-herdr/ "$HERDR_HOME/mods/kata-herdr/"
cp layouts/kata-herdr.json layouts/kata-herdr.svg "$HERDR_HOME/layouts/"
herdr-app check "$HERDR_HOME/mods/kata-herdr"
```

`--exclude .installed` keeps the install script's record of the release you had, so update checks go on; delete `.installed` to stop them while you work on the mod, since an update would replace your copy.

To try a tern-kata build, give a pane the `bin` prop: `herdr-app do tab.new '{"mod":"kata-herdr","props":{"folder":"/path/to/repo","bin":"/path/to/tern-kata"}}'`. A serve from an older release than the build is stopped when the pane connects, and the next serve started is the build's or, when a pane without `bin` starts first, the PATH's. A serve from a newer release, or from a development build, keeps serving: stop it with `hc kill tern-kata-serve` first. A serve from tern-kata 0.24 or later also stops by itself when its binary is rebuilt or replaced, so the panes pick up a new build of the same path without a kill. Panes without `bin` stop only a serve older than the PATH's tern-kata, so they leave a newer build's serve running and stop an older one's within a minute: a `bin` naming a release older than the PATH's gets its serve stopped each minute it runs one. A pane with `bin` checks only as it connects.

`herdr-app do kata-herdr.key-<name>` types a key into every shown Kata pane (`key-ctrl+d`), and `kata-herdr.click-<text>` clicks the button whose text starts with `<text>`, for driving a Pane without a keyboard. Herdr has no way to send a key to a mod's overlay from the command line, and no pointer input on Wayland, so the dialog's typing and real mouse clicks are checked by hand.

## Releasing

1. In `CHANGELOG.md`, rename `## [Unreleased]` to `## [X.Y.Z] - <date>`, add an empty `## [Unreleased]` above it, and update the links at the end.
2. Commit as `Release vX.Y.Z` on a branch, open a PR and merge it once it is `verified` (`main` takes no direct push). Then tag the merged commit on `main` as `vX.Y.Z` and push the tag.
3. The release workflow runs no tests: the tag's tree must already have a recorded CI pass. When it has none (deleted 30 days after it was recorded, the run on `main` after a fork's pull request has not ended yet, or recording it failed, which that CI run warns about), the release fails; record it with `gh workflow run test.yml --ref vX.Y.Z` and re-run the release once that is green. The workflow then builds the assets with `scripts/release.sh vX.Y.Z` and publishes them with the tag's changelog section as the notes: `kata-herdr.tar.gz` (for `install.sh`), `kata-herdr.zip` (for `install.ps1`), `checksums.txt` and `version.txt`. Kata panes see the release within the hour.

`scripts/release.sh vX.Y.Z dist` builds the same assets locally from `HEAD`; it fails when the changelog has no section for the version. To try the install scripts against them, point `KATA_HERDR_BASE_URL` at the folder (`file:///…/dist` for `install.sh`) or at a web server serving it, and `HERDR_APP_HOME` at a throwaway Herdr home.

When a release needs a newer tern-kata, raise `TERN_KATA_MIN` in `mods/kata-herdr/lib/release.js` (the install scripts and the Update tab read it) and say so in the changelog.

## Screenshots

`preview.png`, the picture Herdr's gallery shows, and the images in `docs/images` come from a throwaway Herdr on an example Project, `acme-shop`, so no real Issues or sessions show. The README shows `docs/images/layout.png`, the same picture as `preview.png`: replace both together. `scripts/demo.sh [DIR]` starts one on Linux under Wayland: its own home, herdr-core, kata daemon and serve under DIR (`/tmp/kata-herdr-demo` by default), this checkout's mod and layout, and the acme-shop Issues, with the kata-herdr layout shown. It copies the `hc`, `herdr-app`, `kata` and `tern-kata` binaries from your `PATH` rather than linking them, since updating the demo's herdr-core would write to the binary it runs. In a shell, `. DIR/env.sh` points `herdr-app`, `hc` and `kata` at the demo; drive it with `herdr-app do` (`kata-herdr.key-…`, `pane.split`, `tab.new`) and `hc send` for its terminal, and take each picture with `herdr-app shot`. `DIR/stop.sh` stops it; then delete DIR. Run the stop commands only after `env.sh`: in a plain shell they stop your own Herdr, herdr-core and kata daemon.
