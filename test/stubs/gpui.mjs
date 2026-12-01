// Minimal stand-ins for gpui-kit and gpui-base so card logic can run under node --test.
const chain = () => globalThis.__element?.() ?? new Proxy(function () {}, {get: (_t, k) => k === 'then' ? undefined : () => chain(), apply: () => chain()});
class Text {
  constructor(o = {}) { this.v = o.value || ''; this.handlers = {}; }
  value() { return this.v; } set_value(v) { this.v = String(v); } on(e, f) { this.handlers[e] = f; return true; }
  focus() {} blur() {} release() { return true; } set_soft_wrap() {} set_rows() {}
}
export const InputState = {new: o => new Text(o)};
export const TextareaState = {new: o => new Text(o)};
export const div = chain, svg = chain, image = chain, v_flex = chain, h_flex = chain;
export const Input = {new: chain}, Textarea = {new: chain}, Button = {new: chain}, RadioGroup = {new: chain}, Radio = {new: chain};
export class View {}
export const VirtualListScrollHandle = {new: chain}, v_virtual_list = chain, Scrollbar = {new: chain, vertical: chain}, TextView = {markdown: chain};
export const ScrollHandle = {new: chain}, Popup = {new: chain}, HoverCard = {new: chain};
