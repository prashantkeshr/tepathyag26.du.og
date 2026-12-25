import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { ArrowLeft, LogOut, Phone, Video } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { useToast } from "@/components/ui/Toast";
import { MessageBubble } from "@/features/chat/components/MessageBubble";
import { Composer } from "@/features/chat/components/Composer";
import { ForwardDialog } from "@/features/chat/components/ForwardDialog";
import { useOnline } from "@/hooks/useOnline";
import { db, type GroupDef, type MessageRecord } from "@/services/storage/db";
import { deviceId } from "@/services/contacts/identity";
import { leaveGroup, sendToGroup } from "@/services/social/groups";
import { startGroupCall } from "@/services/calls/groupCall";
import { MAX_FILE_BYTES, safeName } from "@/services/webrtc/fileTransfer";
import { dayLabel } from "@/utils/chatTime";

const button = "flex size-10 shrink-0 items-center justify-center rounded-full text-text-secondary hover:bg-surface-2 hover:text-text-primary";

export function GroupView({ group }: { group: GroupDef }) {
  const navigate = useNavigate();
  const { show } = useToast();
  const online = useOnline();
  const messages = useLiveQuery(() => db.messages.where("conversationId").equals(group.id).sortBy("createdAt"), [group.id], []);
  const here = useLiveQuery(async () => {
    const contacts = await db.contacts.bulkGet(group.members.map((m) => m.id));
    return contacts.filter((c) => c && online.has(c.conversationId)).length;
  }, [group, online], 0);

  const [value, setValue] = useState("");
  const [isCode, setIsCode] = useState(false);
  const [replyToId, setReplyToId] = useState<string | null>(null);
  const [forwarding, setForwarding] = useState<MessageRecord | null>(null);
  const [leaving, setLeaving] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
    if (!document.hidden) db.messages.where("conversationId").equals(group.id).filter((m) => m.unread === true).modify({ unread: false });
  }, [group.id, messages.length]);

  const byId = new Map(messages.map((m) => [m.id, m]));
  const nameOf = (id?: string) => group.members.find((m) => m.id === id)?.name ?? "Former member";

  const send = async () => {
    const text = value.trim();
    if (!text) return;
    setValue("");
    setReplyToId(null);
    setIsCode(false);
    await sendToGroup(group, { text, isCode, replyToId: replyToId ?? undefined });
  };
  const sendFiles = async (files: File[], voice = false) => {
    for (const file of files) {
      const name = safeName(file.name);
      if (file.size > MAX_FILE_BYTES) {
        show(`${name} is over the 500 MB limit`, "warning");
        continue;
      }
      const mime = file.type || "application/octet-stream";
      await sendToGroup(group, { text: voice ? "Voice message" : name, attachment: { name, mime, size: file.size, voice, blob: file } });
    }
  };
  const call = async (video: boolean) => {
    const error = await startGroupCall(group.id, video);
    if (error) show(error, "danger");
  };

  return (
    <div
      className="flex h-full min-h-0 flex-col"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        sendFiles(Array.from(e.dataTransfer.files));
      }}
    >
      <div className="flex items-center gap-2 border-b border-border bg-bg-elevated px-2 py-2 sm:px-3">
        <button aria-label="Back" className={`${button} lg:hidden`} onClick={() => navigate("/chats")}>
          <ArrowLeft className="size-5" />
        </button>
        <Avatar name={group.name} size="md" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-text-primary">{group.name}</p>
          <p className="truncate text-xs text-text-tertiary">
            {here} online · {group.members.map((m) => (m.id === deviceId() ? "You" : m.name)).join(", ")}
          </p>
        </div>
        <button aria-label="Start group video call" className={button} onClick={() => call(true)}>
          <Video className="size-5" />
        </button>
        <button aria-label="Start group voice call" className={button} onClick={() => call(false)}>
          <Phone className="size-5" />
        </button>
        <button
          aria-label="Leave group"
          title="Leave group"
          className={leaving ? "rounded-full bg-danger-muted px-3 py-2 text-xs font-semibold text-danger" : button}
          onBlur={() => setLeaving(false)}
          onClick={async () => {
            if (!leaving) return setLeaving(true);
            await leaveGroup(group);
            navigate("/chats");
          }}
        >
          {leaving ? "Leave and delete?" : <LogOut className="size-5" />}
        </button>
      </div>

      <div className="chat-wallpaper min-h-0 flex-1 overflow-y-auto px-3 py-2 sm:px-6">
        {messages.map((m, i) => {
          const previous = messages[i - 1];
          const newDay = !previous || dayLabel(previous.createdAt) !== dayLabel(m.createdAt);
          const first = newDay || previous.sender !== m.sender || previous.author !== m.author;
          return (
            <div key={m.id}>
              {newDay && <p className="mx-auto my-3 w-fit rounded-lg bg-surface-2 px-3 py-1 text-[11px] font-medium text-text-secondary">{dayLabel(m.createdAt)}</p>}
              {first && m.sender === "peer" && <p className="mt-2 pl-1 text-xs font-semibold text-accent">{nameOf(m.author)}</p>}
              <MessageBubble
                message={m}
                first={first}
                replyToMessage={m.replyToId ? byId.get(m.replyToId) : undefined}
                onReply={setReplyToId}
                onDelete={(id) => db.messages.delete(id)}
                onForward={(id) => setForwarding(byId.get(id) ?? null)}
                onStar={(id) => db.messages.update(id, { starred: !byId.get(id)?.starred })}
              />
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      <Composer
        value={value}
        onChange={setValue}
        onSend={send}
        replyTo={replyToId ? byId.get(replyToId) : undefined}
        onCancelReply={() => setReplyToId(null)}
        isCode={isCode}
        onToggleCode={() => setIsCode((v) => !v)}
        onSendFiles={sendFiles}
      />
      <ForwardDialog message={forwarding} onClose={() => setForwarding(null)} />
    </div>
  );
}
