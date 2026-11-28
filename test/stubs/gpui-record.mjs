export * from './gpui.mjs';
function element() {
  const data = {nodes: [], handlers: {}};
  const el = new Proxy(data, {get(target, key) {
    if (key in target) return target[key];
    if (key === 'then') return undefined;
    return (...args) => {
      if (key === 'id') target.id = args[0];
      else if (key === 'child') target.nodes.push(args[0]);
      else if (key === 'children') target.nodes.push(...args[0]);
      else if (key === 'when' && args[0]) args[1](el);
      else if (key.startsWith('on_')) target.handlers[key] = args.at(-1);
      return el;
    };
  }});
  return el;
}
export const div = element, v_flex = element, h_flex = element;
