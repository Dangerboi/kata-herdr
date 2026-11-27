const stub = code => `data:text/javascript,${encodeURIComponent(code)}`;
const modules = {
  'gpui-kit': stub(`export {View, div} from ${JSON.stringify(new URL('./stubs/gpui.mjs', import.meta.url).href)}`),
  'gpui-base': new URL('./stubs/gpui.mjs', import.meta.url).href,
  'herdr': stub('export const closeOverlay=()=>{},notify=()=>{},openOverlay=()=>{},setShared=()=>{},shared=()=>globalThis.__shared ?? null,checking=()=>globalThis.__checking ?? true,exec=(...args)=>globalThis.__kataExec(...args),focused=()=>globalThis.__focus || null,nextCommand=()=>globalThis.__nextCommand(),panes=()=>globalThis.__panes || [],props=()=>({}),settings=()=>globalThis.__settings || {zoom:1},spaces=()=>globalThis.__spaces || [],theme=()=>({})'),
};
export function resolve(specifier, context, nextResolve) {
  return modules[specifier] ? {url: modules[specifier], shortCircuit: true} : nextResolve(specifier, context);
}
