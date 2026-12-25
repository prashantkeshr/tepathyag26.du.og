import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { QrCode } from "@/features/connect/QrCode";
import { inviteLink, readInvite } from "@/features/connect/invite";
import { formatCode } from "@/services/signaling/crypto";
import { acceptIntro, joinGroup } from "@/services/social/groups";
import { useDismiss } from "@/hooks/useDismiss";
import { Check, CheckCheck, Clock, AlertCircle, ChevronDown, Phone, Video, Star } from "lucide-react";
import { AttachmentView } from "./AttachmentView";
import { cn } from "@/utils/cn";
import { linkify } from "@/utils/linkify";
import { clockTime, duration } from "@/utils/chatTime";
import type { MessageRecord } from "@/services/storage/db";

const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

export function MessageBubble({
  message,
  replyToMessage,
  onReply,
  onDelete,
  onDeleteForAll,
  onEdit,
  onForward,
  onStar,
  onReact,
  progress,
  first = true,
}: {
  message: MessageRecord;
  progress?: number;
  replyToMessage?: MessageRecord;
  onReply: (id: string) => void;
  onDelete: (id: string) => void;
  /** Absent in groups. */
  onReact?: (id: string, emoji: string) => void;
  /** Absent where there is nobody to delete it for. */
  onDeleteForAll?: (id: string) => void;
  onEdit?: (id: string) => void;
  onForward?: (id: string) => void;
  onStar?: (id: string) => void;
  /** First of a run from the same person: gets the pointed corner. */
  first?: boolean;
}) {
  const [menu, setMenu] = useState(false);
  const isMe = message.sender === "me";
  const act = (fn: () => void) => () => {
    fn();
    setMenu(false);
  };
  const call = message.call;
  const ref = useDismiss<HTMLDivElement>(menu, () => setMenu(false));
  const invite = !message.isCode && !message.attachment && message.text.includes("#join=") ? readInvite(message.text) : null;
  const reactions = [...message.reactions, ...(message.peerReaction ? [message.peerReaction] : [])];

  return (
    <div className={cn("group flex", isMe ? "justify-end" : "justify-start", first ? "mt-2" : "mt-0.5")}>
      <div ref={ref} className="relative max-w-[85%] sm:max-w-[65%]" onDoubleClick={() => !message.deleted && onReply(message.id)}>
        <div
          className={cn(
            "rounded-[10px] px-2.5 py-1.5 text-sm text-text-primary shadow-sm",
            isMe ? "bg-[color-mix(in_srgb,var(--color-accent)_30%,var(--color-surface))]" : "bg-surface-2",
            first && (isMe ? "rounded-tr-none" : "rounded-tl-none"),
          )}
        >
          {replyToMessage && (
            <div className="mb-1 rounded-md border-l-4 border-accent bg-black/15 px-2 py-1 text-xs text-text-secondary">
              <p className="font-medium text-accent">{replyToMessage.sender === "me" ? "You" : "Them"}</p>
              <p className="line-clamp-2">{replyToMessage.attachment?.name ?? replyToMessage.text}</p>
            </div>
          )}

          {message.deleted ? (
            <span className="italic text-text-tertiary">{message.text}</span>
          ) : message.intro ? (
            <Offer title={message.text} done={message.intro.accepted} doneText="You're connected" action="Accept" note="Only accept if you trust both of you. Compare safety codes to be sure." onAccept={() => acceptIntro(message)} />
          ) : message.groupInvite ? (
            <Offer title={message.text} done={message.groupInvite.accepted} doneText="You joined" action="Join group" note={`With ${message.groupInvite.group.members.map((m) => m.name).join(", ")}. You'll connect to them directly.`} onAccept={() => joinGroup(message)} />
          ) : invite ? (
            <InviteCard code={invite} mine={isMe} />
          ) : call ? (
            <div className="flex items-center gap-3 py-1 pr-6">
              <span className={cn("rounded-full bg-black/20 p-2", call.outcome !== "answered" && "text-danger")}>
                {call.video ? <Video className="size-4" /> : <Phone className="size-4" />}
              </span>
              <div>
                <p className="font-medium">{message.text}</p>
                <p className="text-xs text-text-secondary">
                  {call.outcome === "answered" ? duration(call.seconds) : call.outcome === "missed" ? (isMe ? "No answer" : "Missed") : "Declined"}
                </p>
              </div>
            </div>
          ) : message.attachment ? (
            <AttachmentView attachment={message.attachment} />
          ) : message.isCode ? (
            <pre className="whitespace-pre-wrap break-words font-mono text-[13px]">{message.text}</pre>
          ) : (
            <span className="whitespace-pre-wrap break-words">{linkify(message.text)}</span>
          )}

          <span className="float-right ml-2 mt-1.5 flex items-center gap-1 text-[10px] leading-none text-text-secondary">
            {message.starred && <Star className="size-3 fill-current" aria-label="Starred" />}
            {message.edited && !message.deleted && <span>edited</span>}
            {clockTime(message.createdAt)}
            {isMe && !call && <DeliveryStatus status={message.status} progress={progress} />}
          </span>
        </div>

        {!call && (
          <button
            aria-label="Message options"
            onClick={() => setMenu((v) => !v)}
            className="absolute right-1 top-1 rounded-full bg-black/30 p-0.5 text-white opacity-60 sm:opacity-0 sm:group-hover:opacity-100"
          >
            <ChevronDown className="size-3.5" />
          </button>
        )}

        {menu && (
          <div className={cn("absolute top-7 z-20 w-56 rounded-[var(--radius-md)] border border-border-strong bg-surface-2 py-1 shadow-xl", isMe ? "right-0" : "left-0")}>
            {!message.deleted && onReact && (
            <div className="flex justify-between border-b border-border px-2 pb-1">
              {QUICK_REACTIONS.map((emoji) => (
                <button key={emoji} onClick={act(() => onReact!(message.id, emoji))} className="rounded p-1 text-lg hover:bg-surface-3">
                  {emoji}
                </button>
              ))}
            </div>
            )}
            {!message.deleted && <MenuItem onClick={act(() => onReply(message.id))}>Reply</MenuItem>}
            {!message.deleted && !message.attachment && <MenuItem onClick={act(() => navigator.clipboard.writeText(message.text))}>Copy</MenuItem>}
            {!message.deleted && isMe && !message.attachment && onEdit && <MenuItem onClick={act(() => onEdit(message.id))}>Edit</MenuItem>}
            {!message.deleted && onForward && <MenuItem onClick={act(() => onForward(message.id))}>Forward</MenuItem>}
            {!message.deleted && onStar && <MenuItem onClick={act(() => onStar(message.id))}>{message.starred ? "Unstar" : "Star"}</MenuItem>}
            {!message.deleted && isMe && onDeleteForAll && <MenuItem onClick={act(() => onDeleteForAll(message.id))}>Delete for everyone</MenuItem>}
            <MenuItem onClick={act(() => onDelete(message.id))}>Delete for me</MenuItem>
          </div>
        )}

        {reactions.length > 0 && (
          <div className={cn("relative -mt-1.5 flex", isMe ? "justify-end pr-2" : "justify-start pl-2")}>
            <span className="rounded-full border border-border bg-surface px-1.5 py-0.5 text-xs">{reactions.join("")}</span>
          </div>
        )}
      </div>
    </div>
  );
}

/** An invite in a chat: one tap to connect, or a QR to show someone else. */
function InviteCard({ code, mine }: { code: string; mine: boolean }) {
  const navigate = useNavigate();
  return (
    <div className="space-y-2 py-1 text-center">
      <p className="font-medium">Telepathy invite</p>
      <QrCode value={inviteLink(code)} />
      <p className="font-mono tracking-widest">{formatCode(code)}</p>
      {mine ? (
        <p className="text-xs text-text-secondary">Works once, for 30 minutes, while Telepathy is open.</p>
      ) : (
        <button className="w-full rounded-full bg-accent px-4 py-2 text-sm font-semibold text-text-on-accent" onClick={() => navigate("/chats/new", { state: { invite: code } })}>
          Connect
        </button>
      )}
    </div>
  );
}

function Offer({ title, note, action, done, doneText, onAccept }: { title: string; note: string; action: string; done?: boolean; doneText: string; onAccept: () => void }) {
  return (
    <div className="space-y-2 py-1">
      <p className="font-medium">{title}</p>
      {done ? (
        <p className="text-xs text-success">{doneText}</p>
      ) : (
        <>
          <p className="max-w-60 text-xs text-text-secondary">{note}</p>
          <button className="w-full rounded-full bg-accent px-4 py-2 text-sm font-semibold text-text-on-accent" onClick={onAccept}>
            {action}
          </button>
        </>
      )}
    </div>
  );
}

function MenuItem({ onClick, children }: { onClick: () => void; children: string }) {
  return (
    <button onClick={onClick} className="block w-full px-4 py-2 text-left text-sm text-text-primary hover:bg-surface-3">
      {children}
    </button>
  );
}

function DeliveryStatus({ status, progress }: { status: MessageRecord["status"]; progress?: number }) {
  if (!status) return null;
  const label = { queued: "Waiting for them to connect", sending: "Sending", sent: "Sent", delivered: "Delivered", read: "Read", failed: "Not sent" }[status];
  const Icon = { queued: Clock, sending: Clock, sent: Check, delivered: CheckCheck, read: CheckCheck, failed: AlertCircle }[status];
  return (
    <span className={cn("flex items-center gap-1", status === "failed" && "text-danger", status === "read" && "text-accent")} title={label}>
      <Icon className="size-3.5" aria-label={label} />
      {status === "sending" && progress !== undefined && `${Math.round(progress * 100)}%`}
      {status === "failed" && label}
    </span>
  );
}
