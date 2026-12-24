/** Chunked file transfer over its own reliable, ordered data channel:
 * a JSON "start" header, binary chunks, then a JSON "end" carrying a SHA-256
 * the receiver verifies. Everything the peer declares is treated as untrusted. */
export const MAX_FILE_BYTES = 50 * 1024 * 1024;
const CHUNK = 16 * 1024;
const HIGH_WATER = 1024 * 1024;

export interface ReceivedFile {
  id: string;
  name: string;
  mime: string;
  size: number;
  voice: boolean;
  blob: Blob;
}

export function safeName(name: unknown): string {
  // eslint-disable-next-line no-control-regex
  const clean = String(name ?? "").replace(/[\\/:*?"<>|\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, "_").trim();
  return clean.slice(-120) || "file";
}

async function sha256(data: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await data.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function drain(channel: RTCDataChannel): Promise<void> {
  if (channel.bufferedAmount <= HIGH_WATER) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const done = () => {
      channel.removeEventListener("bufferedamountlow", done);
      channel.removeEventListener("close", done);
      if (channel.readyState === "open") resolve();
      else reject(new Error("Connection closed during transfer"));
    };
    channel.bufferedAmountLowThreshold = HIGH_WATER / 2;
    channel.addEventListener("bufferedamountlow", done);
    channel.addEventListener("close", done);
  });
}

export async function sendFileOverChannel(
  channel: RTCDataChannel,
  file: { id: string; name: string; mime: string; voice: boolean; blob: Blob },
  onProgress?: (fraction: number) => void,
): Promise<void> {
  if (file.blob.size > MAX_FILE_BYTES) throw new Error("File is too large");
  if (channel.readyState !== "open") throw new Error("Not connected");
  const hash = await sha256(file.blob);
  const { id, name, mime, voice } = file;
  channel.send(JSON.stringify({ t: "start", id, name, mime, voice, size: file.blob.size }));
  for (let offset = 0; offset < file.blob.size; offset += CHUNK) {
    const chunk = await file.blob.slice(offset, offset + CHUNK).arrayBuffer();
    await drain(channel);
    channel.send(chunk);
    onProgress?.(Math.min(1, (offset + chunk.byteLength) / file.blob.size));
  }
  channel.send(JSON.stringify({ t: "end", id, hash }));
}

export function receiveFiles(channel: RTCDataChannel, onFile: (file: ReceivedFile) => void) {
  let meta: Omit<ReceivedFile, "blob"> | null = null;
  let parts: ArrayBuffer[] = [];
  let received = 0;
  const reset = () => {
    meta = null;
    parts = [];
    received = 0;
  };
  // Messages are processed in order; the hash check is async, so snapshot
  // the state before awaiting.
  channel.binaryType = "arraybuffer";
  channel.onmessage = (e) => {
    if (typeof e.data !== "string") {
      if (!meta) return;
      received += (e.data as ArrayBuffer).byteLength;
      if (received > meta.size) return reset();
      parts.push(e.data);
      return;
    }
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(e.data);
    } catch {
      return;
    }
    if (msg.t === "start") {
      reset();
      const size = Number(msg.size);
      if (!Number.isInteger(size) || size < 0 || size > MAX_FILE_BYTES) return;
      meta = {
        id: String(msg.id).slice(0, 64),
        name: safeName(msg.name),
        mime: String(msg.mime).slice(0, 100),
        voice: msg.voice === true,
        size,
      };
    } else if (msg.t === "end" && meta && msg.id === meta.id && received === meta.size) {
      const done = meta;
      const blob = new Blob(parts, { type: done.mime });
      reset();
      sha256(blob).then((hash) => {
        if (hash === msg.hash) onFile({ ...done, blob });
      });
    }
  };
}
