# Linking kata Issues from agent chat

kata-herdr opens a kata Issue when you Cmd-click its link in a Herdr terminal. Each click opens a new Kata pane beside the terminal, in the same tab, showing that Issue in the Project it belongs to. It never reuses or changes a Kata pane you already have open, so clicking a second link leaves the first pane as it was. Esc in the new pane goes from the Issue to its Project's list. Agents only write these links if you give them a rule.

## The rule

Ask before you add this block to your agent's global rules file, the one it loads in every repo (for Claude Code that's `~/.claude/CLAUDE.md`). Copy it exactly, and skip it if the file already has it.

```markdown
In a repo with a `.kata.toml`, write kata ticket references in chat replies as `[<id>](https://kata.invalid/<project>/<id>)`, with `<id>` the Issue's short id and `<project>` the name in `.kata.toml`, percent-encoded as a URL path segment (encodeURIComponent: a space becomes `%20`, `/` becomes `%2F`, `#` becomes `%23`, non-ASCII letters become their UTF-8 `%XX` bytes). In Herdr, Cmd-clicking one opens that Issue in a new Kata pane beside the terminal. Everywhere else (files, commit messages, kata Issue text) write the bare id; those links only work inside Herdr with kata-herdr installed.
```

- `<id>` is the Issue's short id, e.g. `ab12`. For a Project named `team/app`, the link is `https://kata.invalid/team%2Fapp/ab12`; for `Café team`, `https://kata.invalid/Caf%C3%A9%20team/ab12`.
- `kata.invalid` is not a real host. Nothing is fetched, and in a browser the link goes nowhere. Only kata-herdr reads it.
- Herdr only opens `kata://<project>/<id>` links when it recognizes that scheme, so use the `https://kata.invalid/` form.
- The link only opens a pane that shows the Issue. It never runs a command or changes kata data.

When a click can't open a pane, Herdr shows a notice and nothing opens:

| Notice | Why | What to do |
|---|---|---|
| Invalid Kata link | The link has no Project, or its id isn't a kata short id | Ask the agent to write the link again, following the rule |
| Split a pane in this tab, then click again. | The terminal is a layout block with no pane beside it in its tab, so there is nothing to split | Split a pane in that tab, then click the link again |
| Could not open Issue | The new pane couldn't find the Issue, e.g. it was deleted or its Project isn't active | The pane shows its usual list instead |

## Starting an agent on an Issue

**Kata: start agent on selected Issue** in the palette (or `W` or Shift+W in the Kata pane) lists the coding agents installed on that machine. It acts on the Issue selected in the list, or the one the detail shows. It also shows the folder the agent starts in. Choose one with ↑ ↓ or a click, then press **Start** or Enter. Press **Cancel** or Esc to close it without starting anything. The agent opens in a new tab, in the Kata pane's space, named `#<id> <title>`. Its first message is:

```text
Work on kata issue `<project>#<id>`. Read it first by running `kata show -- '<project>#<id>'`. Title: <title>
```

The reference is quoted as one shell word, so a Project name with spaces, an apostrophe or non-ASCII letters reaches `kata show` whole (`team's app` is written `'team'\''s app'`), and `--` keeps a reference that starts with `-` from being read as an option. Backticks in the reference widen its code span, and backticks in the title are escaped, so the command always reads as one code span.

What the picker shows when it can't start:

| You see | Why | What to do |
|---|---|---|
| Select an Issue first. | Nothing is selected in the list and no detail is open | Close the picker, select an Issue, then try again |
| Checking installed agents… | Herdr is still checking which agents are installed | Wait a moment |
| Could not check installed agents | Herdr couldn't check this machine's shell for agents | Click **Check again**, or check the machine is reachable |
| No coding agent is installed here | None of the agents Herdr knows about is on this machine's `PATH` | Install one (e.g. Claude Code or Codex), then open the picker again |
| `#<id>` is closed | Agents can't start on a closed Issue | Reopen the Issue first |
| Starting… | The new tab is opening | Wait; the picker closes once the tab is open |

## Opening an Issue by reference

**Open Kata issue…** in the palette asks for a reference (`#ab12`, `project#ab12`, or a pasted `https://kata.invalid/…` link). On **Open** or Enter it reads the Issue once, then opens it in a new Kata pane beside the pane you ran the palette from, exactly as a link click does. The pane you were in keeps its Project, filters and selection. If Kata can't find the Issue, the card says why and keeps what you typed. If you ran it from a layout terminal with no pane in its tab, Open says "Split a pane in this tab, then try again."

## Which palette entries need a Kata pane

**Open Kata** and **Open Kata Inbox** open a new pane, so they work from any terminal. **Open Kata issue…**, **Kata: refresh** and **Kata: start agent on selected Issue** are handled by Kata panes that are already running, so they do nothing unless a Kata pane is shown in the window. Herdr 0.1.18 sends these commands to every shown Kata pane and does not say which one is focused, so with two Kata panes shown, Open Kata issue… and the agent command open one card or picker per pane. Cancel the extra ones, or keep one Kata pane shown.
