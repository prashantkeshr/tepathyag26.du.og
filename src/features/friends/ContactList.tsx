import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { Avatar } from "@/components/ui/Avatar";
import { Card } from "@/components/ui/Card";
import { db } from "@/services/storage/db";
import { getConnection, onConnectionsChange } from "@/services/webrtc/activeConnections";

export function ContactList() {
  const navigate = useNavigate();
  const contacts = useLiveQuery(
    async () => {
      const list = await db.contacts.toArray();
      return Promise.all(list.map(async (c) => ({ ...c, conversation: await db.conversations.get(c.conversationId) })));
    },
    [],
    [],
  );
  // Connection state lives outside React; re-read it periodically.
  const [, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick((t) => t + 1);
    const timer = setInterval(bump, 3000);
    const unsubscribe = onConnectionsChange(bump);
    return () => {
      clearInterval(timer);
      unsubscribe();
    };
  }, []);

  if (!contacts.length) return null;

  return (
    <section className="mb-6">
      <h2 className="mb-2 text-xs font-medium uppercase tracking-wide text-text-tertiary">Contacts</h2>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {contacts.map((c) => {
          const online = getConnection(c.conversationId)?.state === "connected";
          const name = c.conversation?.peerNickname ?? "Contact";
          return (
            <Card
              key={c.id}
              className="hover-lift flex cursor-pointer items-center gap-3 p-3"
              onClick={() => navigate(`/chats/${c.conversationId}`)}
            >
              <Avatar name={name} src={c.conversation?.peerAvatarDataUrl} />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-text-primary">{name}</p>
                <p className="text-xs text-text-tertiary">{online ? "Connected" : "Not connected"}</p>
              </div>
            </Card>
          );
        })}
      </div>
    </section>
  );
}
