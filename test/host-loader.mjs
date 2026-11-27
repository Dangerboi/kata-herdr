const stub = code => `data:text/javascript,${encodeURIComponent(code)}`;
const modules = {
  'gpui-kit': stub(`export {View, div, svg, image} from ${JSON.stringify(new URL('./stubs/gpui.mjs', import.meta.url).href)}`),
  'gpui-base': new URL('./stubs/gpui.mjs', import.meta.url).href,
  'herdr': new URL('./stubs/herdr.mjs', import.meta.url).href,
};
export function resolve(specifier, context, nextResolve) {
  return modules[specifier] ? {url: modules[specifier], shortCircuit: true} : nextResolve(specifier, context);
}
