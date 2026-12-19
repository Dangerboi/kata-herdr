---
type: Guide
title: How it runs
description: Understand how kata-herdr starts and connects to tern-kata.
generated: { by: codex/gpt-6.1-terra, at: "2026-12-19T18:51:07Z" }
---

# How it runs

Back to the [guide index](README.md).

A Kata pane is tern-kata's Pane. tern-kata runs it in `tern-kata serve`, and kata-herdr draws what the Pane sends with Herdr's native widgets and sends back your keys, clicks, drags and typing. tern-kata decides what the Pane shows and does; kata-herdr decides where it opens and keeps it connected.

## One serve for every pane

The first Kata pane starts `tern-kata serve` as an `hc` terminal named `tern-kata-serve`. Every Kata pane on the machine shares that one serve, each with its own Pane for its own folder. serve writes where it listens to `~/.cache/tern-kata/serve.json`, and the panes read it to connect. You can see it with `hc ls`, and read what it printed with `hc read tern-kata-serve`.

- **serve stops** (`hc kill tern-kata-serve`, a reboot, a crash): each pane starts it again and reconnects by itself. A pane that loses its connection three times in a row within ten seconds of opening stops and waits for a key or a click, with the reason.
- **You quit the Pane** (Q): the pane says tern-kata quit and waits for a key or a click to open it again.
- **The Pane fails** (a folder that isn't absolute, an Issue reference tern-kata can't open): the pane shows serve's reason and waits.
- **A machine doesn't answer** (it is off or offline): the pane says so and tries again every 30 seconds, and at once on a key or a click.
- **Herdr reloads the mod** (an update, or an edit to its files): each pane opens a new Pane. serve ends the old one within a minute, once its heartbeat stops.

## Versions

A serve from tern-kata 0.24 or later stops by itself once the binary it was started from is replaced (an update, a reinstall, another build), and the panes reconnect to a serve started from the new binary; open Panes lose what they held in memory, such as unsent Drafts. An older serve keeps running after tern-kata is updated under it, so kata-herdr also compares the version serve writes to `serve.json` with `tern-kata --version` on the same machine (the `bin` prop's build for a pane that names one). When both are releases and the binary's is newer, it stops serve with `hc kill tern-kata-serve`, and the panes reconnect to a serve started from the new tern-kata. A pane checks as it connects, whatever protocol serve speaks; Kata panes check this computer's serve against the PATH's tern-kata once a minute (one look per app; panes whose serve is on another machine, and panes with the `bin` prop, don't look); and the Update kata-herdr tab checks when it looks. One pane stops a given serve, and the others wait for the new one; when hc can't stop it, the next check tries again. A serve on another machine is checked only when a pane connects to it. A development build on either side is never stopped this way.

The mod and serve also check that they speak the same protocol. A serve that speaks another one and isn't stopped as above (a development build, or the same release) is named, with the `hc kill` command that stops it: update tern-kata (`tern-kata update`) on that machine, then stop the old serve, and the next pane starts the new one. kata-herdr v0.1.0 and later need tern-kata v0.20.0 or newer.

## Upgrading from kata-herdr's own view

Before v0.1.0, kata-herdr drew its own list, Board, cards and Pages from the kata CLI. That code is gone, and tern-kata's Pane takes its place:

- Views saved in kata-herdr (Herdr's shared `kata-herdr.views`) aren't read. Make them again in the Pane: Menu → Views → New view.
- **Kata: refresh** is gone: the Pane follows kata's changes as they happen. **Kata: start agent on selected Issue** is gone: press W in the Pane.
- Keys are tern-kata's: press `?` in the Pane for the ones on screen.
