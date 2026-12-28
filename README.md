# kata-herdr

Browse and edit [kata](https://katatracker.com/) Issues in [Herdr](https://herdr.dev), drawn with Herdr's own widgets.

kata ([source](https://github.com/kenn-io/kata)) is an issue tracker built for coding agents and the people steering them: agents create, claim and close Issues from its CLI, and you follow the same work beside their terminals. kata-herdr puts [tern-kata](https://github.com/Dangerboi/tern-kata)'s Pane in Herdr: the Issues list and detail, the Board, Jobs, Runs, Workflows and Attention, with every key, card, menu and drag tern-kata has, next to the terminals your agents run in.

![The kata-herdr layout on the acme-shop example Project: a terminal listing the Project's Issues with a kata link, a Kata pane under it showing "Add Apple Pay to checkout", and the Board in the column on the right showing the Open, In progress, Needs attention and Closed columns](docs/images/layout.png)

## Features

**Kata panes.** **Open Kata** in the command palette opens a Pane beside the focused pane, on the focused terminal's folder (with a Kata pane focused, a terminal's in its tab, else the space's) and its kata Project; **Open Kata Inbox** opens one on the Inbox. The Pane keeps that folder when Herdr restores it. Both entries need a Kata pane on screen, such as the kata-herdr layout's Board: a Kata pane opens the new one, since Herdr gives a palette entry no way to pass the focused folder. The Pane is tern-kata's: `?` shows its keys, and [tern-kata's guides](https://github.com/Dangerboi/tern-kata/blob/main/docs/guide/README.md) cover its Pages.

**The kata-herdr layout.** Herdr's main layout with a column on the right: the Board for the focused terminal's Project, over a one-line Worker block. Focus a terminal in another repo and the Board shows that repo's Project. See [The layout](docs/guide/layout.md).

![A Kata pane in its own tab on the Board Page: the acme-shop Issues as cards in four columns: Open, In progress, Needs attention and Closed, each closed card with its close reason](docs/images/board.png)

**Kata links.** Ctrl-click (Cmd-click on macOS) a `https://kata.invalid/<project>/<id>` link in a terminal, and a Kata pane opens beside it on that Issue. Agents write these links once you give them the rule in [Kata links](docs/guide/links.md).

**Open Kata issue…** asks for an Issue (`#ab12`, `project#ab12` or a pasted link) and opens a Kata pane on it beside the focused pane.

![The Open Issue dialog over the layout, with its field, hint and the Cancel and Open buttons](docs/images/open-issue.png)

**Spaces on other machines.** A Kata pane for a space on another machine runs that machine's tern-kata, with its kata and folders, through an ssh tunnel the pane opens. See [Spaces on another machine](docs/guide/remote-spaces.md).

**Updates from Herdr.** **Update kata-herdr** in the palette installs the latest release, and Kata panes say when a new one is out. See [Updating](#updating).

## Requirements

- [Herdr](https://herdr.dev) 0.1.18 or newer.
- [kata](https://katatracker.com/) v0.25.0 or newer on the `PATH`, with its daemon, and `kata init` run in your repos. tern-kata v0.27.1 and later refuse an older daemon.
- [tern-kata](https://github.com/Dangerboi/tern-kata) v0.20.0 or newer on the `PATH`, on this computer and on every machine whose spaces you open Kata in. kata-herdr starts `tern-kata serve` itself.
- For spaces on another machine: `ssh <target>` from this computer logs in without a prompt (a key, or an agent that holds one).

## Install with an agent

In a Herdr terminal, give your coding agent this prompt:

```text
Install kata-herdr by following the "Install with an agent" section of https://raw.githubusercontent.com/Dangerboi/kata-herdr/main/README.md
```

Agents: follow these steps only when the user has asked you to install kata-herdr.

1. Check that `kata` and `tern-kata` are on `PATH`, that `kata --version` and the daemon's version (`kata daemon status`) are v0.25.0 or newer and that `tern-kata --version` is v0.20.0 or newer. If kata is missing, stop and tell the user to install it from https://katatracker.com/. If either is older, tell the user to run `kata update` and `kata daemon restart`, and go on once they have. If tern-kata is missing or older, tell the user it is needed and offer to install it with the one-liner in tern-kata's README (https://github.com/Dangerboi/tern-kata#install); go on only once it is there.
2. Run the install one-liner from [Install](#install) for this machine's OS.
3. Ask the user whether to switch to the kata-herdr layout now. If they agree, run `herdr-app do layout.switch '{"name":"kata-herdr"}'`, and tell them `herdr-app do layout.switch '{"name":"main"}'` goes back.
4. Ask the user whether to add the kata link rule from [Kata links](docs/guide/links.md#the-rule) to your global rules file, the one you load in every repo. Copy the rule block exactly, and skip it if the file already has it.

## Install

On Linux or macOS:

```sh
curl -fsSL https://raw.githubusercontent.com/Dangerboi/kata-herdr/main/install.sh | sh
```

On Windows, in PowerShell:

```powershell
irm https://raw.githubusercontent.com/Dangerboi/kata-herdr/main/install.ps1 | iex
```

The script downloads the latest release, checks its SHA-256 against the release's `checksums.txt`, and puts the mod in `mods/kata-herdr` and the kata-herdr layout in `layouts/` of your Herdr home (`~/.config/herdr-app`, `%USERPROFILE%\.config\herdr-app` on Windows, or `HERDR_APP_HOME` when set). It replaces an earlier kata-herdr whole, then loads the mod once with `herdr-app check`, and says when tern-kata is missing or older than kata-herdr needs. Herdr picks the mod up as it runs; nothing restarts. Each Herdr app has its own Herdr home, so a Windows app and a Linux app showing the same spaces each get their own install.

Then show the layout: run `herdr-app do layout.switch '{"name":"kata-herdr"}'` or press Ctrl+Shift+L until it comes up. With a terminal inside a repo focused, run **Open Kata** from the palette (Ctrl+Shift+P) for a Pane beside it.

Kata links reach kata-herdr only in a layout that names it as a link handler. The kata-herdr layout does; Herdr's own layouts, `main` among them, don't, so a Ctrl-click there opens the browser. [The layout](docs/guide/layout.md#kata-links-in-your-own-layout) shows how to add it to a copy of `main`.

To install from a clone instead, for instance to try a branch, copy `mods/kata-herdr` and `layouts/kata-herdr.json` and `.svg` into the same places; [Development](docs/guide/development.md#trying-a-change-in-herdr) has the commands.

To uninstall, delete `mods/kata-herdr` and `layouts/kata-herdr.json` and `.svg` from your Herdr home, after switching to another layout.

## Updating

Run **Update kata-herdr** from the palette. It opens a tab that compares this app's kata-herdr with the latest release and says which tern-kata this computer runs. **Update** first runs `tern-kata update`, since a kata-herdr release often needs the tern-kata released with it, then the install script for this OS; Herdr reloads the mod when the new files land, and the tab then says which version is installed. When the copy is current the button says **Reinstall**, and **Check again** looks once more. Running the install one-liner again installs kata-herdr from a terminal, without updating tern-kata.

**Update tern-kata** runs only `tern-kata update`. If `tern-kata update` fails, Update installs nothing and offers **Install kata-herdr only**. A development build of tern-kata is left alone, and so is one built with `go install` of a release (`@latest` or a tag) from tern-kata 0.24 on: the tab names the `go install` command that updates it, and Update installs only kata-herdr. From tern-kata 0.24, serve stops by itself once its binary is replaced; an older serve left running from the old version is stopped, and Kata panes reconnect to the new one; on this computer that also happens within a minute after `tern-kata update` from a terminal, and on any machine when a pane connects. Machines with remote spaces need `tern-kata update` run there.

![The Update kata-herdr tab in the demo: "kata-herdr v0.3.0 is out; this app runs v0.2.0.", the tern-kata line, and the Update, Check again, Update tern-kata and Turn update checks off buttons](docs/images/update.png)

Kata panes look for a new release once an hour, one look for the whole app, and post a notification once per new release; clicking it opens the Update kata-herdr tab. The look reads only the release's `version.txt` from GitHub; a failed one is retried an hour later. **Turn update checks off** in the tab stops the looks and the notifications, and **Turn update checks on** starts them again.

Only a kata-herdr the install script put in place is checked, since the script records which release it installed in `mods/kata-herdr/.installed`. A copy made by hand, from Herdr's gallery or from a clone has no such record, unless it kept an earlier install's: the tab calls its button **Install**, and that install, or the one-liner, makes it a checked copy.

tern-kata updates on its own, with `tern-kata update` on each machine that runs it. When a kata-herdr release needs a newer tern-kata, its changelog says so, and the install script and the Update tab warn; Kata panes restart a serve from an older tern-kata release by themselves, and from tern-kata 0.24 serve stops by itself once its binary is replaced. A tern-kata built with `go install` is updated with `go install`; from tern-kata 0.24 the Update tab leaves it alone.

## Guides

The [guide index](docs/guide/README.md) lists every page:

- [The layout](docs/guide/layout.md): the Board and Worker blocks, the layout's keys, and kata links in a layout of your own
- [Kata links](docs/guide/links.md): the rule that makes agents write them, and what a click opens
- [Spaces on another machine](docs/guide/remote-spaces.md): serve on the space's machine and the ssh tunnel to it
- [How it runs](docs/guide/how-it-runs.md): the shared `tern-kata serve`, reconnects, versions, and upgrading from kata-herdr's own view
- [Troubleshooting](docs/guide/troubleshooting.md) and [Development](docs/guide/development.md)

## Credits

- [salmonumbrella](https://github.com/salmonumbrella) started kata-herdr, with its own list, Board and detail drawn from the kata CLI; v0.1.0 replaced them with tern-kata's Pane.
- [kata](https://github.com/kenn-io/kata) is the issue tracker, [tern-kata](https://github.com/Dangerboi/tern-kata) draws the Pane, [Herdr](https://herdr.dev) hosts it, and the icons are [Lucide](https://lucide.dev) (ISC).

## License

MIT. See [LICENSE](LICENSE).
