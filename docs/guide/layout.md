---
type: Guide
title: The layout
description: Use and customize the kata-herdr layout and its blocks.
generated: { by: codex/gpt-6.1-terra, at: "2026-12-19T18:51:07Z" }
---

# The layout

Back to the [guide index](README.md).

The kata-herdr layout is Herdr's main layout with a column on the right: the Board block on top and the Worker block under it. Switch to it with `herdr-app do layout.switch '{"name":"kata-herdr"}'`, or press Ctrl+Shift+L until it comes up; Ctrl+Shift+L again goes on to the next layout, and `'{"name":"main"}'` goes straight back. Switching layouts changes only the window: your spaces, tabs and terminals stay as they are.

## The Board block

The Board block is a Kata pane on its Board Page, for the Project of the focused terminal's folder. Focus a terminal in another repo and it shows that repo's Project; focus a mod, a Kata pane included, or nothing, and it keeps the one it has. A folder with no kata Project shows tern-kata's notice that the Board needs one.

At the column's 520 pixels the Board shows its Column view: a chip for each of kata's four columns (Open, In progress, Needs attention, Closed) with its count, over a list of the chosen column's Issues. Click a chip, or press ← and → with the Board focused, to choose a column; click a row to select its Issue, and press Enter or double-click it to open the Issue. A wider Board shows the four columns side by side as cards, as a Kata pane in a tab of its own does, and since tern-kata 0.23 a closed card names its close reason under the title. The columns come with tern-kata 0.22, which calls the last one Done (Closed since 0.23); an older tern-kata shows its Lanes in the same places:

![A Kata pane in its own tab on the Board Page, the acme-shop Issues as cards in the Open, In progress, Needs attention and Closed columns, each closed card with its close reason](../images/board.png)

To make the column wider or narrower, run `herdr-app do layout.resize '{"id":"kata","px":780}'` with the width you want, from 280 to 1400 pixels. Herdr keeps the width in its own state for the layout (`layouts/.state/kata-herdr.json`), apart from the layout file, so a kata-herdr update keeps it.

The Board takes the keyboard when you click it, or when `pane.go` (Alt+← or Alt+→, or Alt+H, J, K or L, in Herdr's default keys) moves the focus to it. Its keys are tern-kata's: `?` lists the ones on screen, Esc opens the Menu, and `1` to `6` switch Pages.

## The Worker block

The line under the Board says what herdr-kata's worker is doing for the Board's Project: `● worker terminal live · 2 running in project` while a worker terminal runs on that machine, `○ no worker terminal · 0 running in project` when none does, and `? unknown` when it can't tell. A worker terminal is a live `hc` terminal whose `kata.worker` label starts with `herdr-kata-`, which is how [herdr-kata](https://github.com/salmonumbrella/herdr-kata) labels its worker; tern-kata's own worker (`tern-kata worker`) doesn't count. The running count is the Project's running cron runs, whoever runs them (`100+` means at least 100). `(2 stale)` follows it when kata marks that many of them stale (`(2+ stale)` past one page), and `cron paused` shows when the Project's cron is paused in kata; the popup says who paused it, when and why. Before kata 0.25 the count falls back to the newest 100 runs; stale and pause marks show only when the daemon sends them. The block reads the terminals, the runs and `kata cron capabilities` every 15 seconds and when the focus moves to another terminal. Click it for a popup listing those terminals and runs. It states what `hc`, `kata cron run list` and `kata cron capabilities` report, not whether the worker holds its lock.

## Kata links in your own layout

Herdr sends a Ctrl-click on a link to a mod only when the shown layout names that mod in its `link_handlers` list. The kata-herdr layout names kata-herdr. Herdr's own layouts, `main` among them, name none, so in them a Ctrl-click on a kata link opens the browser.

Herdr replaces its own layouts each time it starts, and moves an edited one aside, so add kata-herdr to a copy:

1. Clone the layout you use. From a terminal, `herdr-app do layout.clone '{"name":"main","as":"my-main"}'`; or from the palette, **Duplicate layout**. Herdr switches to the clone.
2. Open `layouts/my-main.json` in your Herdr home and add `"link_handlers": ["kata-herdr"]` to its top-level object. If it already has a `link_handlers` list, add `"kata-herdr"` to the end of it.

On Linux and macOS, `jq` makes step 2 one line, keeping the list's order:

```sh
L="${HERDR_APP_HOME:-$HOME/.config/herdr-app}/layouts/my-main.json"
jq '.link_handlers = (.link_handlers // [] | if index("kata-herdr") then . else . + ["kata-herdr"] end)' "$L" > "$L.new" && mv "$L.new" "$L"
```

Herdr applies the edit at once. A layout you made yourself, rather than cloned, gets kata-herdr in its list from Herdr the first time Herdr sees kata-herdr's link rules; the same edit adds it otherwise.

## Changing the layout

The install script replaces `layouts/kata-herdr.json` with each release, so changes you make to it don't last. To change the column, its blocks or the look, clone it as above (`'{"name":"kata-herdr","as":"my-kata"}'`) and edit the clone. The blocks are the kata-herdr mod with props: `{"view": "board"}` for the Board and `{"view": "worker"}` for the Worker block; [RECIPE.md](../../RECIPE.md) has the whole node tree.
