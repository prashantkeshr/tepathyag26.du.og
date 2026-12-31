/** How this device is allowed to connect. */
import { getPref, setPref } from "@/utils/preferences";

export const NETWORK_MODES = ["auto", "internet", "local"] as const;
export type NetworkMode = (typeof NETWORK_MODES)[number];

const listeners = new Set<() => void>();
export function subscribeNetwork(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Locks the device to Internet only, so a mode chosen at home can't follow a
 * laptop into the office. */
export const workDevice = () => getPref("work-device", "off") === "on";

export function setWorkDevice(on: boolean) {
  setPref("work-device", on ? "on" : "off");
  listeners.forEach((l) => l());
}

/** Auto and Local only are a beta, off unless switched on. */
export const networkBeta = () => getPref("network-beta", "off") === "on";

export function setNetworkBeta(on: boolean) {
  setPref("network-beta", on ? "on" : "off");
  listeners.forEach((l) => l());
}

/** Internet only unless chosen otherwise: some workplaces don't allow web
 * pages to connect to other machines on the office network. */
export function networkMode(): NetworkMode {
  if (workDevice() || !networkBeta()) return "internet";
  const saved = getPref("network", "");
  if ((NETWORK_MODES as readonly string[]).includes(saved)) return saved as NetworkMode;
  return "internet";
}

export function setNetworkMode(mode: NetworkMode) {
  setPref("network", mode);
  listeners.forEach((l) => l());
}

/** Names and addresses that only mean something on the same network. */
const PRIVATE = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|fe80:|f[cd][0-9a-f]{2}:)|\.local$/i;

function allowed(line: string, mode: NetworkMode) {
  if (!line.startsWith("a=candidate:") || mode === "auto") return true;
  const fields = line.split(" ");
  const local = fields[7] === "host";
  // A company's own address server can report a private address as public.
  if (mode === "internet") return !local && !PRIVATE.test(fields[4] ?? "");
  // A browser may give a public address as a "host" one, so check it too.
  return local && PRIVATE.test(fields[4] ?? "");
}

/** Removes the routes this mode doesn't allow, from what we send and from what
 * the other side offers. */
export function filterRoutes(description: RTCSessionDescriptionInit): RTCSessionDescriptionInit {
  const mode = networkMode();
  const sdp = description.sdp
    ?.split("\n")
    .filter((line) => allowed(line.trimEnd(), mode))
    .join("\n");
  return { type: description.type, sdp };
}
