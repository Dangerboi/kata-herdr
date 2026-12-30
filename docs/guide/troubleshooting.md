---
type: Guide
title: Troubleshooting
description: Resolve common kata-herdr installation and connection problems.
generated: { by: omp/claude-opus-5-6, at: 2026-12-28T18:29:14Z }
---

# Troubleshooting

Back to the [guide index](README.md).

**A Ctrl-click on a kata link opens the browser.** The shown layout doesn't name kata-herdr as a link handler. Herdr's own layouts, `main` among them, name none. Switch to the kata-herdr layout, or add kata-herdr to a copy of yours: see [Kata links in your own layout](layout.md#kata-links-in-your-own-layout).

**A pane names an older tern-kata serve and its protocol.** A serve from a tern-kata older than this kata-herdr needs still runs. Run `tern-kata update` on that machine, then the `hc kill` command the pane names; the next pane starts the new serve.

**A pane or `tern-kata update` says kata is too old.** tern-kata v0.27.1 and later need a kata daemon v0.25.0 or newer. On the machine the space is on, run `kata update`, then `kata daemon restart`, and try again.

**A pane says `tern-kata serve did not start`.** The reason after it says why; most often tern-kata isn't on the `PATH` of that machine's terminals. Install it there (see [tern-kata's Install](https://github.com/Dangerboi/tern-kata#install)) and press a key in the pane.

**The Board says it needs a Project.** The focused terminal's folder isn't bound to a kata Project. Run `kata init` in the repo, or focus a terminal in one that is.

**A pane for another machine's space says the tunnel did not open.** Run the `ssh` command the pane names in a terminal on this computer: it must log in without a prompt. See [What the machine needs](remote-spaces.md#what-the-machine-needs).

**Update kata-herdr can't read the latest release.** The tab reads `version.txt` from GitHub with `curl`. Check that this computer reaches github.com, or run the install one-liner from a terminal, which says what failed.

**The installer says `herdr-app check failed:` and gives a reason.** The mod is installed all the same; the check only loads it once more as a test, and Herdr loads it as it runs. On Windows, run over ssh or anywhere without a desktop session, the reason is `cannot open windows while headless`, which is harmless. Any other reason is worth an issue on this repo, with the output.

**Typing with an input method (IME) doesn't reach the search or filter field.** Herdr gives mods no composition events, so composed text can't reach the Pane's own typed-in fields (search, filter, the Menu's filter). Native text fields, such as comments and descriptions, take it.

**An edit to the mod's files is gone after an update.** The install script replaces `mods/kata-herdr` whole. To change the mod, clone it in Herdr (`herdr-app do mod.clone '{"name":"kata-herdr","as":"my-kata"}'`) and point a copy of the layout at the clone: its blocks' `mod` and its `link_handlers` both name `my-kata`. The clone's palette entries and Update kata-herdr still open and update `kata-herdr`, the original; updating the clone is yours to do. Its **Open Kata** and **Open Kata Inbox** go to a `kata-herdr` pane on screen, so with only the clone's blocks showing they open nothing: open a Kata pane with **Open Kata issue…** or a kata link first.
