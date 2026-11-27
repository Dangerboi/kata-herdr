# kata-herdr
tern-kata for Herdr: browse and edit kata issues as a Herdr mod

## What it does

"Open Kata" in the Herdr command palette opens a pane beside the focused
terminal. The pane shows that folder's kata Project as a nested list (id,
priority, title, children, owner, age). Next to it, or in place of it when the
pane is narrow, is the selected Issue: its facts, Markdown body, children, and
Comments and Links tabs. The pane reads kata again every 5 seconds while the pane is open, so changes made anywhere show up there.

The data comes from the `kata` CLI (`kata list` and `kata show` with `--json`),
run in the pane's folder. Nothing is written to kata yet. List reads start with
one unlimited request. Herdr 0.1.18 clips exec output at 8 MiB, sometimes in
the middle of a UTF-8 character; a clipped JSON response is retried in pages
of 64, halving as needed, and the page size that fits is remembered for as
long as the pane stays on that folder, so a Project over 8 MiB costs one read
per page on each refresh. `kata list` has no compact output, so one Issue over
8 MiB makes the list unreadable here: the pane says the Issue list is too large
and keeps showing the last list it read.
Browsing requires Kata daemon API 0.27.0 or later. Every list read, including
the first unlimited one, asks for `--sort created`, and kata refuses that sort
on older daemons. The pane then shows kata's own message (for example
"paginated list requires daemon API 0.27.0 or newer; this daemon reports
0.26.0; upgrade the daemon") under "Kata daemon too old", not as a lost
connection. Herdr 0.1.18 exposes no window visibility fact, so polling
continues while a pane is open in a hidden tab.

At startup Herdr can initially expose only the space folder, before the sibling
terminal's folder is available. Focus the Kata pane or use Refresh after the
terminal has loaded to switch to its folder, even if the space has a Project. There is
no reliable per-copy startup identity for automatic discovery in that state.

If the folder has no kata Project, the pane says so and keeps checking every
5 seconds, so it picks up a `kata init` without reopening. Refresh (↻ or
Ctrl+R) checks at once; while the pane is still on the startup space folder,
the first Refresh after the terminal loads switches to the terminal's folder.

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
or Herdr home. Hosted CI runs the Node tests; native Herdr checks run locally.
