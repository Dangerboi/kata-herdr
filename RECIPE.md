# kata-herdr

Herdr's main window with a kata column on the right: tern-kata's Board for the repo of the focused terminal, and under it a one-row line saying what the kata worker is doing. Palette entries and kata links open the same Pane in a split beside a terminal, on a folder, the Inbox or one Issue.

![kata-herdr](preview.png)

## What you see

- **Left to right**: Herdr's sidebar (268px: brand, Spaces, Agents, footer), the work column (tabs bar 42px, the terminals, a 28px status bar), the hidden Files/Changes panel, and the kata column (520px wide, 280 to 1400px, not resizable, 8px gap).
- **The kata column**, top to bottom:
  - **Board** (2 weight, at least 160px, 10px radius, 1px `border`, `background`): tern-kata's Pane on its Board page for the focused terminal's Project. At this width the Pane shows the Lane view: chips for the Lanes (No lane, Needs triage, Needs info, Ready for agent, Ready for human, Waiting, Done, each with its count) over a list of the chosen Lane's Issues (ID, Priority, Title, Updated), its top bar (Project name, page icons, Menu) above and its key footer below.
  - **Worker block** (40px, 10px radius, 1px `border`): `●`/`○`/`?` and one line: `worker terminal live · 2 running in project`, `no worker terminal · 0 running in project` or `unknown`.
- **A Kata pane** in a tab (Open Kata, Open Kata Inbox, a link): the same Pane at full size, with the Issues list beside the Issue detail.
- **Open Kata issue…**: a 460×170 dialog titled Open Issue with one field, a hint line, Cancel and Open.

## How it behaves

- The Pane is tern-kata's: every key, click, double-click, right-click menu, drag of a card between Lanes, card and Page works as in Tern. Its top bar's Menu and Esc open the Menu; ? shows the keys.
- **The Board follows the focused terminal**: focusing a terminal in another folder closes the Pane and opens one for that folder; focusing a mod or nothing keeps it.
- **Kata links**: Cmd-clicking `https://kata.invalid/<project>/<id>` in a terminal splits a new Kata pane to the right of that terminal, on the Issue; panes already open stay as they are.
- **Open Kata issue…**: Enter or Open looks the text up with `kata show` in the focused terminal's folder (`#ab12`, `project#ab12`, a ULID or a pasted link), splits a pane beside that terminal on the Issue and closes; kata's refusal shows under the field, which keeps the text. Esc or Cancel closes it.
- **Worker block**: refreshes every 15 s and on focus moves; a click opens a 380×300 popup listing the live labeled terminals and the running runs, with a Close button.
- **Connection**: the first pane starts `tern-kata serve` as an `hc` terminal named `tern-kata-serve`; every pane shares it. A stopped serve is started again and the pane reconnects by itself. Q in the Pane quits it and the pane says "tern-kata quit. Press a key or click to open it again." A Pane that fails shows serve's reason and waits.

## Built from

- **Layout** `layouts/kata-herdr.json`: Herdr's `main` (0.1.18) with a `kata` column (`type: column`, `px: 520`, `gap: 8`) after `panel` in `work-body`, holding two blocks: `kata-board` (`mod: kata-herdr`, `props: {view: "board"}`) and `kata-worker` (`mod: kata-herdr`, `props: {view: "worker"}`). Shipped mods: `workspace-chrome`, `spaces`, `agents`, `tabs`, `pane`, `files`, `changes`, `workspace-status`.
- **Mod** `mods/kata-herdr/`, one `View` with three parts chosen by props: `view: "worker"` (Worker block and, with `detail: true`, its popup), an overlay with no `view` (the Open Kata issue… dialog, from `mod.open`), else a Pane.
  - `main.js`: the Pane. Reads `~/.cache/tern-kata/serve.json` (`{url, token, pid, protocol, version}`), starts serve with `exec("hc", ["run", "--name", "tern-kata-serve", "--bg", "--rm", "--no-parent", "--", "tern-kata", "serve", "--endpoint-file", …])`, and opens `WebSocket.connect(url?token&protocol=3&cwd&issue&page)`. Binary messages are pty output; a text message is a failure reason. It sends `i`+pty input, `r`+rows and a `p` heartbeat every 15 s.
  - `tsp.js`: the Tern Surface Protocol host (hello reply, surfaces, frames of `add`/`del`/`move`/`set`/`text`/`splice`, acks, key encoding).
  - `render.js`: draws each TSP node kind with GPUI (`div`, `h_flex`, `v_flex`, `Input`, `Textarea`, lists, tables, overlays, select, switch, tabs, toast, progress, calendar) and the Lucide icons in `icons/` (ISC).
  - `logic.js`, `lib/serve.js`, `lib/open-ref.js`, `lib/folder.js`, `lib/kata.js`, `lib/link-routing.js`, `view/worker.js`, `view/worker-block.js`, `open-issue.js`, `link.js` (`handleLink`).
  - `mod.json`: `place: none`, `focusable`, `overlay` 460×170, a URL link handler for `^(kata://|https://kata\.invalid/)`, palette entries Open Kata and Open Kata Inbox (`pane.split` right, `props.view`) and Open Kata issue… (`mod.open`).
- **herdr functions**: `exec`, `focused`, `panes`, `spaces`, `terminals`, `props`, `readTextFile`, `home`, `settings`, `theme`, `checking`, `nextCommand`, `openOverlay`, `closeOverlay`, `notify`, `run("pane.split")`; `websocket`'s `WebSocket`.
- **Programs**: `tern-kata serve` (through `hc run`), `kata cron run list --json` and `kata show --json` (Worker block, dialog), `kill -0` (is a recorded serve alive).

## Watch out

- It needs tern-kata v0.20.0 or newer on the `PATH`, and kata with its daemon. With an older tern-kata the pane names the serve's protocol and how to stop it.
- `child()` takes strings only, `ScrollHandle.new()` can't run inside render, there is no `TextEncoder`, and `toLocaleString` ignores its options: the mod brings its own UTF-8 and month names.
- GPUI hands a press to every element under the pointer, so regions under a modal overlay, and overlays under the top one, are drawn without handlers.
- A scroll area that sizes to its content lays out at zero height: capped lists get an explicit height.
- IME composition doesn't reach the Pane's typed-in fields (search, filter): mod elements get no composition events.
- A space on another machine isn't supported: serve runs on this machine.

## Done when

- `scripts/check.sh` passes: the node tests, the layout JSON, and `herdr-app check` of the mod as a Pane, the Board block, a link's Pane, the Worker block and popup, and the dialog.
- `layout.switch {"name":"kata-herdr"}` shows the Board for the focused terminal's Project and the Worker line; focusing a terminal in another repo switches the Board.
- Open Kata opens a Pane on the folder's Project; Open Kata Inbox on the Inbox; a kata link and Open Kata issue… on the Issue.
- `hc kill tern-kata-serve` with a pane open: serve starts again and the pane comes back without a key.
- Q then Y in a pane: it says tern-kata quit and a key opens it again.
