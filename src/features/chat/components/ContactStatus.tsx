import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { Button } from "@/components/ui/Button";
import { getPref } from "@/utils/preferences";
import { networkMode } from "@/services/webrtc/networkMode";
import { db } from "@/services/storage/db";
import { profileKey } from "@/utils/chatName";
import { safetyCode } from "@/services/contacts/certificate";
import { reconnectContacts, trustNewIdentity } from "@/services/contacts/contacts";

const HINT_AFTER_MS = 15000;

/** Under a contact's header: why messages are waiting, or the safety code. */
export function ContactStatus({ conversationId, connected }: { conversationId: string; connected: boolean }) {
  const navigate = useNavigate();
  const contact = useLiveQuery(() => db.contacts.where("conversationId").equals(conversationId).first(), [conversationId]);
  const code = useLiveQuery(async () => {
    const mine = (await db.settings.get("fingerprint"))?.value as string | undefined;
    return mine && contact?.fingerprint ? safetyCode(mine, contact.fingerprint) : undefined;
  }, [contact?.fingerprint]);

  const [waitingLong, setWaitingLong] = useState(false);
  const [retrying, setRetrying] = useState(false);
  useEffect(() => {
    if (!retrying) return;
    const timer = setTimeout(() => setRetrying(false), 8000);
    return () => clearTimeout(timer);
  }, [retrying]);
  useEffect(() => {
    if (connected) return;
    const timer = setTimeout(() => setWaitingLong(true), HINT_AFTER_MS);
    return () => {
      clearTimeout(timer);
      setWaitingLong(false);
    };
  }, [connected]);

  const offered = useLiveQuery(async () => (await db.conversations.get(conversationId))?.offered, [conversationId]);

  if (!contact) return null;

  if (offered && !contact.pendingFingerprint) {
    return (
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2 text-[13px] text-text-primary">
        <p className="min-w-0 flex-1">They now use the name "{offered.name}" and may have a new photo.</p>
        <Button size="sm" onClick={() => db.conversations.update(conversationId, { peerNickname: offered.name, peerAvatarDataUrl: offered.avatar, offered: undefined, keptProfile: undefined })}>
          Update
        </Button>
        <Button size="sm" variant="outline" onClick={() => db.conversations.update(conversationId, { offered: undefined, keptProfile: profileKey(offered.name, offered.avatar) })}>
          Keep mine
        </Button>
      </div>
    );
  }

  if (contact.pendingFingerprint) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 border-b border-border bg-danger-muted px-4 py-3">
        <p className="min-w-0 flex-1 text-[13px] text-text-primary">
          This contact's device identity has changed. It may be a reinstall or cleared browser data, or someone
          else using their key. Nothing is sent until you confirm with them.
        </p>
        <Button size="sm" variant="danger" onClick={() => trustNewIdentity(contact.id)}>
          Trust new identity
        </Button>
      </div>
    );
  }

  if (connected) {
    if (!code || getPref("safety", "on") !== "on") return null;
    return (
      <p className="border-b border-border px-4 py-1.5 text-center text-[11px] text-text-tertiary">
        Safety code {code}. It should match on their screen.
      </p>
    );
  }

  return (
    <div className="border-b border-border px-4 py-2 text-center text-[12px] text-text-secondary">
      Not connected. Messages will send when you're both online.{" "}
      <button
        className="font-semibold text-accent underline disabled:no-underline disabled:opacity-60"
        disabled={retrying}
        onClick={() => {
          setRetrying(true);
          reconnectContacts(true);
        }}
      >
        {retrying ? "Trying…" : "Reconnect now"}
      </button>
      {waitingLong && networkMode() !== "auto" && (
        <p>
          {networkMode() === "local" ? "Local only needs both devices on the same Wi-Fi. " : "On the same Wi-Fi or hotspot? "}
          <button className="text-accent underline" onClick={() => navigate("/settings")}>
            Choose Auto
          </button>{" "}
          on both devices.
        </p>
      )}
      {waitingLong && (
        <p>
          If you both have Telepathy open, the network may be blocking a direct connection.{" "}
          <button className="text-accent underline" onClick={() => navigate("/settings")}>
            Add a relay server
          </button>{" "}
          or{" "}
          <button className="text-accent underline" onClick={() => navigate("/settings#check")}>
            check your connection
          </button>.
        </p>
      )}
    </div>
  );
}
