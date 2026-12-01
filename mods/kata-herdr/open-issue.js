// Open Kata issue…: a dialog with one field for an Issue (#ab12, project#ab12, a ULID or a pasted kata link). Open looks it up
// with `kata show` in the focused pane's folder (a mod pane's: a terminal in its tab, else its space's), then splits a Kata
// pane beside the focused pane, showing the Issue. With a mod focused, a bare id is refused: it has no terminal's Project.
import { div } from 'gpui-kit';
import { h_flex, v_flex, Input, InputState } from 'gpui-base';
import { closeOverlay, exec, focused, machines, panes, run as runCommand, spaces, theme } from 'herdr';
import { resolveFolder } from './lib/folder.js';
import { issueRef, projectArgs, run, showArgs } from './lib/kata.js';
import { anchorPane, issueSplit } from './lib/link-routing.js';
import { openInvalid, openRef, openRefusal } from './lib/open-ref.js';
import { unservable } from './lib/serve.js';

export class OpenIssueDialog {
  constructor(props, cx) {
    this.props = props;
    // The dialog takes the focus, so the pane to open beside is the one focused when it opened: a terminal's, a pane in the
    // tab of a layout terminal block, or a focused mod pane (a Kata pane). Only a terminal has a folder whose Project a bare
    // id is in.
    const focus = focused();
    this.anchor = anchorPane(focus, panes());
    this.onTerminal = !!focus?.terminal;
    this.closed = false; // set by close(): a lookup that ends afterwards opens nothing
    this.context = {...resolveFolder({}, focus, panes(), spaces(), machines()), space: focus?.space ?? null, kata_home: props.kata_home};
    this.status = {busy: false, error: null};
    this.field = InputState.new({placeholder: '#ab12, project#ab12 or a Kata link'});
    this.field.on('change', (_e, cx) => { this.status.error = null; cx.notify(); });
    this.field.on('submit', (_e, cx) => this.open(cx));
    this.field.focus();
  }
  close() { this.closed = true; this.field.release(); }
  open(cx) {
    if (this.status.busy) return;
    const text = this.field.value();
    const invalid = openInvalid(text);
    if (invalid) { this.status.error = invalid; cx.notify(); return; }
    if (!this.anchor) { this.status.error = 'Focus a terminal, then open the Issue again.'; cx.notify(); return; }
    const ref = openRef(text);
    if (!this.onTerminal && !ref.includes('#') && ref.length < 26) {
      this.status.error = 'A bare id is looked up in a terminal’s Project: focus a terminal, or type project#ab12.';
      cx.notify();
      return;
    }
    this.status = {busy: true, error: null};
    cx.notify();
    cx.spawn(async cx => {
      try {
        const shown = await run(exec, showArgs(ref), this.context);
        const issue = issueRef(shown, await run(exec, projectArgs(shown.issue?.project_id), this.context));
        // The text changed while kata looked the old one up: open nothing the field no longer says.
        if (this.field.value() !== text) { this.status.error = 'The reference changed while it was looked up. Press Open again.'; return; }
        const refused = unservable(issue);
        if (refused) { this.status.error = refused; return; }
        // The pane it opens beside may have closed while kata looked the Issue up, or the person closed the dialog.
        if (this.closed) return;
        if (!panes().some(p => p.pane === this.anchor.pane)) { this.status.error = 'The pane it opens beside closed. Focus a terminal, then open the Issue again.'; return; }
        runCommand('pane.split', issueSplit(this.anchor, this.context, issue));
        closeOverlay(this.props.overlay);
      } catch (error) {
        this.status.error = openRefusal(error?.message || String(error), ref);
      } finally {
        this.status.busy = false;
        cx.notify();
      }
    });
  }
  render(cx) {
    const t = theme();
    const button = (id, label, primary, act, always = false) => div().id(id).px(10).h(26).flex().items_center().rounded(6)
      .when(primary, e => e.bg(t.solid).text_color(t.solid_foreground)).when(!primary, e => e.border_1().border_color(t.border))
      .when(always || !this.status.busy, e => e.cursor_pointer().on_click((_e, cx) => act(cx))).child(label);
    return v_flex().id('open-issue').size_full().p(14).gap(10).text_size(13).bg(t.popover).text_color(t.foreground)
      .child(div().font_semibold().child('Open Issue'))
      .child(Input.new(this.field).id('open-issue-ref').w_full().h(28).px(8).rounded(6).border_1().border_color(t.accent).bg(t.raised))
      .child(div().text_size(12).text_color(this.status.error ? t.blocked : t.muted)
        .child(this.status.error ?? (this.status.busy ? 'Looking it up…'
          : this.onTerminal ? 'A bare id is looked up in this terminal’s Project. It opens in a new pane.'
          : 'Type project#ab12 or paste a link: a bare id needs a terminal focused. It opens in a new pane.')))
      .child(h_flex().gap(8).justify_end()
        // Cancel works while kata looks the Issue up: a lookup that ends after close() opens nothing.
        .child(button('open-issue-cancel', 'Cancel', false, () => closeOverlay(this.props.overlay), true))
        .child(button('open-issue-open', 'Open', true, cx => this.open(cx))));
  }
}
