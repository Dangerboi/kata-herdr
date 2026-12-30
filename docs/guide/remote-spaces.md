---
type: Guide
title: Spaces on another machine
description: Connect Kata panes to spaces on another machine.
generated: { by: omp/claude-opus-5-6, at: 2026-12-28T18:23:36Z }
---

# Spaces on another machine

Back to the [guide index](README.md).

Herdr shows spaces on other machines, added in Settings → Machines or with `hc machine add`. A Kata pane for such a space runs its Pane in that machine's `tern-kata serve`, with that machine's kata, its daemon and its folders. The Board block does the same when the focused terminal is on another machine.

## What the pane does

1. It reads serve's endpoint file on that machine, and starts serve there (`hc run --on <machine>`) when none runs. A serve from an older tern-kata release than that machine's `tern-kata --version` is stopped first (`hc kill <machine>/tern-kata-serve`); see [Versions](how-it-runs.md#versions).
2. serve listens on that machine's `127.0.0.1` only, so the pane opens an ssh port forward to it: an `hc` terminal on this computer named `tern-kata-tun-…`, running `ssh -N -L 127.0.0.1:<port>:127.0.0.1:<serve's port> <target>`, with `<target>` what `hc machine ls` shows for the machine.
3. It connects through the tunnel. Every pane for that machine shares one tunnel. When serve restarts on another port, the next pane opens a new tunnel and stops the old ones; a tunnel that ends as it starts, because its local port is taken, is tried again on another port.

A pane belongs to its space: opened in one Herdr app and shown in another app on the same core (a Windows app with spaces on a Linux machine, and an app on that Linux machine), it runs on the space's machine in both.

## What the machine needs

- tern-kata v0.20.0 or newer on its `PATH`, and kata v0.25.0 or newer with its daemon.
- `ssh <target>` from this computer logs in without a prompt: a key, or an agent that holds one. The tunnel runs with `-o BatchMode=yes`, so a password or a new host key stops it. Run `ssh <target> true` once in a terminal to accept the host key and check that it logs in.

## Limits

- A machine added with `--via`, or one that dials in to this computer's core and isn't in its `hc machine ls`, has no ssh target here: the pane says so.
- The other machine is taken to run Linux or macOS. A space on a Windows machine, reached from another computer, isn't supported. Herdr on Windows itself works: its own spaces run serve on Windows.
- When the tunnel doesn't open, the pane names the `ssh` command to check.
