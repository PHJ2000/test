import { byteLimit, encode, expect, message } from "./model";
import { engine } from "./engine";

// The page owns the File, which can be bound to a local file origin.
// Accept at most one transferred buffer at a time. Acknowledge it before
// requesting the next piece to bound memory even on slow devices.
const counter = engine();
let offset = 0;
self.onmessage = async (e: MessageEvent<{ piece: ArrayBuffer; last: boolean }>) => {
  try {
    const scan = await counter;
    const { piece, last } = e.data;
    expect(
      piece instanceof ArrayBuffer &&
        piece.byteLength <= 1024 * 1024 &&
        offset + piece.byteLength <= byteLimit,
    );
    scan.feed(new Uint8Array(piece));
    offset += piece.byteLength;
    if (last) self.postMessage({ result: encode(scan.read()) });
    else self.postMessage({ read: offset });
  } catch (error) {
    self.postMessage({ error: message(error) });
  }
};
