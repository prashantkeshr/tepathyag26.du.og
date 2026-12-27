import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { askToAdd } from "@/services/contacts/addContact";
import { getConnection } from "@/services/webrtc/activeConnections";

/** Shown in a chat that can't reconnect by itself yet. */
export function AddContactBar({ conversationId, connected, onConnectHere }: { conversationId: string; connected: boolean; onConnectHere: () => void }) {
  const [waiting, setWaiting] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const off = getConnection(conversationId)?.ext.on((body) => body.type === "add-no" && setWaiting(false));
    const timer = setTimeout(() => setWaiting(false), 30000);
    return () => {
      off?.();
      clearTimeout(timer);
    };
  }, [waiting, conversationId]);

  const add = () => {
    const service = getConnection(conversationId);
    if (service && askToAdd(service)) setWaiting(true);
  };

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-border bg-surface px-4 py-2 text-[13px] text-text-primary">
      <p className="min-w-0 flex-1">
        {waiting ? "Waiting for them to accept. They need the latest version." : "Not a contact yet, so you won't reconnect by yourselves."}
      </p>
      {connected ? (
        <Button size="sm" disabled={waiting} onClick={add}>
          Add contact
        </Button>
      ) : (
        <Button size="sm" onClick={onConnectHere}>
          Connect and add
        </Button>
      )}
    </div>
  );
}
