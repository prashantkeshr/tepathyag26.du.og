/** Why a contact isn't connected, worked out from what has been heard from
 * them. A restrictive mode is never loosened for the user; they are told. */
import type { NetworkMode } from "@/services/webrtc/networkMode";

/** They answer every couple of seconds while trying, so silence means gone. */
export const SEEN_FOR_MS = 15000;

export interface Heard {
  at: number;
  mode?: NetworkMode;
  failures: number;
}

const heard = new Map<string, Heard>();
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

export function subscribeReach(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const heardFrom = (contactId: string) => heard.get(contactId);

export function noteSignal(contactId: string, mode?: NetworkMode) {
  const before = heard.get(contactId);
  heard.set(contactId, { at: Date.now(), mode: mode ?? before?.mode, failures: before?.failures ?? 0 });
  changed();
}

export function noteFailure(contactId: string) {
  const before = heard.get(contactId);
  if (!before) return;
  heard.set(contactId, { ...before, failures: before.failures + 1 });
  changed();
}

export function forgetReach(contactId: string) {
  if (heard.delete(contactId)) changed();
}

export interface Advice {
  text: string;
  /** Switching this device to Auto is likely to help. */
  offerAuto: boolean;
}

const names: Record<NetworkMode, string> = { auto: "Auto", internet: "Internet only", local: "Local only" };

/** `internetOnly` is a device without the beta modes, or a work device: Auto is
 * never suggested to it. */
export function advise(mine: NetworkMode, them: Heard | undefined, now = Date.now(), internetOnly = false): Advice {
  const advice = explain(mine, them, now);
  if (!internetOnly || !/Auto/.test(advice.text)) return advice;
  const theyCan = them?.mode === "local" ? " They're on a local-only setting; ask them to turn it off." : " Try mobile data or another network.";
  return { text: `Couldn't connect over the internet.${theyCan}`, offerAuto: false };
}

function explain(mine: NetworkMode, them: Heard | undefined, now: number): Advice {
  if (!them || now - them.at > SEEN_FOR_MS) {
    return { text: "Waiting for them to open Telepathy. You'll connect by yourselves when they do.", offerAuto: false };
  }
  const theirs = them.mode;
  if (theirs && ((mine === "local" && theirs === "internet") || (mine === "internet" && theirs === "local"))) {
    return {
      text: `You're on ${names[mine]} and they're on ${names[theirs]}, so you can't connect. One of you needs Auto.`,
      offerAuto: true,
    };
  }
  if (!them.failures) return { text: "They're here. Connecting…", offerAuto: false };
  if (mine === "local") return { text: "Local only needs you both on the same Wi-Fi or hotspot. If you're apart, use Auto.", offerAuto: true };
  if (theirs === "local") return { text: "They're on Local only, which needs the same Wi-Fi or hotspot. If you're apart, they need Auto.", offerAuto: false };
  if (mine === "internet" || theirs === "internet") {
    return { text: "Couldn't connect. If you're on the same Wi-Fi or hotspot, you both need Auto.", offerAuto: mine === "internet" };
  }
  return { text: "Couldn't connect. One of your networks may be blocking it; try another Wi-Fi or a hotspot.", offerAuto: false };
}
