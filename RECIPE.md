# kata-herdr

Herdr's main window with a kata column on the right: tern-kata's Board for the repo of the focused terminal, and under it a one-row line saying what the kata worker is doing. Palette entries and kata links open the same Pane in a split beside a terminal, on a folder, the Inbox or one Issue.

![kata-herdr](preview.png)

## What you see

- **Left to right**: Herdr's sidebar (268px: brand, Spaces, Agents, footer), the work column (tabs bar 42px, the terminals, a 28px status bar), the hidden Files/Changes panel, and the kata column (520px wide, 280 to 1400px through `layout.resize`, 8px gap).
- **The kata column**, top to bottom:
  - **Board** (2 weight, at least 160px, 10px radius, 1px `border`, `background`): tern-kata's Pane on its Board page for the focused terminal's Project. At this width the Pane shows the Column view: chips for kata's four columns (Open, In progress, Needs attention, Closed, each with its count) over a list of the chosen column's Issues (ID, Priority, Title, Updated), its top bar (Project name, page icons, Menu) above and its key footer below.
  - **Worker block** (40px, 10px radius, 1px `border`): `●`/`○`/`?` and one line: `worker terminal live · 2 running in project`, `no worker terminal · 0 running in project` or `unknown`. A worker terminal is a live `hc` terminal whose `kata.worker` label starts with `herdr-kata-` (herdr-kata's worker).
- **A Kata pane** split beside the focused pane (Open Kata, Open Kata Inbox, a link, Open Kata issue…): the same Pane at full size, with the Issues list beside the Issue detail.
- **Open Kata issue…**: a 460×170 dialog titled Open Issue with one field, a hint line, Cancel and Open.
- **Update kata-herdr**: a tab titled Update kata-herdr: a summary line (this app's version against the latest release), a tern-kata line, the buttons, a hint line, and the install script's output when it ran.

## How it behaves

- The Pane is tern-kata's: every key, click, double-click, right-click menu, drag of a card between columns, card and Page works as in Tern. Its top bar's Menu and Esc open the Menu; ? shows the keys.
- **The Board follows the focused terminal**: focusing a terminal in another folder closes the Pane and opens one for that folder; focusing a mod or nothing keeps it.
- **Kata links**: Ctrl-clicking (Cmd-clicking on macOS) `https://kata.invalid/<project>/<id>` in a terminal splits a new Kata pane to the right of that terminal, on the Issue; panes already open stay as they are. A Project name with `/ ? % \` gets a notice instead.
- **Open Kata issue…**: Enter or Open looks the text up with `kata show` in the focused pane's folder (`#ab12`, `project#ab12`, a ULID or a pasted link), splits a pane beside the focused pane (a terminal's, one in a layout terminal block's tab, or a mod pane such as a Kata pane) on the Issue and closes. With a mod pane focused a bare id is refused, since it has no terminal's Project; that and kata's own refusals show under the field, which keeps the text. Esc or Cancel closes it, also during the lookup.
- **Worker block**: refreshes every 15 s and on focus moves to a terminal (a focused mod keeps its folder, as the Board does); its mark is `●` in the theme's `working`, `○` in `dim` or `?` in `unknown`. A click opens a 380×300 popup listing the live labeled terminals and the running runs, with a Close button.
- **Connection**: the first pane starts `tern-kata serve` as an `hc` terminal named `tern-kata-serve`; every pane shares it. A stopped serve is started again and the pane reconnects by itself. Q in the Pane quits it and the pane says "tern-kata quit. Press a key or click to open it again." A Pane that fails shows serve's reason and waits.
- **A space on another machine**: the pane starts serve there and reaches it through an ssh port forward that runs here as an `hc` terminal named `tern-kata-tun-<hash of the machine, 6 hex>-<serve port>-<local port>`, shared by every pane for that machine. A machine that doesn't answer: the pane says so and tries again every 30 s.
- **Update kata-herdr** (palette): a tab saying which kata-herdr this app runs, the latest release and this computer's tern-kata. Opening it only looks: the tab can come back by itself after a restart or a reload. Buttons: Update (primary when a newer release is out; Install for a copy no installer put there; Reinstall when up to date) runs the install script, and Herdr reloads the mod as the files land; Check again; Turn update checks off/on, shown only for an installer's copy. One install runs at a time per app (`installing` in shared state). Kata panes look for a release once an hour, one look per app (the time in shared state), and post one notification per new release, none with checks off; the notification opens this tab.

## Built from

- **Layout** `layouts/kata-herdr.json`: Herdr's `main` (0.1.18) with a `kata` column (`type: column`, `px: 520`, `gap: 8`) after `panel` in `work-body`, holding two blocks: `kata-board` (`mod: kata-herdr`, `props: {view: "board"}`) and `kata-worker` (`mod: kata-herdr`, `props: {view: "worker"}`), and the root's `"link_handlers": ["kata-herdr"]` (a shipped layout such as `main` has none, so a Ctrl-click on a kata link there opens the browser). Shipped mods: `workspace-chrome`, `spaces`, `agents`, `tabs`, `pane`, `files`, `changes`, `workspace-status`.
- **Mod** `mods/kata-herdr/`, one `View` with four parts chosen by props: `view: "worker"` (Worker block and, with `detail: true`, its popup), `view: "update"` (the Update kata-herdr tab), an overlay with no `view` (the Open Kata issue… dialog, from `mod.open`), else a Pane.
  - `main.js`: the Pane. Reads `~/.cache/tern-kata/serve.json` (`{url, token, pid, protocol, version}`) with `readTextFile(path, {on})` on the space's machine, starts serve with `exec("hc", ["run", ("--on", machine,) "--name", "tern-kata-serve", "--bg", "--rm", "--no-parent", "--", "tern-kata", "serve", "--endpoint-file", …])`, and opens `WebSocket.connect(url?token&protocol=3&cwd&issue&page)`. Binary messages are pty output; a text message is a failure reason. It sends text messages: `i`+pty input, `r`+rows and a `p` heartbeat every 15 s.
  - `lib/remote.js`: the tunnel's hc name `tern-kata-tun-<6 hex of the machine>-<serve port>-<local port>` (32 characters at most), the local port (20000 to 59999, an FNV-1a hash of machine, serve port and attempt), `ssh -N -o ExitOnForwardFailure=yes -o BatchMode=yes -o ServerAliveInterval=15 -L 127.0.0.1:<local>:127.0.0.1:<serve> <target>` with the target from `hc machine ls --json`, the machine's tunnels from `hc ls --json`, and the process check (`kill -0` here, `tasklist` on Windows, `ps -o comm=` on another machine).
  - `tsp.js`: the Tern Surface Protocol host (hello reply, surfaces, frames of `add`/`del`/`move`/`set`/`text`/`splice`, acks, key encoding).
  - `render.js`: draws each TSP node kind with GPUI (`div`, `h_flex`, `v_flex`, `Input`, `Textarea`, lists, tables, overlays, select, switch, tabs, toast, progress, calendar) and the Lucide icons in `icons/` (ISC).
  - `restart.js`: stops a serve an update left behind. When `serve.json`'s `version` and `tern-kata --version` (the `bin` prop's build, on serve's machine) are both releases and differ, and the recorded pid is alive, it runs `hc kill tern-kata-serve` (`hc kill <machine>/tern-kata-serve` on another machine); shared key `kata-herdr.serve-stopped` (`{[machine or ""]: pid}`) makes one pane stop each serve, and a pane that stopped one takes its endpoint as gone until the new serve writes its own. A Pane checks as it connects, every Kata pane checks this computer's serve once a minute, and the Update tab checks when it looks and after **Update tern-kata** (`tern-kata update`, 10 minute timeout).
  - `logic.js`, `lib/serve.js`, `lib/open-ref.js`, `lib/folder.js`, `lib/kata.js`, `lib/link-routing.js`, `view/worker.js`, `view/worker-block.js`, `open-issue.js`, `link.js` (`handleLink`).
  - `update.js` and `lib/release.js`: the Update tab and the hourly release check. The installed version is the install script's marker, `mods/kata-herdr/.installed` (`{version, installed}`; hidden, so writing it reloads nothing); the latest is `curl -fsSL https://github.com/Dangerboi/kata-herdr/releases/latest/download/version.txt`; shared key `kata-herdr.release` holds `{checked, latest, notified, off, installing}`. The tab runs `sh -c 'set -e; f=$(mktemp); …; curl -fsSL -o "$f" …/install.sh; HERDR_APP_HOME=… sh "$f"'` (downloaded first: `curl | sh` exits 0 when curl fails), or on Windows `powershell -NoProfile -ExecutionPolicy Bypass -Command "$env:HERDR_APP_HOME = '…'; irm …/install.ps1 | iex"`, with `exec` (10 minute timeout). `TERN_KATA_MIN` there is the tern-kata the mod needs.
  - `mod.json`: `place: none`, `focusable`, `overlay` 460×170, a URL link handler for `^(kata://|https://kata\.invalid/)`, palette entries Open Kata and Open Kata Inbox (`pane.split` right, `props.view`), Open Kata issue… (`mod.open`) and Update kata-herdr (`tab.new` with `props: {view: "update"}`).
- **herdr functions**: `exec`, `hc`, `focused`, `panes`, `spaces`, `machines`, `terminals`, `props`, `readTextFile`, `home`, `appHome`, `window().platform`, `settings`, `theme`, `checking`, `nextCommand`, `openOverlay`, `closeOverlay`, `notify`, `shared`, `setShared`, `run("pane.split")`; `websocket`'s `WebSocket`.
- **Programs**: `tern-kata serve` (through `hc run`), `ssh` (the tunnel), `printenv HOME` (another machine's home), `kata cron run list --json`, `kata show --json` and `kata projects show --json` (Worker block, dialog), `kill -0`, `tasklist` or `ps` (is a recorded serve alive), `curl`, `tern-kata --version`, `tern-kata update`, and `sh` or `powershell` running the install script (Update tab).
- **Install scripts** `install.sh` and `install.ps1`: download `kata-herdr.tar.gz` or `.zip` and `checksums.txt` from the latest release, check the SHA-256, put the mod together as `<home>/.kata-herdr.new` with its `.installed` marker, rename it over `mods/kata-herdr`, copy the layout, run `herdr-app check`, and warn when tern-kata is older than `TERN_KATA_MIN`. `scripts/release.sh` builds the assets and the release workflow publishes them on a `v*` tag.

## Watch out

- It needs tern-kata v0.20.0 or newer on the `PATH`, and kata with its daemon. With an older tern-kata the pane names the serve's protocol and how to stop it.
- `child()` takes strings only, `ScrollHandle.new()` can't run inside render, there is no `TextEncoder`, and `toLocaleString` ignores its options: the mod brings its own UTF-8 and month names.
- GPUI hands a press to every element under the pointer, so regions under a modal overlay, and overlays under the top one, are drawn without handlers.
- A scroll area that sizes to its content lays out at zero height: capped lists get an explicit height.
- IME composition doesn't reach the Pane's typed-in fields (search, filter): mod elements get no composition events.
- Herdr 0.1.18 on Windows sends a `Uint8Array` as an empty binary message: send strings.
- Props keep the names of the client that opened the pane: a space id `ubuntu-coder/sp1` there is `sp1` on ubuntu-coder itself. Find the pane's space by the id after the prefix and take its machine as this client names it; with no space, a machine `machines()` doesn't list is this computer.
- A connection opened while the Board's focus moved belongs to the old folder: compare the location the connect started with when it opens.
- The tunnel needs `ssh <target>` to log in from the app's session without a prompt (`-o BatchMode=yes`). A `--via` machine, or one that dials in, has no target.

## Done when

- `scripts/check.sh` passes: the node tests (the install script included), the layout JSON, and `herdr-app check` of the mod as a Pane, the Board block, a link's Pane, the Worker block and popup, the dialog and the Update tab.
- `layout.switch {"name":"kata-herdr"}` shows the Board for the focused terminal's Project and the Worker line; focusing a terminal in another repo switches the Board.
- Open Kata opens a Pane on the folder's Project; Open Kata Inbox on the Inbox; a kata link and Open Kata issue… on the Issue.
- `hc kill tern-kata-serve` with a pane open: serve starts again and the pane comes back without a key.
- Q then Y in a pane: it says tern-kata quit and a key opens it again.
- With `.installed` saying an older version than the latest release, the Update kata-herdr tab offers Update; a click installs the release, the mod reloads, and the tab says the new version is installed.
