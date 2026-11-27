export const exec = (...args) => globalThis.herdrFixture.exec(...args);
export const notify = (...args) => globalThis.herdrFixture.notify(...args);
export const closeOverlay = (...args) => globalThis.herdrFixture.closeOverlay(...args);
export const setShared = (...args) => globalThis.herdrFixture.setShared(...args);
export const settings = () => ({zoom: 1});
export const checking = () => false, focused = () => null, nextCommand = () => {}, openOverlay = () => {}, panes = () => [], props = () => ({}), readTextFile = () => null, shared = () => null, spaces = () => [], theme = () => ({}), window = () => null;
