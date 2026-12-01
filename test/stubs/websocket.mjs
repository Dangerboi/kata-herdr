// A stand-in for Herdr's `websocket` module: the test's fixture answers each connect.
export const WebSocket = {connect: (url) => globalThis.herdr.connect(url)};
