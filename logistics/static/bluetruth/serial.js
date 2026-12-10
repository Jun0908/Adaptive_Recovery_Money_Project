import { textBytes } from "./ledger.js";

const LIMIT = 65536;
export const serviceId = "e64f1d82-1a42-4b1b-a719-a2a930e55f0a";

export async function sendFrame(port, message) {
  const payload = textBytes(JSON.stringify(message));
  const frame = new Uint8Array(payload.length + 4);
  new DataView(frame.buffer).setUint32(0, payload.length);
  frame.set(payload, 4);
  const writer = port.writable.getWriter();
  try {
    await writer.write(frame);
  } finally {
    writer.releaseLock();
  }
}

export async function receiveFrames(reader, onFrame) {
  let pending = new Uint8Array();
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return;
      const bytes = new Uint8Array(pending.length + value.length);
      bytes.set(pending);
      bytes.set(value, pending.length);
      pending = bytes;
      while (pending.length >= 4) {
        const size = new DataView(pending.buffer, pending.byteOffset).getUint32(0);
        if (size < 1 || size > LIMIT) throw new Error("Invalid frame size");
        if (pending.length < 4 + size) break;
        const frame = pending.subarray(4, 4 + size);
        pending = pending.subarray(4 + size);
        await onFrame(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(frame)));
      }
    }
  } finally {
    reader.releaseLock();
  }
}
