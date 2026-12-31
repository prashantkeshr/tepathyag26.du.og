/** How this device is allowed to connect. */
import { getPref, setPref } from "@/utils/preferences";

export const NETWORK_MODES = ["auto", "internet", "local"] as const;
export type NetworkMode = (typeof NETWORK_MODES)[number];

/** Internet only unless chosen otherwise: some workplaces don't allow web
 * pages to connect to other machines on the office network. */
export function networkMode(): NetworkMode {
  const saved = getPref("network", "");
  if ((NETWORK_MODES as readonly string[]).includes(saved)) return saved as NetworkMode;
  // Whoever had the earlier local network switch on keeps both routes.
  return getPref("local-network", "off") === "on" ? "auto" : "internet";
}

export const setNetworkMode = (mode: NetworkMode) => setPref("network", mode);

/** Names and addresses that only mean something on the same network. */
const PRIVATE = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|fe80:|f[cd][0-9a-f]{2}:)|\.local$/i;

function allowed(line: string, mode: NetworkMode) {
  if (!line.startsWith("a=candidate:") || mode === "auto") return true;
  const fields = line.split(" ");
  const local = fields[7] === "host";
  if (mode === "internet") return !local;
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
