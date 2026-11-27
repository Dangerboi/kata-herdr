// The frame every Kata card shares: head, labelled fields with one hint each, an error line,
// and a footer of buttons. Cards keep their text in retained native states, so a refusal
// never loses what was typed. No Kata calls here: the runtime saves, this only draws and reads.
import { div } from 'gpui-kit';
import { v_flex, h_flex, Button, Input, InputState, Textarea, TextareaState, RadioGroup, Radio } from 'gpui-base';
import { refusalLine, readFailureLine, CONFLICT_NOTICE } from './copy.js';

export const CARD_WIDTH = 520, FOOTER_H = 44;

export class Form {
  constructor(props, cx) {
    this.props = props || {};
    this.handle = cx.focus_handle();
    this.texts = new Map();   // name -> {state, multi}
    this.focused = null;
    this.h = null;            // the runtime's {save, cancel}, refreshed on every render
    this.status = null;       // the runtime's card status, kept so a lock holds before the next render
    this.locked = false;      // as of this render: a read or a save is out, so no field or option may change
    this.kept = new Map();    // name -> the last value accepted while unlocked
  }
  /** One retained text field. Created only from init. */
  text(name, {placeholder = '', value = '', rows = 0, submits = false} = {}, cx) {
    const state = rows ? TextareaState.new({placeholder, value, rows}) : InputState.new({placeholder, value});
    if (rows) state.set_soft_wrap(true);
    this.kept.set(name, value);
    // A change that gets past a disabled field while locked is put back, so the text sent is the text shown.
    state.on('change', (_e, cx) => {
      if (!this.holding()) this.kept.set(name, state.value());
      else if (state.value() !== this.kept.get(name)) state.set_value(this.kept.get(name));
      cx.notify();
    });
    state.on('focus', (_e, cx) => { this.focused = name; cx.notify(); });
    state.on('blur', (_e, cx) => { if (this.focused === name) this.focused = null; cx.notify(); });
    if (submits) state.on('submit', (_e, cx) => this.h?.save(cx));
    this.texts.set(name, {state, multi: Boolean(rows)});
    return state;
  }
  value(name) { return this.texts.get(name)?.state.value() ?? ''; }
  /** The runtime's fill (edit's first read); allowed while locked. */
  set(name, value) {
    const text = value == null ? '' : String(value), field = this.texts.get(name); if (!field) return;
    this.kept.set(name, text); field.state.set_value(text);
  }
  /** Puts the keyboard in the first field once the dialog is mounted. */
  focusFirst(cx, name = this.texts.keys().next().value) {
    const state = this.texts.get(name)?.state; if (!state) return;
    state.focus(); cx.timer.after(120, () => state.focus());
  }
  /** Card-specific lock on top of loading and busy (the edit card before its first read). */
  waiting() { return false; }
  /**
   * Holds every field and option while a read or a save is out. Each card calls it first in
   * render, before it builds its fields; returns whether the card is locked.
   */
  lock(status) { this.status = status || null; return this.locked = this.holding(); }
  /** Live, from the status object the runtime mutates, so it also covers the gap before a render. */
  holding() { return Boolean(this.status?.busy) || Boolean(this.status?.loading) || this.waiting(); }
  /** A segmented control whose options are held with the fields. */
  choice(id, options, selected, t, tab, pick) {
    return segmented(id, options, selected, t, tab, value => { if (!this.holding()) pick(value); }, this.locked);
  }
  release() { for (const {state} of this.texts.values()) state.release(); this.texts.clear(); this.kept.clear(); this.handle?.release(); }

  /** Tab and Shift+Tab walk the native tab order; Ctrl/Cmd+S saves; Esc cancels. */
  key(event, cx) {
    const key = event.keystroke;
    if (key === 'ctrl-s' || key === 'cmd-s') { cx.stop_propagation(); this.h?.save(cx); return; }
    if (key === 'escape') { cx.stop_propagation(); this.h?.cancel(cx); return; }
    if (key === 'tab' || key === 'shift-tab') {
      cx.stop_propagation();
      const win = globalThis.window;
      if (win && typeof win.focus_next === 'function') { if (key === 'tab') win.focus_next(); else win.focus_prev(); return; }
      // No window object: walk the text fields, which are the stops that matter most.
      const names = [...this.texts.keys()], at = names.indexOf(this.focused);
      const next = names[(at + (key === 'tab' ? 1 : names.length - 1) + (at < 0 ? 1 : 0)) % names.length];
      this.texts.get(next)?.state.focus();
    }
  }

  /** A text field's native frame. */
  input(name, t) {
    const {state, multi} = this.texts.get(name), focused = this.focused === name;
    const el = (multi ? Textarea.new(state) : Input.new(state).h(32).items_center())
      .disabled(this.locked).when(this.locked, el => el.opacity(0.6))
      .w_full().px(10).when(multi, el => el.py(8)).rounded(6).border_1().border_color(focused ? t.accent : t.input)
      .bg(t.background).text_size(13).text_color(t.foreground);
    // Input and Textarea own their focus: they join the Tab order where they sit, without a tab_index.
    return el;
  }

  /** The whole dialog: head, fields, error line, footer. */
  frame({title, ref, fields, primary, notice = '', status, h, t, hint = 'Ctrl+S saves · Esc cancels'}) {
    this.h = h;
    const busy = Boolean(status?.busy), loading = Boolean(status?.loading), retry = Boolean(status?.retryRead) && !busy && !loading;
    this.lock(status);
    // The card's own check reads as written; a failed first read offers Retry; anything else is kata refusing the write.
    const error = !status?.error ? '' : retry ? readFailureLine(status.error)
      : status.error === this.invalid?.() ? status.error : refusalLine(status.error);
    if (status?.conflict) notice = CONFLICT_NOTICE(primary);
    if (retry) { primary = 'Retry'; hint = 'Ctrl+S retries · Esc cancels'; }
    return v_flex().id('kata-card').track_focus(this.handle).on_key_down((e, cx) => this.key(e, cx))
      .size_full().min_h(0).bg(t.popover).text_color(t.foreground).text_size(13)
      .child(h_flex().flex_none().px(16).pt(16).gap(8).items_center()
        .child(div().flex_none().text_size(15).font_semibold().child(title))
        .when(Boolean(ref), el => el.child(div().flex_1().min_w(0).truncate().text_size(13).text_color(t.dim).child(ref)))
        .when(!ref, el => el.child(div().flex_1()))
        .child(div().id('kata-card-esc').flex_none().px(6).py(2).rounded(5).text_size(11).text_color(t.dim).cursor_pointer()
          .hover(s => s.bg(t.hover).text_color(t.foreground)).on_click((_e, cx) => h.cancel(cx)).child('Esc')))
      .child(v_flex().id('kata-card-fields').flex_1().min_h(0).overflow_y_scroll().p(16).gap(10).children(fields))
      // Outside the scrolling fields, so a refusal or a conflict is always in view above the buttons.
      .when(Boolean(notice) || Boolean(error), el => el.child(v_flex().flex_none().px(16).pb(10).gap(4)
        .when(Boolean(notice), el => el.child(div().text_size(12).text_color(t.ansi3).child(notice)))
        .when(Boolean(error), el => el.child(div().text_size(12).text_color(t.blocked).child(error)))))
      .child(h_flex().h(FOOTER_H).flex_none().px(16).gap(8).items_center().border_t(1).border_color(t.border)
        .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(loading ? 'Reading…' : busy ? 'Saving…' : hint))
        .child(button('kata-card-cancel', 'Cancel', {t, disabled: busy, tab: 90}, cx => h.cancel(cx)))
        .child(button('kata-card-save', busy ? 'Saving…' : primary, {t, primary: true, disabled: busy || loading, tab: 91}, cx => h.save(cx))));
  }
}

/** A label, the control, and one muted hint below it (with an optional right-aligned counter). */
export function field(t, label, control, hint = '', counter = null) {
  return v_flex().flex_none().gap(4)
    .child(div().text_size(12).text_color(t.muted).child(label))
    .child(control)
    .when(Boolean(hint) || Boolean(counter), el => el.child(h_flex().gap(8).text_size(11)
      .child(div().flex_1().min_w(0).text_color(t.dim).child(hint || ''))
      .when(Boolean(counter), el => el.child(div().flex_none().text_color(counter.ok ? t.dim : t.ansi3).child(counter.text)))));
}

/** A native button; disabled while a request is out. */
export function button(id, text, {t, primary = false, disabled = false, tab = 0}, action) {
  return Button.new(id).disabled(disabled).tab_index(tab).h(30).px(14).flex().items_center().rounded(6).text_size(12.5).font_medium()
    .border_1().border_color(primary ? t.solid : t.input).bg(primary ? t.solid : t.raised).text_color(primary ? t.solid_foreground : t.foreground)
    .when(disabled, el => el.opacity(0.5)).when(!disabled, el => el.cursor_pointer().hover(s => s.opacity(0.88)))
    .on_click((_e, cx) => { if (!disabled) action(cx); }).child(text);
}

/** One choice from a few, as a native radio group drawn as a segmented control. `disabled` holds the choice. */
export function segmented(id, options, selected, t, tab, pick, disabled = false) {
  return RadioGroup.new(id).axis('horizontal').accessibility_label(id).flex().flex_row().flex_none().self_start().gap(2).p(2).rounded(7).bg(t.raised)
    .children(options.map((option, index) => {
      const on = option.value === selected;
      return Radio.new(`${id}-${index}`).checked(on).disabled(disabled).tab_index(tab + index).set_position(index + 1, options.length)
        .h(26).min_w(36).px(10).flex().items_center().justify_center().rounded(5).text_size(12)
        .when(on, el => el.bg(t.background).text_color(t.foreground).font_medium())
        .when(!on && !disabled, el => el.text_color(t.muted).cursor_pointer().hover(s => s.text_color(t.foreground)))
        .when(!on && disabled, el => el.text_color(t.dim))
        .on_change((_checked, cx) => { if (!disabled) pick(option.value); cx.notify(); }).child(option.label);
    }));
}
