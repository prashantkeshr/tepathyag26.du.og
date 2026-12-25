import { useLiveQuery } from "dexie-react-hooks";
import { Avatar } from "@/components/ui/Avatar";
import { Dialog } from "@/components/ui/Dialog";
import { db, type MessageRecord } from "@/services/storage/db";
import { getConnection } from "@/services/webrtc/activeConnections";
import { sendToGroup } from "@/services/social/groups";
import { flushOutbox } from "@/services/contacts/session";
import { chatName } from "@/utils/chatName";
import { useToast } from "@/components/ui/Toast";

export function ForwardDialog({ message, onClose }: { message: MessageRecord | null; onClose: () => void }) {
  const { show } = useToast();
  // Only chats that can receive it: live now, or a contact it can queue for.
  const targets = useLiveQuery(async () => {
    const contacts = new Set((await db.contacts.toArray()).map((c) => c.conversationId));
    return (await db.conversations.toArray()).filter((c) => !c.hidden && (c.group || contacts.has(c.id) || getConnection(c.id)?.state === "connected"));
  }, [message?.id], []);

  const forward = async (conversationId: string) => {
    if (!message) return;
    const group = targets.find((c) => c.id === conversationId)?.group;
    if (group) {
      await sendToGroup(group, { text: message.text, isCode: message.isCode, attachment: message.attachment });
      show("Forwarded", "success");
      return onClose();
    }
    await db.messages.add({
      id: crypto.randomUUID(),
      conversationId,
      sender: "me",
      text: message.text,
      isCode: message.isCode,
      attachment: message.attachment,
      reactions: [],
      createdAt: Date.now(),
      status: "queued",
    });
    const service = getConnection(conversationId);
    if (service?.state === "connected") flushOutbox(conversationId, service);
    show("Forwarded", "success");
    onClose();
  };

  return (
    <Dialog open={message !== null} onClose={onClose} title="Forward to">
      <div className="max-h-72 overflow-y-auto">
        {targets.length === 0 && <p className="text-sm text-text-secondary">No contacts to forward to yet.</p>}
        {targets.map((c) => (
          <button key={c.id} onClick={() => forward(c.id)} className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-surface-3">
            <Avatar name={chatName(c)} src={c.peerAvatarDataUrl} size="sm" />
            <span className="truncate text-sm text-text-primary">{chatName(c)}</span>
          </button>
        ))}
      </div>
    </Dialog>
  );
}
