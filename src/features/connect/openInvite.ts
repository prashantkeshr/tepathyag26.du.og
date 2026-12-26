/** A code that stays joinable while you move around the app, so an invite you
 * sent still works when they open it. One use, 30 minutes. */
import { generateCode } from "@/services/signaling/crypto";
import { pair } from "@/services/contacts/contacts";
import type { LinkPhase } from "@/services/contacts/link";
import { raiseAlert } from "@/services/alerts/alerts";

const LIFETIME_MS = 30 * 60 * 1000;

export interface OpenInvite {
  code: string;
  phase: LinkPhase;
  /** The chat it should join, when made from inside one. */
  target?: string;
  /** Set once someone has joined and a screen is waiting to show the chat. */
  paired?: string;
}

let invite: OpenInvite | null = null;
let cancel: (() => void) | null = null;
const listeners = new Set<() => void>();

export const getInvite = () => invite;
export function subscribeInvite(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function set(next: OpenInvite | null) {
  invite = next;
  listeners.forEach((l) => l());
}

export function closeInvite() {
  cancel?.();
  cancel = null;
  set(null);
}

/** Returns the code that's waiting, making one if there is none. */
export function openInvite(target?: string): string {
  if (invite && !invite.paired && invite.target === target) return invite.code;
  closeInvite();
  const code = generateCode();
  let abandoned = false;
  const stopped = pair(
    code,
    "host",
    (conversationId) => {
      if (invite?.code !== code) return;
      cancel = null;
      // A screen showing the code takes you to the chat; otherwise just say so.
      if (listeners.size) set({ ...invite, paired: conversationId });
      else {
        set(null);
        raiseAlert({ conversationId, text: "Connected. Say hello." });
      }
    },
    (phase) => {
      if (invite?.code !== code) return;
      // The code is spent either way.
      if (phase === "declined") closeInvite();
      else set({ ...invite, phase });
    },
    target,
  );
  const timer = setTimeout(() => invite?.code === code && closeInvite(), LIFETIME_MS);
  cancel = () => {
    if (abandoned) return;
    abandoned = true;
    clearTimeout(timer);
    stopped.then((stop) => stop()).catch(() => {});
  };
  set({ code, phase: "reaching", target });
  return code;
}
