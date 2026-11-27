export const exec = (...args) => (globalThis.herdrFixture?.exec || globalThis.__kataExec)(...args);
export const notify = (...args) => globalThis.herdrFixture?.notify(...args);
export const closeOverlay = (...args) => globalThis.herdrFixture?.closeOverlay(...args);
export const setShared = (...args) => globalThis.herdrFixture?.setShared(...args);
export const settings = () => globalThis.__settings || {zoom: 1};
export const checking = () => globalThis.__checking ?? !globalThis.herdrFixture;
export const focused = () => globalThis.herdrFixture?.focused?.() ?? globalThis.__focus ?? null, nextCommand = () => globalThis.__nextCommand?.(), openOverlay = (...args) => globalThis.herdrFixture?.openOverlay?.(...args), panes = () => globalThis.herdrFixture?.panes?.() ?? globalThis.__panes ?? [], props = () => ({}), shared = key => globalThis.herdrFixture?.shared?.(key) ?? globalThis.__shared ?? null, spaces = () => globalThis.__spaces || [], theme = () => ({});
export const readTextFile = (...args) => globalThis.__readTextFile?.(...args), window = () => null;
