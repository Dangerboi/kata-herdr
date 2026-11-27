export const exec = (...args) => (globalThis.herdrFixture?.exec || globalThis.__kataExec)(...args);
export const notify = (...args) => globalThis.herdrFixture?.notify(...args);
export const closeOverlay = (...args) => globalThis.herdrFixture?.closeOverlay(...args);
export const setShared = (...args) => globalThis.herdrFixture?.setShared(...args);
export const settings = () => globalThis.__settings || {zoom: 1};
export const checking = () => globalThis.__checking ?? !globalThis.herdrFixture;
export const focused = () => (typeof globalThis.herdrFixture?.focused === 'function' ? globalThis.herdrFixture.focused() : globalThis.herdrFixture?.focused) ?? globalThis.__focus ?? null, nextCommand = () => globalThis.__nextCommand?.(), openOverlay = (...args) => globalThis.herdrFixture?.openOverlay?.(...args), panes = () => (typeof globalThis.herdrFixture?.panes === 'function' ? globalThis.herdrFixture.panes() : globalThis.herdrFixture?.panes) ?? globalThis.__panes ?? [], props = () => ({}), shared = key => globalThis.herdrFixture?.shared?.(key) ?? globalThis.__shared ?? null, spaces = () => (typeof globalThis.herdrFixture?.spaces === 'function' ? globalThis.herdrFixture.spaces() : globalThis.herdrFixture?.spaces) ?? globalThis.__spaces ?? [], theme = () => ({});
export const readTextFile = (...args) => globalThis.__readTextFile?.(...args), window = () => null;
export const knownAgents = (...args) => globalThis.herdrFixture?.knownAgents?.(...args);
export const run = (...args) => globalThis.herdrFixture?.run?.(...args);

export const terminals = () => globalThis.herdrFixture?.terminals ?? [];
