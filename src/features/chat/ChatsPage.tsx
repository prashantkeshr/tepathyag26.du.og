import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { MessageSquare, Bookmark, Plus } from "lucide-react";
import { db, type MessageRecord } from "@/services/storage/db";
import { getConnection, onConnectionsChange } from "@/services/webrtc/activeConnections";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { Button } from "@/components/ui/Button";
import { CardInteractive } from "@/components/ui/Card";
import { Avatar } from "@/components/ui/Avatar";

function preview(m: MessageRecord | undefined) {
  if (!m) return "No messages yet";
  const body = m.attachment ? (m.attachment.voice ? "Voice message" : m.attachment.name) : m.text;
  const prefix = m.status === "queued" ? "Waiting to send: " : m.sender === "me" ? "You: " : "";
  return prefix + body;
}

export function ChatsPage() {
  const navigate = useNavigate();
  const rows = useLiveQuery(async () => {
    const conversations = await db.conversations.toArray();
    const contacts = new Set((await db.contacts.toArray()).map((c) => c.conversationId));
    const list = await Promise.all(
      conversations.map(async (c) => {
        const messages = await db.messages.where("conversationId").equals(c.id).sortBy("createdAt");
        const last = messages.at(-1);
        return {
          ...c,
          last,
          isContact: contacts.has(c.id),
          unread: messages.filter((m) => m.unread).length,
          at: last?.createdAt ?? c.startedAt,
        };
      }),
    );
    return list.sort((a, b) => b.at - a.at);
  }, []);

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

  const newChat = (
    <Button size="sm" iconLeft={<Plus />} onClick={() => navigate("/chats/new")}>
      New chat
    </Button>
  );

  return (
    <div>
      <PageHeader title="Chats" description="Your contacts and conversations." actions={newChat} />
      <div className="px-5 py-6 sm:px-8">
        {rows && rows.length > 0 ? (
          <div className="space-y-2">
            {rows.map((c) => {
              const connected = getConnection(c.id)?.state === "connected";
              return (
                <CardInteractive key={c.id} onClick={() => navigate(`/chats/${c.id}`)} className="flex items-center gap-3 p-3.5">
                  <Avatar name={c.peerNickname} src={c.peerAvatarDataUrl} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-medium text-text-primary">{c.peerNickname}</p>
                      {c.savedAt && <Bookmark className="size-3.5 shrink-0 text-accent" />}
                    </div>
                    <p className="truncate text-xs text-text-tertiary">{preview(c.last)}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-[11px] text-text-tertiary">{new Date(c.at).toLocaleDateString()}</p>
                    {(c.isContact || connected) && (
                      <p className={connected ? "text-[11px] text-success" : "text-[11px] text-text-tertiary"}>
                        {connected ? "● Connected" : "○ Not connected"}
                      </p>
                    )}
                  </div>
                  {c.unread > 0 && (
                    <span className="min-w-5 rounded-full bg-accent px-1.5 text-center text-[11px] font-semibold text-text-on-accent">
                      {c.unread > 9 ? "9+" : c.unread}
                    </span>
                  )}
                </CardInteractive>
              );
            })}
          </div>
        ) : (
          rows && (
            <EmptyState
              icon={<MessageSquare />}
              title="No conversations yet"
              description="Start a new chat: share a short code with someone, or enter theirs."
              action={newChat}
            />
          )
        )}
      </div>
    </div>
  );
}
