import { networkMode } from "./networkMode";
/** STUN finds a direct path. A TURN relay, if the user supplies one, covers the
 * networks where no direct path exists. No public relay is bundled. */
const KEY = "telepathy:turn";

export interface TurnServer {
  urls: string;
  username?: string;
  credential?: string;
}

export function getTurnServer(): TurnServer | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null");
  } catch {
    return null;
  }
}

export function setTurnServer(server: TurnServer | null) {
  if (server) localStorage.setItem(KEY, JSON.stringify(server));
  else localStorage.removeItem(KEY);
}

export function iceServers(): RTCIceServer[] {
  // Local only asks nothing outside the network, and uses no relay.
  if (networkMode() === "local") return [];
  const turn = getTurnServer();
  return [
    { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
    { urls: "stun:stun.cloudflare.com:3478" },
    ...(turn ? [turn] : []),
  ];
}
