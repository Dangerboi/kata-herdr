kata-herdr is a Herdr mod and layout that draw tern-kata's Pane (`tern-kata serve`). Herdr's own reference for mods, layouts and commands is `AGENTS.md` in the Herdr home (`~/.config/herdr-app`), with `herdr.d.ts` and `gpui-kit.d.ts` beside it.

Issues live in kata, project `kata-herdr` (`.kata.toml`), driven through the `kata` CLI. Work in tern-kata itself (the Pane, `tern-kata serve`, the worker) is tracked in the `tern-kata` project.

## Checks

- Before each commit: `scripts/check.sh` (node tests, layout JSON, `herdr-app check` of each part).
- A new part of the mod (a props value that picks another view) gets its props line in `scripts/check.sh`.
- UI changes: install the mod into a Herdr home ([Development](docs/guide/development.md#trying-a-change-in-herdr)) and look at it with `herdr-app shot`. Pictures for the docs come from the throwaway Herdr that page's Screenshots section describes, never from a person's own window.

## Branches

`main` is protected: work lands through a pull request whose head is `verified` (docs/guide/development.md) on a branch up to date with `main`; no approval is needed, and only an admin can merge past a red check. Branch from `main`, push the branch, open the PR with `gh pr create`, and merge it once the check passes.

## Changelog and commits

- Every user-visible change adds its line under `## [Unreleased]` in `CHANGELOG.md` (Keep a Changelog sections, then `####` areas such as Panes, Install), in user terms.
- Commits use conventional commit subjects (`fix:`, `feat:`, `docs:`, `test:`). Name no kata ids in code, comments, tests or commit messages here.
- Releasing: [Development](docs/guide/development.md#releasing). The tern-kata minimum lives in `TERN_KATA_MIN` in `mods/kata-herdr/lib/release.js`, and the install scripts read that line as it is written.

## Docs

The README is the overview with Install and Updating; `docs/guide/` holds the rest, indexed in `docs/guide/README.md`. `RECIPE.md` is the Herdr gallery's build brief and follows the order Herdr's `AGENTS.md` gives for it: keep its Built from and Done when in step with the files.
