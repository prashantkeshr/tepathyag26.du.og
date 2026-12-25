/** Chunked file transfer over its own reliable, ordered data channel: a JSON
 * "start" header, the receiver's answer saying how much it already has, binary
 * chunks, then a JSON "end" with a checksum the receiver verifies. Everything
 * the peer declares is treated as untrusted. */
export const MAX_FILE_BYTES = 500 * 1024 * 1024;
/** Older versions stop here and check a whole-file hash. */
const SMALL_FILE = 50 * 1024 * 1024;
const CHUNK = 16 * 1024;
const BLOCK = 4 * 1024 * 1024;
const HIGH_WATER = 1024 * 1024;
const RESUME_WAIT_MS = 4000;
const MAX_PARTIALS = 3;

export interface ReceivedFile {
  id: string;
  name: string;
  mime: string;
  size: number;
  voice: boolean;
  blob: Blob;
  /** Set when it was sent to a group. */
  group?: string;
}

export function safeName(name: unknown): string {
  // eslint-disable-next-line no-control-regex
  const clean = String(name ?? "").replace(/[\\/:*?"<>|\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, "_").trim();
  return clean.slice(-120) || "file";
}

const hex = (digest: ArrayBuffer) => Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
const sha256 = async (data: Blob) => hex(await crypto.subtle.digest("SHA-256", await data.arrayBuffer()));

/** A hash of each block's hash, so a large file is never wholly in memory. */
async function blockHash(data: Blob): Promise<string> {
  let joined = "";
  for (let at = 0; at < data.size; at += BLOCK) joined += await sha256(data.slice(at, at + BLOCK));
  return sha256(new Blob([joined]));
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

/** How far the other side already got last time. Zero if it doesn't say. */
function resumeOffset(channel: RTCDataChannel, id: string, size: number): Promise<number> {
  return new Promise((resolve) => {
    const finish = (offset: number) => {
      clearTimeout(timer);
      channel.removeEventListener("message", read);
      resolve(offset);
    };
    const read = (e: MessageEvent) => {
      if (typeof e.data !== "string") return;
      try {
        const msg = JSON.parse(e.data);
        const offset = Number(msg.offset);
        if (msg.t === "resume" && msg.id === id) finish(Number.isInteger(offset) && offset >= 0 && offset <= size ? offset : 0);
      } catch {
        // not ours
      }
    };
    const timer = setTimeout(() => finish(0), RESUME_WAIT_MS);
    channel.addEventListener("message", read);
  });
}

export async function sendFileOverChannel(
  channel: RTCDataChannel,
  file: { id: string; name: string; mime: string; voice: boolean; blob: Blob; group?: string },
  onProgress?: (fraction: number) => void,
): Promise<void> {
  const { id, name, mime, voice, group, blob } = file;
  if (blob.size > MAX_FILE_BYTES) throw new Error("File is too large");
  if (channel.readyState !== "open") throw new Error("Not connected");
  const hash = blob.size <= SMALL_FILE ? await sha256(blob) : undefined;
  const hash2 = await blockHash(blob);
  const waiting = resumeOffset(channel, id, blob.size);
  channel.send(JSON.stringify({ t: "start", id, name, mime, voice, group, size: blob.size, resume: true }));
  for (let offset = await waiting; offset < blob.size; offset += CHUNK) {
    const chunk = await blob.slice(offset, offset + CHUNK).arrayBuffer();
    await drain(channel);
    channel.send(chunk);
    onProgress?.(Math.min(1, (offset + chunk.byteLength) / blob.size));
  }
  channel.send(JSON.stringify({ t: "end", id, hash, hash2 }));
}

interface Partial {
  meta: Omit<ReceivedFile, "blob">;
  parts: ArrayBuffer[];
  received: number;
}

/** Unfinished downloads, kept while the app is open so a reconnect can carry on. */
const partials = new Map<string, Partial>();

export function receiveFiles(channel: RTCDataChannel, onFile: (file: ReceivedFile) => void) {
  let current: Partial | null = null;
  channel.binaryType = "arraybuffer";
  channel.onmessage = (e) => {
    if (typeof e.data !== "string") {
      if (!current) return;
      current.received += (e.data as ArrayBuffer).byteLength;
      if (current.received > current.meta.size) {
        partials.delete(current.meta.id);
        current = null;
        return;
      }
      current.parts.push(e.data);
      return;
    }
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(e.data);
    } catch {
      return;
    }
    if (msg.t === "start") {
      current = null;
      const size = Number(msg.size);
      if (!Number.isInteger(size) || size < 0 || size > MAX_FILE_BYTES) return;
      const id = String(msg.id).slice(0, 64);
      const meta = {
        id,
        name: safeName(msg.name),
        mime: String(msg.mime).slice(0, 100),
        voice: msg.voice === true,
        group: typeof msg.group === "string" ? msg.group.slice(0, 64) : undefined,
        size,
      };
      const earlier = msg.resume === true ? partials.get(id) : undefined;
      current = earlier && earlier.meta.size === size ? earlier : { meta, parts: [], received: 0 };
      partials.delete(id);
      partials.set(id, current);
      while (partials.size > MAX_PARTIALS) partials.delete(partials.keys().next().value!);
      if (msg.resume === true) channel.send(JSON.stringify({ t: "resume", id, offset: current.received }));
    } else if (msg.t === "end" && current && msg.id === current.meta.id && current.received === current.meta.size) {
      // The checks are async, so take what is needed before awaiting.
      const { meta, parts } = current;
      current = null;
      partials.delete(meta.id);
      const blob = new Blob(parts, { type: meta.mime });
      const check = typeof msg.hash2 === "string" ? blockHash(blob).then((h) => h === msg.hash2) : sha256(blob).then((h) => h === msg.hash);
      check.then((ok) => ok && onFile({ ...meta, blob }));
    }
  };
}
