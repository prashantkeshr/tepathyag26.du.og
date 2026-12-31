import { useEffect, useState, useSyncExternalStore } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { advise, heardFrom, subscribeReach } from "@/services/contacts/reachability";
import { reconnectContacts, rebuildConnections } from "@/services/contacts/contacts";
import { networkMode, setNetworkMode } from "@/services/webrtc/networkMode";

/** What is stopping this contact from connecting, and what to do about it. */
export function Unreachable({ contactId }: { contactId: string }) {
  const navigate = useNavigate();
  const them = useSyncExternalStore(subscribeReach, () => heardFrom(contactId));
  const [retrying, setRetrying] = useState(false);
  // Re-read now and then: going quiet raises no event of its own.
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), 3000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!retrying) return;
    const timer = setTimeout(() => setRetrying(false), 8000);
    return () => clearTimeout(timer);
  }, [retrying]);

  const advice = advise(networkMode(), them);
  const retry = () => {
    setRetrying(true);
    reconnectContacts(true);
  };

  return (
    <div role="status" className="space-y-1.5 border-b border-border px-4 py-2 text-center text-[12px] text-text-secondary">
      <p>Not connected. {advice.text}</p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        {advice.offerAuto && (
          <Button
            size="sm"
            onClick={() => {
              setNetworkMode("auto");
              setRetrying(true);
              rebuildConnections();
            }}
          >
            Use Auto
          </Button>
        )}
        <button className="font-semibold text-accent underline disabled:no-underline disabled:opacity-60" disabled={retrying} onClick={retry}>
          {retrying ? "Trying…" : "Reconnect now"}
        </button>
        <button className="text-accent underline" onClick={() => navigate("/settings#check")}>
          Check my connection
        </button>
      </div>
    </div>
  );
}
