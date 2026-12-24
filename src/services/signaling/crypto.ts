/** Ported from Dhurta Sync: one PBKDF2 pass turns a shared secret into both the
 * broker topic and the AES-GCM key, so a broker sees only an opaque topic and
 * ciphertext. */
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
const CODE_LEN = 8;
const enc = new TextEncoder();
const dec = new TextDecoder();

export interface Room {
  topic: string;
  key: CryptoKey;
}

export function generateCode(): string {
  let s = "";
  while (s.length < CODE_LEN) {
    for (const b of crypto.getRandomValues(new Uint8Array(16))) {
      if (b < 240 && s.length < CODE_LEN) s += ALPHABET[b % 30]; // no modulo bias
    }
  }
  return s;
}

export function parseCode(input: string): string | null {
  const c = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return c.length === CODE_LEN && [...c].every((ch) => ALPHABET.includes(ch)) ? c : null;
}

export const formatCode = (c: string) => `${c.slice(0, 4)}-${c.slice(4)}`;

const toHex = (u: Uint8Array) => Array.from(u, (b) => b.toString(16).padStart(2, "0")).join("");

export async function deriveRoom(secret: string): Promise<Room> {
  const base = await crypto.subtle.importKey("raw", enc.encode(`telepathy/v1/${secret}`), "PBKDF2", false, ["deriveBits"]);
  const bits = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: "PBKDF2", hash: "SHA-256", salt: enc.encode("telepathy.dhurta.com/room"), iterations: 120000 },
      base,
      512,
    ),
  );
  const key = await crypto.subtle.importKey("raw", bits.slice(32, 64), "AES-GCM", false, ["encrypt", "decrypt"]);
  return { topic: `telepathy/v1/${toHex(bits.slice(0, 16))}`, key };
}

export async function seal(key: CryptoKey, value: unknown): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(JSON.stringify(value))));
  let bin = "";
  for (const b of [...iv, ...ct]) bin += String.fromCharCode(b);
  return btoa(bin);
}

export async function open(key: CryptoKey, text: string): Promise<Record<string, unknown> | null> {
  try {
    const u = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: u.subarray(0, 12) }, key, u.subarray(12));
    return JSON.parse(dec.decode(pt));
  } catch {
    return null;
  }
}
