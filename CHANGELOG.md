# Changelog

All notable changes to kata-herdr are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [semantic versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.6.0] - 2026-12-28

### Added

#### Panes

- A click on the pull request in an Issue's detail opens it in the browser. Needs tern-kata 0.27.1 or newer, which shows it.
- Table cells show their tooltips, such as the one on the arrow that shows or hides an Issue's closed children.

### Fixed

#### Panes

- `↑`, `↓`, `PgUp` and `PgDn` scroll an Issue's, a job's and a run's detail, and `PgUp` and `PgDn` the list of views; before, they did nothing.
- On the Board and the pages that list cards, such as Jobs, Runs and Attention, the list follows the selected card when the keys move it out of view.
- An Issue, a job and a run open at the top of their detail, not where the last one was scrolled to.

### Documentation

- The README and the guides ask for kata v0.25.0 or newer, which tern-kata 0.27.1 and later need, and Troubleshooting says what to do with an older one.

## [0.5.0] - 2026-12-12

### Changed

#### Panes

- On a narrow pane, a flagged row on the Issues list shortens its title with `…` so its Date badge, Agent badge and attention word stay in view. When even the title's minimum width leaves no room, the Agent badge gives way; the attention word never shrinks. Needs tern-kata 0.24 or newer, which stopped shortening the title itself.
- The Issues list draws the Owner cell and a Date badge without a colour of its own in the normal text colour, as Tern does.

#### Update

- The Update kata-herdr tab leaves a tern-kata built with `go install` alone: Update installs only kata-herdr, there is no **Update tern-kata** button, and the tab names the `go install` command to run. Before, Update failed on `tern-kata update` first. Needs tern-kata 0.24 or newer to tell such a build apart.

### Fixed

#### Panes

- A pane opened with **Open Kata** or **Open Kata Inbox** keeps its folder after a Herdr restart, a mod reload or in another Herdr client, instead of taking whatever has the focus then. Both entries now need a Kata pane on screen, such as the kata-herdr layout's Board; elsewhere they do nothing.

### Documentation

- How it runs, Development and the README say that a serve from tern-kata 0.24 or later stops by itself once its binary is replaced.

## [0.4.0] - 2026-12-11

### Added

#### Update

- **Update** in the Update kata-herdr tab now runs `tern-kata update` first, since a kata-herdr release often needs the tern-kata released with it. A development build of tern-kata is left alone.
- When `tern-kata update` fails (as it does for a `go install` build), Update installs nothing and offers **Install kata-herdr only**.
- **Update tern-kata** in the same tab updates only tern-kata.

### Changed

#### Panes

- After a tern-kata update, Kata panes stop the old `tern-kata serve` and reconnect to a new one: on this computer within a minute, and on any machine when a pane connects. Before, it ran until stopped by hand or a restart. Development builds are left alone.
- A pane that meets a serve from an older tern-kata release on another protocol restarts it instead of naming the `hc kill` command to run.

#### Layout

- The docs and pictures show tern-kata 0.23's Board, whose last column is Closed (it was Done), with each closed card's close reason. Needs tern-kata 0.23 or newer to match.

## [0.3.0] - 2026-12-08

### Added

#### Worker block

- The block says `cron paused` when the Project's cron is paused in kata, and its popup shows who paused it, when and why. Needs kata 0.25 or newer.

### Changed

#### Layout

- The docs and pictures show tern-kata's Board with kata's four columns (Open, In progress, Needs attention, Done) instead of Lanes. Needs tern-kata 0.22 or newer to match.

### Fixed

#### Worker block

- The running count no longer misses running runs that are older than the newest 100 recorded runs, and reads `100+` (at least 100) when kata has a full page of them. Needs kata 0.25 or newer.
- Runs kata marks stale show as `(N stale)` in the block and `stale since …` in the popup instead of counting as healthy. Needs kata 0.25 or newer.

## [0.2.0] - 2026-12-02

### Added

#### Install

- Install with one line: `curl -fsSL https://raw.githubusercontent.com/Dangerboi/kata-herdr/main/install.sh | sh` on Linux and macOS, `irm https://raw.githubusercontent.com/Dangerboi/kata-herdr/main/install.ps1 | iex` on Windows. The script downloads the latest release, checks its SHA-256, puts the mod and the kata-herdr layout in your Herdr home, and says when tern-kata is missing or too old. Running it again updates kata-herdr.
- Releases carry `kata-herdr.tar.gz`, `kata-herdr.zip`, `checksums.txt` and `version.txt`.
- A kata-herdr copied by hand or from Herdr's gallery, as every earlier version was, isn't checked for updates: run the one-liner once, or **Install** in the Update kata-herdr tab.

#### Updates

- **Update kata-herdr** in the palette opens a tab that says which kata-herdr and tern-kata this computer runs and whether a newer release is out; its **Update** button installs it.
- Kata panes look for a new release once an hour and post a notification once per release; clicking it opens the Update kata-herdr tab. The tab turns the checks off and on. Only a kata-herdr installed by the install script is checked.

#### Docs

- A guide in `docs/guide`: the layout, kata links (moved from `LINKS.md`), spaces on another machine, how it runs, troubleshooting and development. The README and the gallery picture show an example Project.

## [0.1.1] - 2026-12-02

### Fixed

#### Panes

- Kata links: the kata-herdr layout names kata-herdr as its link handler, and the README says how to add it to another layout. A layout without it, such as `main`, leaves a Ctrl-click on a kata link to the browser.
- The Menu button stays on the top bar of a Kata pane or Board block too narrow for all the facts beside it (the Daemon and the versions): they shorten to make room, where they pushed it out of sight before.

## [0.1.0] - 2026-12-02

### Changed

#### Requirements

- **Breaking:** kata-herdr needs tern-kata v0.20.0 or newer on the `PATH`: it draws tern-kata's Pane, which `tern-kata serve` runs, in place of its own view. Install tern-kata before you update the mod.

#### Panes

- A Kata pane is tern-kata's Pane: its Issues list and detail, Board, Jobs, Runs, Workflows, Attention, Menu, Views, Pages, cards and keys.
  - Views saved in kata-herdr aren't read; make them again from the Pane's Menu.
  - Open Kata Inbox opens the Pane on the Inbox, and a kata link or Open Kata issue… opens it on the Issue.
- The layout's Board block follows the focused terminal: a terminal in another repo shows that repo's Project.
- Open Kata issue… works with no Kata pane open and opens the Issue beside the focused pane; a bare `#ab12` needs a terminal focused, for its Project.
- A kata link, or Open Kata issue…, for a Project whose name holds `/`, `?`, `%` or `\` says tern-kata can't open it, instead of opening a Pane that fails.
- A Kata pane for a space on another machine runs that machine's tern-kata, reached through an ssh port forward the pane opens; `ssh <target>` must log in without a prompt.

### Removed

#### Panes

- **Breaking:** the Kata: refresh and Kata: start agent on selected Issue palette entries. The Pane follows kata's changes itself, and W in the Pane starts an agent.

[Unreleased]: https://github.com/Dangerboi/kata-herdr/compare/v0.6.0...HEAD
[0.6.0]: https://github.com/Dangerboi/kata-herdr/releases/tag/v0.6.0
[0.5.0]: https://github.com/Dangerboi/kata-herdr/releases/tag/v0.5.0
[0.4.0]: https://github.com/Dangerboi/kata-herdr/releases/tag/v0.4.0
[0.3.0]: https://github.com/Dangerboi/kata-herdr/releases/tag/v0.3.0
[0.2.0]: https://github.com/Dangerboi/kata-herdr/releases/tag/v0.2.0
[0.1.1]: https://github.com/Dangerboi/kata-herdr/releases/tag/v0.1.1
[0.1.0]: https://github.com/Dangerboi/kata-herdr/releases/tag/v0.1.0
