# kata-herdr
tern-kata for Herdr: browse and edit kata issues as a Herdr mod

## What it does

"Open Kata" in the Herdr command palette opens a pane beside the focused
terminal. The pane shows that folder's kata Project as a nested list (id,
priority, title, children, owner, age). Next to it, or in place of it when the
pane is narrow, is the selected Issue: its facts, Markdown body, children, and
Comments and Links tabs. The pane reads kata again every 5 seconds while the pane is open, so changes made anywhere show up there.

The data comes from the `kata` CLI (`kata list` and `kata show` with `--json`),
run in the pane's folder. Nothing is written to kata yet. List reads start at
64 Issues per page and reduce the page size when output reaches Herdr's 8 MiB
limit. A single Issue above that limit cannot be loaded.

At startup Herdr can initially expose only the space folder, before the sibling
terminal's folder is available. If that folder is unbound, focus the Kata pane
or use Refresh after the terminal has loaded to retry with its folder. There is
no reliable per-copy startup identity for automatic discovery in that state.

## Install

You need [kata](https://github.com/kenn-io/kata) on `PATH` and a repo where
`kata init` has been run. Copy the mod into your Herdr home:

```sh
cp -R mods/kata-herdr ~/.config/herdr-app/mods/kata-herdr
```

Set `HERDR_APP_HOME` to use a different home. Then open the command palette in
a terminal inside the repo and run **Open Kata**.

To check that the mod loads without opening it:

```sh
herdr-app check ~/.config/herdr-app/mods/kata-herdr
```

## Keys

| Where | Keys | Does |
|---|---|---|
| List | ↑ ↓ or j k | Move the selection |
| List | ← h / → l | Fold, go to the parent / unfold |
| List | Enter, or click the selected row | Open the detail |
| Anywhere | Tab | Switch between list and detail |
| Detail | ← → | Switch between Comments and Links |
| Detail | Esc | Back to the list |
| Anywhere | Ctrl+R | Read kata again |

## Development

`scripts/check.sh` runs the unit tests (`node --test test/`). Then it builds
a throwaway kata home and repo with `scripts/fixture.sh` and runs
`herdr-app check` against them. The fixture never touches your own kata data
or Herdr home.
