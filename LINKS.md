# Linking kata Issues from agent chat

kata-herdr opens a kata Issue when you Ctrl-click (Cmd-click on macOS) its link in a Herdr terminal. Each click opens a new Kata pane beside the terminal, in the same tab, showing that Issue in its Project. It never reuses or changes a Kata pane you already have open, so a second link leaves the first pane as it was. Agents only write these links if you give them a rule.

## The rule

Ask before you add this block to your agent's global rules file, the one it loads in every repo (for Claude Code that's `~/.claude/CLAUDE.md`). Copy it exactly, and skip it if the file already has it.

```markdown
In a repo with a `.kata.toml`, write kata ticket references in chat replies as `[<id>](https://kata.invalid/<project>/<id>)`, with `<id>` the Issue's short id and `<project>` the name in `.kata.toml`, percent-encoded as a URL path segment (encodeURIComponent: a space becomes `%20`, `/` becomes `%2F`, `#` becomes `%23`, non-ASCII letters become their UTF-8 `%XX` bytes). In Herdr, Cmd-clicking one opens that Issue in a new Kata pane beside the terminal. Everywhere else (files, commit messages, kata Issue text) write the bare id; those links only work inside Herdr with kata-herdr installed.
```

The rule's text is the one earlier kata-herdr versions gave, so a rules file that has it needs nothing new. On Linux and Windows the click is Ctrl-click.

- `<id>` is the Issue's short id, e.g. `ab12`. For a Project named `Café team`, the link is `https://kata.invalid/Caf%C3%A9%20team/ab12`.
- `kata.invalid` is not a real host. Nothing is fetched, and in a browser the link goes nowhere. Only kata-herdr reads it.
- Herdr only opens `kata://<project>/<id>` links when it recognizes that scheme, so use the `https://kata.invalid/` form.
- The link only opens a pane that shows the Issue. It never runs a command or changes kata data.
- tern-kata opens the Issue by `<project>/<id>`, so it can't open an Issue of a Project whose name holds `/`, `?`, `%` or `\` (kata allows them; it refuses `#`). A link to one shows a notice and opens nothing.

When a click can't open a pane, Herdr shows a notice and nothing opens:

| Notice | Why | What to do |
|---|---|---|
| Invalid Kata link | The link has no Project, or its id isn't a kata short id | Ask the agent to write the link again, following the rule |
| Split a pane in this tab, then click again. | The terminal is a layout block with no pane beside it in its tab, so there is nothing to split | Split a pane in that tab, then click the link again |

If the Issue is gone or its Project isn't on the daemon, the new pane says why.

## Opening an Issue by reference

**Open Kata issue…** in the palette asks for a reference: `#ab12` or `ab12` (looked up in the Project of the focused terminal's folder), `project#ab12`, a 26-character Issue ULID, or a pasted `https://kata.invalid/…` link. Run it with the terminal you want the pane beside focused (a terminal in the layout opens it beside a pane in its tab); with a Kata pane focused it asks you to focus a terminal. On **Open** or Enter it looks the Issue up with `kata show`, then opens it in a new Kata pane beside that terminal, as a link click does. If kata can't find the Issue, or tern-kata can't open its Project, the dialog says why and keeps what you typed. Esc or **Cancel** closes it, also while it looks the Issue up.
