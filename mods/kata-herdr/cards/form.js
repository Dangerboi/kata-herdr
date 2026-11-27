// The frame every Kata card shares: head, labelled fields with one hint each, a notice and an
// error line, and a footer of buttons. Cards keep their text in retained native states, so a
// refusal never loses what was typed. No Kata calls here: the runtime saves, this only draws and reads.
import { div } from 'gpui-kit';
import { v_flex, h_flex, Button, Input, InputState, Textarea, TextareaState, RadioGroup, Radio } from 'gpui-base';
import { sentence } from './copy.js';

export const CARD_WIDTH = 520, FOOTER_H = 44;

export class Form {
  constructor(props, cx) {
    this.props = props || {};
    this.issue = this.props.issue || {};
    this.handle = cx.focus_handle();
    this.texts = new Map();   // name -> {state, multi, tab}
    this.focused = null;
    this.drawn = [];          // the text fields this render drew, filled by input()
    this.stops = [];          // as of the last render: those fields in their `tab` order, for Tab
    this.refocus = null;      // focusFirst's one delayed retry, until a field takes the keyboard
    this.h = null;            // the runtime's {save, cancel}, refreshed on every render
  }
  /** One retained text field, created only from init. `tab` is its place in the card's Tab order. */
  text(name, {placeholder = '', value = '', rows = 0, submits = false, tab = 0} = {}, cx) {
    const state = rows ? TextareaState.new({placeholder, value, rows}) : InputState.new({placeholder, value});
    if (rows) state.set_soft_wrap(true);
    state.on('change', (_e, cx) => cx.notify());
    state.on('focus', (_e, cx) => { this.focused = name; this.settle(); cx.notify(); });
    state.on('blur', (_e, cx) => { if (this.focused === name) this.focused = null; cx.notify(); });
    if (submits) state.on('submit', (_e, cx) => this.h?.save(cx));
    this.texts.set(name, {state, multi: Boolean(rows), tab});
    return state;
  }
  value(name) { return this.texts.get(name)?.state.value() ?? ''; }
  /** Puts the keyboard in the first field once the dialog is mounted. */
  focusFirst(cx, name = this.texts.keys().next().value) {
    const state = this.texts.get(name)?.state; if (!state) return;
    // The retry covers a mount that takes the keyboard back; it is cancelled once any field has it.
    this.settle(); state.focus();
    if (this.focused == null) this.refocus = cx.timer.after(120, () => { this.refocus = null; if (this.focused == null) state.focus(); });
  }
  settle() { this.refocus?.cancel(); this.refocus = null; }
  /** The keys a fresh Save compares between `shown` and the Issue as it is now; none by default. */
  guard() { return []; }
  release() { this.settle(); for (const {state} of this.texts.values()) state.release(); this.texts.clear(); this.handle?.release(); }

  /**
   * Ctrl/Cmd+S saves; Esc cancels. Base's Input and Textarea own their focus and take no tab_index,
   * so while a text field holds the keyboard, Tab and Shift+Tab move it to the next or previous
   * field drawn, in `tab` order. From a button or an option, Tab is the window's, over their tab_index.
   */
  key(event, cx) {
    const key = event.keystroke;
    if (key === 'ctrl-s' || key === 'cmd-s') { cx.stop_propagation(); this.h?.save(cx); }
    else if (key === 'escape') { cx.stop_propagation(); this.h?.cancel(cx); }
    else if ((key === 'tab' || key === 'shift-tab') && this.step(key === 'tab' ? 1 : -1)) cx.stop_propagation();
  }
  /** Moves the keyboard `by` fields from the focused one, wrapping; false when no field has it. */
  step(by) {
    const names = this.stops, at = names.indexOf(this.focused);
    if (at < 0) return false;
    this.texts.get(names[(at + by + names.length) % names.length])?.state.focus();
    return true;
  }

  /** A text field's native frame. Stays editable while a save is out: the runtime sends what it read at Save. */
  input(name, t) {
    const {state, multi} = this.texts.get(name), focused = this.focused === name;
    this.drawn.push(name);
    return (multi ? Textarea.new(state) : Input.new(state).h(32).items_center())
      .w_full().px(10).when(multi, el => el.py(8)).rounded(6).border_1().border_color(focused ? t.accent : t.input)
      .bg(t.background).text_size(13).text_color(t.foreground);
  }

  /**
   * The whole dialog: head, fields, notice and error, footer. `status` is the runtime's
   * {busy, error, notice, remedy}: error is Kata's message or this card's own check, notice
   * is shown as given, and remedy, when set, is the whole label of the primary button.
   */
  frame({title, ref, fields, primary, status, h, t, hint = 'Ctrl+S saves · Esc cancels'}) {
    this.h = h;
    this.stops = this.drawn.sort((a, b) => this.texts.get(a).tab - this.texts.get(b).tab); this.drawn = [];
    const busy = Boolean(status?.busy), notice = status?.notice || '';
    // The card's own check reads as written; anything else is Kata refusing the write.
    const error = !status?.error ? '' : status.error === this.invalid?.() ? status.error : sentence(status.error);
    const label = busy ? 'Saving…' : status?.remedy || primary;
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
        .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(busy ? 'Saving…' : hint))
        .child(button('kata-card-cancel', 'Cancel', {t, disabled: busy, tab: 90}, cx => h.cancel(cx)))
        .child(button('kata-card-save', label, {t, primary: true, disabled: busy, tab: 91}, cx => h.save(cx))));
  }
}

/** A label, the control, and one muted hint below it. */
export function field(t, label, control, hint = '') {
  return v_flex().flex_none().gap(4)
    .child(div().text_size(12).text_color(t.muted).child(label))
    .child(control)
    .when(Boolean(hint), el => el.child(div().text_size(11).text_color(t.dim).child(hint)));
}

/** A native button; disabled while a request is out. */
export function button(id, text, {t, primary = false, disabled = false, tab = 0}, action) {
  return Button.new(id).disabled(disabled).tab_index(tab).h(30).px(14).flex().items_center().rounded(6).text_size(12.5).font_medium()
    .border_1().border_color(primary ? t.solid : t.input).bg(primary ? t.solid : t.raised).text_color(primary ? t.solid_foreground : t.foreground)
    .when(disabled, el => el.opacity(0.5)).when(!disabled, el => el.cursor_pointer().hover(s => s.opacity(0.88)))
    .on_click((_e, cx) => { if (!disabled) action(cx); }).child(text);
}

/** One choice from a few, as a native radio group drawn as a segmented control. Each option is a tab stop from `tab`. */
export function segmented(id, options, selected, t, tab, pick) {
  return RadioGroup.new(id).axis('horizontal').accessibility_label(id).flex().flex_row().flex_none().self_start().gap(2).p(2).rounded(7).bg(t.raised)
    .children(options.map((option, index) => {
      const on = option.value === selected;
      return Radio.new(`${id}-${index}`).checked(on).tab_index(tab + index).set_position(index + 1, options.length)
        .h(26).min_w(36).px(10).flex().items_center().justify_center().rounded(5).text_size(12)
        .when(on, el => el.bg(t.background).text_color(t.foreground).font_medium())
        .when(!on, el => el.text_color(t.muted).cursor_pointer().hover(s => s.text_color(t.foreground)))
        .on_change((_checked, cx) => { pick(option.value); cx.notify(); }).child(option.label);
    }));
}
