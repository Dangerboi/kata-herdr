const stub = code => `data:text/javascript,${encodeURIComponent(code)}`;
const modules = {
  'gpui-kit': stub('export class View {}; export const div=()=>globalThis.__element()'),
  'gpui-base': stub('export const h_flex=()=>globalThis.__element(),v_flex=()=>globalThis.__element(),v_virtual_list=()=>globalThis.__element(),Scrollbar={vertical:()=>globalThis.__element()},TextView={},VirtualListScrollHandle={new:()=>({scroll_to_item(){}})}'),
  'herdr': stub('export const checking=()=>globalThis.__checking ?? true,exec=(...args)=>globalThis.__kataExec(...args),focused=()=>globalThis.__focus || null,nextCommand=()=>globalThis.__nextCommand(),panes=()=>globalThis.__panes || [],props=()=>({}),settings=()=>globalThis.__settings || {zoom:1},readTextFile=(...args)=>globalThis.__readTextFile?.(...args),spaces=()=>globalThis.__spaces || [],theme=()=>{}'),
};
export function resolve(specifier, context, nextResolve) {
  return modules[specifier] ? {url: modules[specifier], shortCircuit: true} : nextResolve(specifier, context);
}
