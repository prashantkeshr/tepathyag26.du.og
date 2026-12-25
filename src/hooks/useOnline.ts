import { useMemo, useSyncExternalStore } from "react";
import { onConnectionsChange, onlineIds } from "@/services/webrtc/activeConnections";

/** Conversations with a live connection right now. */
export function useOnline() {
  const ids = useSyncExternalStore(onConnectionsChange, onlineIds);
  return useMemo(() => new Set(ids.split(",").filter(Boolean)), [ids]);
}
