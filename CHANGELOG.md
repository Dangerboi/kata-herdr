# Changelog

All notable changes to kata-herdr are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [semantic versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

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

[Unreleased]: https://github.com/Dangerboi/kata-herdr/compare/v0.1.1...HEAD
[0.1.1]: https://github.com/Dangerboi/kata-herdr/releases/tag/v0.1.1
[0.1.0]: https://github.com/Dangerboi/kata-herdr/releases/tag/v0.1.0
