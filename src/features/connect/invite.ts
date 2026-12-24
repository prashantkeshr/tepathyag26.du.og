import { parseCode } from "@/services/signaling/crypto";

/** The code rides in the fragment, which browsers never send to the web server. */
export const inviteLink = (code: string) => `${location.origin}/#join=${code}`;

/** Accepts an invite link or a bare code, as typed, pasted or scanned. */
export function readInvite(text: string): string | null {
  const link = /#join=([A-Za-z0-9-]+)/.exec(text);
  return parseCode(link ? link[1] : text.trim());
}
