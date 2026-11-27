# kata-herdr
tern-kata for Herdr: browse and edit kata issues as a Herdr mod

## What it does

"Open Kata" in the Herdr command palette opens a pane beside the focused
terminal. The pane shows that folder's kata Project as a nested list (id,
priority, title, children, owner, age). Next to it, or in place of it when the
pane is narrow, is the selected Issue: its facts, Markdown body, children, and
Comments and Links tabs.

While the pane is open it reads kata again so changes made anywhere show up
there. A folder or a single Project is read every 5 seconds. Inbox, Today,
Upcoming, Deadlines, All Open and Logbook read every open or closed Issue across
Projects, so they are read every 30 seconds instead, and a change elsewhere can
take that long to appear. Ctrl+R reads at once. A saved view refreshes at the
rate of its Base.

The Menu (Esc, or ☰ in the top bar) switches between this folder, the fixed
Collections above, any Project, and saved views. A saved view is a name, a Base
(one of those Collections or a Project) and the filters and search. Views are
kept under `kata-herdr.views` in Herdr's shared state, which every Kata pane
reads when it draws. A view saved from this folder keeps the folder's
Project, even when it has no Issues yet. A folder with no Kata Project shows All
Open instead, so a view saved there starts with All Open as its Base; the card
lists every Project if you want one of them.

Search (/ or the Filter card) matches its text as one piece, ignoring case,
anywhere in an Issue's title, body or ID (`ab12` or `project#ab12`). `bug fix`
finds "bug fix" but not "fix the bug". Comments are not searched.

The pane also writes. You can create, edit, claim, close and reopen Issues,
and comment on them. Create, edit, close and comment open a card over the
window, filled from the Issue as the list shows it and ready to type in. While
a save is out the buttons wait and the fields stay yours. A card keeps your
text when kata refuses the save, and shows kata's reason above its buttons.
Each copy of the pane re-reads after a save.

Cmd-clicking a `https://kata.invalid/<project>/<id>` link in a Herdr terminal
opens a new Kata pane beside the terminal, in that Issue's Project, with the
Issue showing. Every click opens its own pane, and panes you already have open
keep what they show. A terminal that is a layout block with no pane beside it
gets a notice instead, since there is nothing in its tab to split.
[`mods/kata-herdr/RECIPE.md`](mods/kata-herdr/RECIPE.md) has the rule to give
your agent so it writes these links, with Project names percent-encoded.

The palette has five entries:

| Entry | Does | Needs |
|---|---|---|
| Open Kata | Opens a pane beside the focused terminal | Nothing |
| Open Kata Inbox | Opens a pane showing the Inbox | Nothing |
| Open Kata issue… | Asks for `project#ab12` or a pasted link, then opens that Issue in a new pane beside the Kata pane | The only Kata pane, focused |
| Kata: refresh | Reads kata again | A Kata pane shown in the window |
| Kata: start agent on selected Issue | Picks an installed coding agent and starts it in a new tab, with the Issue as its first message | The only Kata pane, focused, with an Issue selected |

The last three are handled by the Kata panes already running, and Herdr 0.1.18
sends them to every shown Kata pane. Refresh is harmless in each. Open Kata
issue… and the agent command act on one Issue, so a pane takes them only when
Herdr reports it as the focused pane and it is the only Kata pane Herdr lists.
Otherwise nothing opens, and each shown Kata pane shows a line under its header
saying what to do instead (× dismisses it). With no Kata pane shown, nothing
happens and there is no message. RECIPE.md lists each case. To start an agent without
that, press W or Shift+W in the Kata pane you mean; it only reaches that pane.
The agent's
first message names the Issue and the `kata show` command to read it, quoted
so any Project name reaches the shell whole; RECIPE.md has the exact text.

Everything goes through the `kata` CLI (`kata list`, `show`, `create`, `edit`,
`claim`, `close`, `reopen` and `comment`, with `--json`), run in the pane's
folder. Text is passed as separate arguments, never through a shell. Before an
edit or a close, the card reads the Issue once. If someone has changed it since
you opened the card, the card names what changed, keeps your text, and its
button becomes Save anyway or Close #ab12 anyway; pressing it applies your
text. An edit compares only the fields you changed. A close compares both of
the Issue's revisions as of that read, so a title or body rewritten since the
card opened counts. Both checks end at that read. Kata's `edit` has no guard,
so an edit landing between the read and yours still wins. A close is sent with
`--if-match`, but Kata matches only `revision`, which a title or body edit does
not move: a claim or reopen after the read makes kata refuse the close, while a
title or body rewritten in that moment does not. Closing that gap needs a
content guard in Kata.

If you keep typing while a save is out, the save still lands and the card stays
open with your later text. The card treats what was saved as its new starting
point, so the next Save sends only what is still unsaved and does not report
your own save as someone else's change.

A close that lands while you changed its card leaves the card open, marked
done, with your later text still there to copy. Its button stays disabled and
Ctrl+S does nothing; Done or Esc closes it. A create that lands while you changed
its card asks before your changed text makes a second Issue.

If kata finds open Issues with the same title as a new one, the create card
lists them and its button becomes Create anyway. Changing the text drops that
offer. Each save carries an idempotency key: when a save fails without a reply
from kata and you have not changed anything, saving again resends the same
request, so kata does not apply it twice.

List reads start with
one unlimited request. Herdr 0.1.18 clips exec output at 8 MiB, sometimes in
the middle of a UTF-8 character; a clipped JSON response is retried in pages
of 64, halving as needed, and the page size that fits is remembered for as
long as the pane stays on that folder, so a Project over 8 MiB costs one read
per page on each refresh. `kata list` has no compact output, so one Issue over
8 MiB can make the list unreadable here: the pane says the Issue list is too
large and keeps showing the last list it read. After a single Issue hits the
limit, the pane retries with the owner filter, safely encoded lowercase labels,
or a Project or folder's status filter at Kata. It shows matching Issues if
they fit, and marks the unfiltered total as unknown. All filters still run in
the pane.
Browsing requires Kata daemon API 0.27.0 or later. Every list read, including
the first unlimited one, asks for `--sort created`, and kata refuses that sort
on older daemons. The pane then shows kata's own message (for example
"paginated list requires daemon API 0.27.0 or newer; this daemon reports
0.26.0; upgrade the daemon") under "Kata daemon too old", not as a lost
connection. Today, Upcoming and Deadlines need daemon API 0.36.0 or later,
which reports the dates they are built from; with an older daemon the pane says
so under "Kata daemon too old" instead of showing an empty list. Herdr 0.1.18
exposes no window visibility fact, so polling continues while a pane is open in
a hidden tab.

At startup Herdr can initially expose only the space folder, before the sibling
terminal's folder is available. Focus the Kata pane or use Refresh after the
terminal has loaded to switch to its folder, even if the space has a Project. There is
no reliable per-copy startup identity for automatic discovery in that state.

If the folder has no kata Project, the pane shows All Open in its place and
checks the folder again every 5 seconds, so after a `kata init` it switches to
the folder's Project without reopening. Refresh (↻ or Ctrl+R) checks at once;
while the pane is still on the startup space folder, the first Refresh after
the terminal loads switches to the terminal's folder. Opening any Collection or
saved view from the Menu, All Open included, stops the checking.

## Board and worker block

`B` (or `5`) in the pane switches between the list and the Board. The Board
shows the Project's Issues as cards in Lanes: No lane, then one Lane per
label, then Done. The Lane labels are `needs-triage`, `needs-info`,
`ready-for-agent`, `ready-for-human` and `waiting` unless the Project's
`tern.lanes` metadata names others. By default, Done holds up to 20 Issues
closed in the last 14 days; metadata can change both limits.

Drag a card onto another Lane, or press `<` / `>`, to move it. A move adds the
new Lane label in Kata, then removes the old Lane labels; other labels are
kept. Moving a card to Done opens the Close card. Kata writes the labels one at
a time, so if one write fails the Board says which Lane labels the Issue has
now. If `tern.lanes` is invalid, the Board says so above the Lanes and refuses
moves.

The Board uses the Issues the list shows, so the pane's status, owner, label
and search filters apply to it. When the context line names a filter, empty
Lanes say "No matching cards". If the pane is under 900 px wide, the Board
shows one Lane, with chips above it for picking the others.

The `kata-herdr` layout is Herdr's `main` layout with a column on the right: a
Board, and under it a one-row worker block. Both are the `kata-herdr` mod and
resolve their folder and machine the same way **Open Kata** does. The block
reads one of:

- `worker terminal live · 2 running in project`: `hc` reports a live terminal labeled
  `kata.worker=herdr-kata-…` on that machine, and 2 of the newest 100 runs in
  `kata cron run list` for the current Project are running.
- `no worker terminal · 2 running in project`: `hc` reports no such live terminal
  on that machine, while the current Project has two running records.
- `unknown`: the terminal list or the Kata run list could not be read.

A live labeled terminal is what `hc` reports, not proof of the worker's lock.
Click the block for a popup that lists those terminals and the running runs.

## Install

You need [kata](https://github.com/kenn-io/kata) on `PATH` and a repo where
`kata init` has been run. Copy the mod and the layout into your Herdr home
(`~/.config/herdr-app`, or `HERDR_APP_HOME` if you set it):

```sh
HERDR_HOME="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
mkdir -p "$HERDR_HOME/mods" "$HERDR_HOME/layouts"
cp -R mods/kata-herdr "$HERDR_HOME/mods/"
cp layouts/kata-herdr.json layouts/kata-herdr.svg "$HERDR_HOME/layouts/"
```

To check that the mod loads without opening it:

```sh
herdr-app check "$HERDR_HOME/mods/kata-herdr"
```

For the pane alone, open the command palette in a terminal inside the repo and
run **Open Kata**. For the Board layout, run
`herdr-app do layout.switch '{"name":"kata-herdr"}'`, or press Ctrl+Shift+L
until it comes up. Switch
back with `herdr-app do layout.switch '{"name":"main"}'`.

## Keys

| Where | Keys | Does |
|---|---|---|
| List | ↑ ↓ or j k | Move the selection |
| List | ← h / → l | Fold, go to the parent / unfold |
| List | Enter, or click the selected row | Open the detail |
| Anywhere | Tab | Switch between list and detail |
| Detail | ← → | Switch between Comments and Links |
| Detail | Esc | Back to the list |
| Anywhere | Ctrl+R | Read kata again |
| List | Esc, or ☰ Menu in the top bar | Open the Menu: this folder, Inbox, Today, Upcoming, Deadlines, All Open, Logbook, Views and Projects |
| Menu | Type, then ↑ ↓ and Enter | Narrow the rows, then open one; Esc clears the text, goes back a level, then closes |
| Menu, Views | F2 | Edit or delete the highlighted saved view |
| List or detail | / | Search title, body and ID (not comments); Enter applies, Esc cancels |
| List or detail | Shift+S | Cycle the Status filter through what this Collection can show |
| List or detail | Shift+G | Open the Filter card (status, owner, labels, search) |
| List or detail | Shift+X | Clear every filter and the search |
| List or detail | Shift+P | Open the Menu at Projects |
| List or detail | Shift+I | Open Inbox, the open Issues of each Project with role inbox |
| List or detail | W or Shift+W | Start a coding agent on the selected Issue |
| List or detail | N / Shift+N | New Issue / new child of the selected one |
| List or detail | E | Edit title, body, owner and priority |
| List or detail | T | Claim the selected Issue (only if nobody owns it) |
| List or detail | X / R | Close (Done, Won't fix or Duplicate) / reopen |
| List or detail | C | Comment |
| Detail, Comments tab | ↑ ↓, then Shift+R | Pick a comment, then reply to it |
| Anywhere | B or 5 | Switch between the list and the Board |
| Board | ← → | Previous / next Lane (selects its first card; an empty Lane selects nothing) |
| Board | ↑ ↓ | Previous / next card in the Lane |
| Board | < / > | Move the selected card one Lane left / right |
| Board | Drag a card onto a Lane | Move it there (onto Done: open the Close card) |
| Board | Click a Lane header or chip | Show that Lane and select its first card, if any |
| Board | Enter, or double-click a card | Open the detail |
| Board | Esc, or drag off the Board | Cancel a drag |
| Card | Tab / Shift+Tab | Next / previous field, option or button |
| Card | Ctrl+S (⌘S), or Enter in a one-line field | Save |
| Card | Esc | Cancel |
| Edit view card | Ctrl+D twice | Delete the saved view |
| Agent picker | ↑ ↓, then Enter / Esc | Choose an agent, then start it / close the picker |

### Filters and search

These work in the list and the detail.

| Keys | Does |
|---|---|
| / | Search; Enter applies the text, Esc leaves it as it was |
| Shift+S | Cycle the status filter: any, open, closed |
| Shift+G | Open the Filter card (status, owner, labels) |
| Shift+X | Clear the status, owner, label and search filters |
| Shift+P | Open the Projects menu |
| Shift+I | Show the Inbox |
| Esc (list) | Open the Collection menu |

Shift+G and Shift+X hold the Filter and Clear keys that Shift+F and Shift+C
held before, so Shift+F and Shift+C can open Pages.

### Pages

Shift plus a letter opens a Page in place of the list. Plain C still opens the
Comment card; only Shift+C opens Credentials.
An open Credentials Page refreshes about every 30 seconds, including when its
pane is hidden, because Herdr does not report pane visibility to the mod.

| Keys | Page |
|---|---|
| Shift+C | Credentials: API tokens. Create Issue-scoped tokens and revoke tokens |
| Shift+D | Daemons: the daemons in kata's `config.toml` and the one this pane uses |
| Shift+F | Federation: read-only sync status for Projects that sync with a hub |
| Shift+K | Config: whether kata's `config.toml` and the saved views can be read |

On a Page:

| Page | Keys | Does |
|---|---|---|
| Any | ↑ ↓ or j k | Move the selection |
| Any | R or Ctrl+R | Read again |
| Any | Shift+C, D, F or K | Open that Page; Esc comes back here |
| Any | Esc or Backspace | Back to the Page shown before, with its row still selected, otherwise to the list |
| Credentials | N | New Issue token: kata writes it straight to a new file and the pane never shows it |
| Credentials | X | Revoke the selected token, after you confirm |
| Daemons | Enter | Use the selected daemon in this pane |
| Confirm bar | Enter or Y / Esc, N or Backspace | Confirm / cancel |

Account tokens print their secret, so the pane doesn't create them; run
`kata tokens create` in a terminal. Using a daemon affects only this pane, until
it follows a terminal in another folder or on another machine: its list and
detail, its cards, and the `kata show --daemon=…` command that an agent started
from it (Shift+W) is told to run.

Kata asks a close to explain itself: Done needs a 40-character message and at
least one line of evidence (`commit:<sha>`, `pr:<url>` or `test:<command>`).
Won't fix needs 60 characters, and Duplicate needs 20 plus the other Issue's ID.
Kata checks the message and the evidence itself; if either falls short, the
card shows kata's reason and keeps what you typed. Kata also refuses an empty
title or comment the same way.

Replying to a comment (Shift+R) needs Kata daemon API 0.28.0 or later; browsing
needs 0.27.0.

## Development

`scripts/check.sh` runs the unit tests (`npm test`). Then it builds
a throwaway kata home and repo with `scripts/fixture.sh` and runs
`herdr-app check` against them. The fixture never touches your own kata data
or Herdr home. Hosted CI runs the Node tests; native Herdr checks run locally.
It also runs `scripts/link-fixture.sh`, which calls the mod's link handler with
two links in that throwaway Herdr and checks that each opens a fresh Kata pane
and the first pane stays. The tests and fixtures call handlers directly; they do
not send real clicks or keys. Pointer and keyboard delivery, including Cmd-click,
palette commands, card controls and the agent picker's Start, needs a manual
pass in a throwaway Herdr home.
