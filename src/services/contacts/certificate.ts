/** A certificate kept across sessions gives this device a stable identity that
 * contacts can check. */
import { db } from "@/services/storage/db";

let cached: RTCCertificate | undefined;

export const getCertificate = () => cached;

export async function loadCertificate() {
  if (cached) return;
  try {
    const stored = (await db.settings.get("certificate"))?.value as RTCCertificate | undefined;
    if (stored && stored.expires > Date.now() + 86400000) {
      cached = stored;
      return;
    }
    cached = await RTCPeerConnection.generateCertificate({
      name: "ECDSA",
      namedCurve: "P-256",
      expires: 365 * 86400000,
    } as EcKeyGenParams);
    await db.settings.put({ key: "certificate", value: cached });
  } catch {
    // Without a stored certificate connections still work, but contacts will
    // be asked to confirm this device again next time.
  }
}

export const fingerprintOf = (sdp: string | undefined) =>
  /a=fingerprint:\S+ ([0-9A-F:]+)/i.exec(sdp ?? "")?.[1].toUpperCase();

/** The same six digits on both devices, derived from both certificates. */
export async function safetyCode(a: string, b: string) {
  const data = new TextEncoder().encode([a, b].sort().join("|"));
  const h = new DataView(await crypto.subtle.digest("SHA-256", data));
  const s = String(h.getUint32(0) % 1000000).padStart(6, "0");
  return `${s.slice(0, 3)} ${s.slice(3)}`;
}
