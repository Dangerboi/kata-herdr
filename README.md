# kata-herdr

[tern-kata](https://github.com/Dangerboi/tern-kata)'s Pane for [Herdr](https://herdr.dev): browse and edit [kata](https://github.com/kenn-io/kata) Issues in a Herdr pane, drawn natively.

![kata-herdr](preview.png)

The Pane is tern-kata's own: the Issues list and detail, the Board, Jobs, Runs, Workflows, Attention, the Menu with its Collections, Views and Pages, and every card, key and context menu. tern-kata runs it in `tern-kata serve`, and this mod draws what it sends with Herdr's native elements and sends back your keys, clicks, drags and typing. tern-kata's own docs cover what the Pane does; this README covers what kata-herdr adds around it.

## What you get

- **Open Kata** in the command palette opens a Pane beside the focused terminal, for that terminal's folder and its kata Project.
- **Open Kata Inbox** opens one on the Inbox.
- **Open Kata issue…** asks for an Issue (`#ab12`, `project#ab12`, or a pasted link) and opens a Pane on it beside the focused pane. A bare `#ab12` is looked up in the focused terminal's Project, so it needs a terminal focused.
- **Kata links**: Ctrl-clicking (Cmd-clicking on macOS) a `https://kata.invalid/<project>/<id>` link in a terminal opens a Pane on that Issue. [LINKS.md](LINKS.md) has the rule that makes agents write them.
- **The kata-herdr layout**: Herdr's main layout with a column on the right, a Board over a one-row Worker block. The Board follows the focused terminal: focus a terminal in another repo and it shows that repo's Project.

The Worker block reads what herdr-kata's worker is doing: whether `hc` reports a live terminal labeled `kata.worker=herdr-kata-…` on that machine, and how many of the Project's newest 100 cron runs are running. Click it for the terminals and runs. It states what `hc` and `kata cron run list` report, not proof of the worker's lock.

## Requirements

- Herdr 0.1.18 or newer.
- [kata](https://github.com/kenn-io/kata) on the `PATH`, with its daemon, and `kata init` run in your repos.
- [tern-kata](https://github.com/Dangerboi/tern-kata) v0.20.0 or newer on the `PATH` (its install script puts it there), on every machine whose spaces you open Kata in. kata-herdr starts `tern-kata serve` itself.
- For spaces on another machine: `ssh <target>` from this computer logs in to it without a prompt (a key, or an agent that holds one), with `<target>` what `hc machine ls` shows for it.

## Install

Copy the mod and the layout into your Herdr home (`~/.config/herdr-app`, or `HERDR_APP_HOME` if you set it):

```sh
HERDR_HOME="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
mkdir -p "$HERDR_HOME/mods" "$HERDR_HOME/layouts"
cp -R mods/kata-herdr "$HERDR_HOME/mods/"
cp layouts/kata-herdr.json layouts/kata-herdr.svg "$HERDR_HOME/layouts/"
herdr-app check "$HERDR_HOME/mods/kata-herdr"
```

Run **Open Kata** from the palette in a terminal inside a repo. For the layout, run `herdr-app do layout.switch '{"name":"kata-herdr"}'` or press Ctrl+Shift+L until it comes up; `'{"name":"main"}'` switches back.

Kata links reach the mod only in a layout whose root lists it in `link_handlers`. Herdr's shipped layouts, `main` among them, don't, and a Ctrl-click on a kata link there opens the browser. The kata-herdr layout lists it. To keep a layout of your own, clone the shipped one and add kata-herdr to the clone: Herdr replaces its shipped layouts on every start, so an edit to `main.json` itself is moved aside. The clone becomes the shown layout:

```sh
herdr-app do layout.clone '{"name":"main","as":"my-main"}'
L="$HERDR_HOME/layouts/my-main.json"
jq '.link_handlers = (.link_handlers // [] | if index("kata-herdr") then . else . + ["kata-herdr"] end)' "$L" > "$L.new" && mv "$L.new" "$L"
```

A layout you made yourself gets kata-herdr from Herdr the first time it sees the mod's link rules; the same `jq` line adds it otherwise.

## How it runs

The first Kata pane starts `tern-kata serve` as an `hc` terminal named `tern-kata-serve`. Every Kata pane on the machine shares that one serve, each with its own Pane for its own folder. serve writes where it listens to `~/.cache/tern-kata/serve.json`; the mod reads it to connect.

- **serve stops** (`hc kill tern-kata-serve`, a reboot, a crash): each pane starts it again and reconnects on its own. A pane that loses its connection three times in a row within ten seconds of opening stops and waits for a key or a click, with the reason. A pane whose machine doesn't answer (it is off or offline) says so and tries again every 30 seconds.
- **You quit the Pane** (Q): the pane says so and waits for a key or a click to open it again.
- **The Pane fails** (a folder that isn't absolute, an Issue reference tern-kata can't open): the pane shows serve's reason and waits.
- **Versions**: the mod and serve check each other's protocol. A serve from an older tern-kata is named with the command that stops it; install the tern-kata release the mod asks for.
- A Herdr reload of the mod leaves the old copy's connection behind; serve ends it within a minute, once the old copy's heartbeat stops.

### Spaces on another machine

A Kata pane for a space on a machine from `hc machine ls` runs its Pane in that machine's serve, with that machine's kata and folders:

- The pane starts serve there (`hc run --on <machine>`) if it isn't running and reads its endpoint file there.
- serve listens on that machine's 127.0.0.1 only, so the pane opens an ssh port forward to it: an `hc` terminal on this computer named `tern-kata-tun-…` running `ssh -N -L 127.0.0.1:<port>:127.0.0.1:<serve's port> <target>`. Every pane for that machine shares it. When serve restarts on another port, the next pane opens a new tunnel and stops the old ones. A tunnel that ends as it starts (its local port is taken) is tried again on another port.
- If the tunnel doesn't open, the pane names the `ssh` command to check. A machine added with `--via`, or one that dials in to this computer's core and isn't in its `hc machine ls`, has no ssh target here: the pane says so.
- A pane belongs to its space: opened by one Herdr app and shown in another app on the same core (a Windows app with spaces on a Linux machine, and an app on that Linux machine), it runs on the space's machine in both.
- Another machine is taken to run Linux or macOS. A space on a Windows machine reached from another computer isn't supported.

## Upgrading from kata-herdr's own view

Before this release kata-herdr drew its own list, Board, cards and Pages from the kata CLI. That code is gone, and tern-kata's Pane takes its place:

- Views saved in kata-herdr (Herdr's shared `kata-herdr.views`) aren't read. Make them again in the Pane: Menu → Views → New view.
- **Kata: refresh** is gone: the Pane follows kata's changes as they happen. **Kata: start agent on selected Issue** is gone: press W in the Pane.
- Keys are tern-kata's: press ? in the Pane for the ones on screen.

## Limits

- **Remote Windows machines**: see Spaces on another machine. Herdr on Windows itself works: serve runs there as on Linux.
- **Input methods**: IME composition doesn't reach the Pane's own typed-in fields (search, filter, the Menu's filter): Herdr gives mod elements no composition events. Native text fields (comments, descriptions) are fine.
- Herdr has no way to send a key to a mod's own overlay from the command line, and no pointer injection on Wayland, so the mod's key and click paths are checked by hand.

## Development

`scripts/check.sh` runs the node tests (`npm test`), checks the layout's JSON, and loads the mod with `herdr-app check` as each of its parts: a Pane, the Board block, a link's Pane, the Worker block and its popup, and the Open Kata issue… dialog. It reads no kata data and starts no serve. Hosted CI runs the node tests.

To try a tern-kata build, give a pane the `bin` prop: `herdr-app do tab.new '{"mod":"kata-herdr","props":{"folder":"/path/to/repo","bin":"/path/to/tern-kata"}}'`. A serve already running keeps serving; stop it with `hc kill tern-kata-serve` first.

`herdr-app do kata-herdr.key-<name>` types a key into every shown Kata pane (`key-ctrl+d`), and `kata-herdr.click-<text>` clicks the button whose text starts with `<text>`, for driving a Pane without a keyboard.
