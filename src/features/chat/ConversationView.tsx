import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { Search, X, Upload } from "lucide-react";
import { db } from "@/services/storage/db";
import { useToast } from "@/components/ui/Toast";
import { ChatHeader } from "@/features/chat/components/ChatHeader";
import { MessageBubble } from "@/features/chat/components/MessageBubble";
import { Composer } from "@/features/chat/components/Composer";
import { ReportDialog } from "@/features/chat/components/ReportDialog";
import { AddContactBar } from "@/features/chat/components/AddContactBar";
import { getPref } from "@/utils/preferences";
import { ContactStatus } from "@/features/chat/components/ContactStatus";
import { startCall } from "@/services/calls/calls";
import { SendPreview } from "@/features/chat/components/SendPreview";
import { flushChanges, sendReadReceipts } from "@/services/contacts/session";
import { ChatInviteDialog } from "@/features/connect/ChatInviteDialog";
import { GroupView } from "@/features/social/GroupView";
import { PeoplePicker } from "@/features/social/PeoplePicker";
import { introduce } from "@/services/social/groups";
import { ForwardDialog } from "@/features/chat/components/ForwardDialog";
import { Dialog } from "@/components/ui/Dialog";
import { Button } from "@/components/ui/Button";
import { chatName } from "@/utils/chatName";
import type { MessageRecord } from "@/services/storage/db";
import { openInvite } from "@/features/connect/openInvite";
import { inviteLink } from "@/features/connect/invite";
import { dayLabel } from "@/utils/chatTime";
import { EmptyState } from "@/components/ui/EmptyState";
import { IconButton } from "@/components/ui/IconButton";
import { getConnection, onConnectionsChange } from "@/services/webrtc/activeConnections";
import { removeContact } from "@/services/contacts/contacts";
import { MAX_FILE_BYTES, safeName } from "@/services/webrtc/fileTransfer";
import type { ConnectionState } from "@/services/connection/connectionState";

function draftKey(conversationId: string) {
  return `telepathy:draft:${conversationId}`;
}

/** Remounts per chat, so drafts and reply state never carry across. */
export function ConversationView() {
  const { id = "" } = useParams();
  const { state, key } = useLocation();
  return <Conversation key={state?.files ? `${id}:${key}` : id} id={id} />;
}

function Conversation({ id }: { id: string }) {
  const navigate = useNavigate();
  const { show } = useToast();

  const conversation = useLiveQuery(async () => (await db.conversations.get(id)) ?? null, [id]);
  const messages = useLiveQuery(() => db.messages.where("conversationId").equals(id).sortBy("createdAt"), [id], []);
  const contactId = useLiveQuery(async () => (await db.contacts.where("conversationId").equals(id).first())?.id, [id]);
  const isContact = useLiveQuery(async () => (await db.contacts.where("conversationId").equals(id).count()) > 0, [id]);
  // Keep the newest message in view.
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages?.length]);

  // Anything on screen has been read.
  useEffect(() => {
    const markRead = () => {
      if (document.hidden) return;
      db.messages
        .where("conversationId")
        .equals(id)
        .filter((m) => m.unread === true)
        .modify({ unread: false })
        .then(() => {
          const service = getConnection(id);
          if (service?.state === "connected") sendReadReceipts(id, service);
        });
    };
    markRead();
    document.addEventListener("visibilitychange", markRead);
    return () => document.removeEventListener("visibilitychange", markRead);
  }, [id, messages?.length]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [forwarding, setForwarding] = useState<MessageRecord | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [connectHere, setConnectHere] = useState(false);
  const [introducing, setIntroducing] = useState(false);
  const closeConnectHere = useCallback(() => setConnectHere(false), []);

  // Bumped when a contact reconnects, so the new connection is picked up.
  const [connectionVersion, setConnectionVersion] = useState(0);
  useEffect(() => onConnectionsChange(() => setConnectionVersion((v) => v + 1)), []);
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const off = getConnection(id)?.onTyping(() => {
      setTyping(true);
      clearTimeout(timer);
      timer = setTimeout(() => setTyping(false), 3500);
    });
    return () => {
      off?.();
      clearTimeout(timer);
      setTyping(false);
    };
  }, [id, connectionVersion]);


  const [value, setValue] = useState(() => localStorage.getItem(draftKey(id)) ?? "");
  const [replyToId, setReplyToId] = useState<string | null>(null);
  const [isCode, setIsCode] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [reportOpen, setReportOpen] = useState(false);
  const [liveState, setLiveState] = useState<ConnectionState | null>(null);
  const [progress, setProgress] = useState<Record<string, number>>({});
  // Files waiting in the preview; they can also arrive by being dropped on the chat list.
  const location = useLocation();
  const [staged, setStaged] = useState<File[]>(() => (location.state as { files?: File[] } | null)?.files ?? []);
  const [dragDepth, setDragDepth] = useState(0);

  useEffect(() => {
    localStorage.setItem(draftKey(id), value);
  }, [id, value]);

  useEffect(() => {
    const service = getConnection(id);
    if (!service) {
      setLiveState(null);
      return;
    }
    setLiveState(service.state);
    const unsubState = service.onStateChange(setLiveState);
    return () => {
      unsubState();
    };
  }, [id, connectionVersion]);

  const replyToMessage = messages?.find((m) => m.id === replyToId);
  const messageById = useMemo(() => new Map((messages ?? []).map((m) => [m.id, m])), [messages]);
  const visibleMessages = query
    ? (messages ?? []).filter((m) => m.text.toLowerCase().includes(query.toLowerCase()))
    : messages ?? [];

  if (conversation === undefined) return null;
  if (conversation?.group) return <GroupView group={conversation.group} />;
  if (conversation === null) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center px-5">
        <EmptyState title="Conversation not found" description="This conversation may have been deleted." />
      </div>
    );
  }

  const call = async (kind: "video" | "audio") => {
    const error = await startCall(id, kind);
    if (error) show(error, "danger");
  };

  const sendText = async (text: string, code = false, replyTo?: string) => {
    const messageId = crypto.randomUUID();
    await db.messages.add({
      id: messageId,
      conversationId: id,
      sender: "me",
      text,
      isCode: code,
      replyToId: replyTo,
      reactions: [],
      createdAt: Date.now(),
      status: "sending",
    });
    const sent = getConnection(id)?.sendChat(messageId, text, code) ?? false;
    // Never downgrade: the receipt can land before this write does.
    await db.messages
      .where("id")
      .equals(messageId)
      .modify((m) => {
        if (m.status === "sending") m.status = sent ? "sent" : isContact ? "queued" : "failed";
      });
  };

  const send = async () => {
    const text = value.trim();
    if (!text) return;
    if (editingId) {
      await db.messages.where("id").equals(editingId).modify((m) => {
        if (m.deleted || m.text === text) return;
        m.text = text;
        m.edited = true;
        m.sync = true;
      });
      shareChanges();
      cancelEdit();
      return;
    }
    await sendText(text, isCode, replyToId ?? undefined);
    setValue("");
    setReplyToId(null);
    setIsCode(false);
    localStorage.removeItem(draftKey(id));
  };

  const startEdit = (messageId: string) => {
    setEditingId(messageId);
    setReplyToId(null);
    setValue(messageById.get(messageId)?.text ?? "");
  };
  const cancelEdit = () => {
    setEditingId(null);
    setValue("");
  };
  const toggleStar = (messageId: string) => db.messages.update(messageId, { starred: !messageById.get(messageId)?.starred });
  const toggle = (key: "pinned" | "muted" | "archived") => db.conversations
      .where("id")
      .equals(id)
      .modify((c) => {
        c[key] = !c[key];
      });

  const sendFiles = async (list: File[], voice = false) => {
    for (const file of list) {
      const live = getConnection(id);
      const service = live?.state === "connected" ? live : undefined;
      if (!service && !isContact) return;
      const name = safeName(file.name);
      if (file.size > MAX_FILE_BYTES) {
        show(`${name} is over the 500 MB limit`, "warning");
        continue;
      }
      const messageId = crypto.randomUUID();
      const mime = file.type || "application/octet-stream";
      try {
        await db.messages.add({
          id: messageId,
          conversationId: id,
          sender: "me",
          text: voice ? "Voice message" : name,
          reactions: [],
          createdAt: Date.now(),
          status: service ? "sending" : "queued",
          attachment: { name, mime, size: file.size, voice, blob: file },
        });
        if (!service) continue;
        await service.sendFile({ id: messageId, name, mime, voice, blob: file }, (p) =>
          setProgress((prev) => ({ ...prev, [messageId]: p })),
        );
        await db.messages
          .where("id")
          .equals(messageId)
          .modify((m) => {
            if (m.status === "sending") m.status = "sent";
          });
      } catch {
        await db.messages.update(messageId, { status: isContact ? "queued" : "failed" });
        show(isContact ? `${name} will send when they reconnect` : `Couldn't send ${name}`, "warning");
      }
    }
  };

  const canSendFiles = liveState === "connected" || isContact;
  const stage = (list: File[]) => {
    if (!list.length) return;
    if (!canSendFiles) show("Connect with them first to send files", "warning");
    else setStaged((prev) => [...prev, ...list]);
  };
  const hasFiles = (e: React.DragEvent) => e.dataTransfer.types.includes("Files");

  const shareChanges = () => {
    const service = getConnection(id);
    if (service?.state === "connected") flushChanges(id, service);
  };
  const react = async (messageId: string, emoji: string) => {
    const msg = messageById.get(messageId);
    if (!msg) return;
    // One reaction each; tapping it again takes it back.
    await db.messages.update(messageId, { reactions: msg.reactions.includes(emoji) ? [] : [emoji], sync: true });
    shareChanges();
  };

  const deleteForAll = async (messageId: string) => {
    await db.messages.where("id").equals(messageId).modify((m) => {
      m.deleted = true;
      m.sync = true;
      m.text = "This message was deleted";
      m.reactions = [];
      delete m.status;
      delete m.attachment;
      delete m.peerReaction;
    });
    shareChanges();
  };

  const shareInvite = () => sendText(`Chat with me on Telepathy: ${inviteLink(openInvite())}`);

  const deleteMessage = async (messageId: string) => {
    await db.messages.delete(messageId);
  };

  const toggleSave = async () => {
    await db.conversations.update(id, { savedAt: conversation.savedAt ? undefined : Date.now() });
    show(conversation.savedAt ? "Removed from saved" : "Conversation saved", "success");
  };

  const exportConversation = () => {
    const lines = (messages ?? []).map(
      (m) =>
        `[${new Date(m.createdAt).toLocaleString()}] ${m.sender === "me" ? "You" : conversation.peerNickname}: ${m.attachment ? `[attachment] ${m.attachment.name}` : m.text}`,
    );
    const blob = new Blob([lines.join("\n")], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `telepathy-conversation-${id}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    show("Conversation exported", "success");
  };

  const deleteConversation = async () => {
    await removeContact(id);
    await db.messages.where("conversationId").equals(id).delete();
    await db.conversations.delete(id);
    localStorage.removeItem(draftKey(id));
    show("Conversation deleted", "success");
    navigate("/chats");
  };

  const block = async () => {
    // A contact is blocked by device id; anyone else only by name.
    if (!(await removeContact(id, true))) {
      await db.blockedUsers.add({
        id: crypto.randomUUID(),
        nickname: conversation.peerNickname,
        reason: "Blocked from conversation",
        blockedAt: Date.now(),
      });
    }
    show(`${conversation.peerNickname} blocked`, "success");
    navigate("/chats");
  };

  const submitReport = async (category: string, details: string) => {
    await db.reports.add({
      id: crypto.randomUUID(),
      conversationId: id,
      peerNickname: conversation.peerNickname,
      category,
      details: details || undefined,
      createdAt: Date.now(),
    });
    setReportOpen(false);
    show("Report submitted", "success");
  };

  return (
    <div
      className="relative flex h-full min-h-0 flex-col"
      onDragEnter={(e) => hasFiles(e) && setDragDepth((d) => d + 1)}
      onDragLeave={(e) => hasFiles(e) && setDragDepth((d) => Math.max(0, d - 1))}
      onDragOver={(e) => hasFiles(e) && e.preventDefault()}
      onDrop={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setDragDepth(0);
        stage(Array.from(e.dataTransfer.files));
      }}
    >
      {dragDepth > 0 && (
        <div className="pointer-events-none absolute inset-2 z-50 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-accent bg-bg/90">
          <Upload className="size-10 text-accent" />
          <p className="text-base font-semibold text-text-primary">
            {canSendFiles ? `Drop to send to ${chatName(conversation)}` : "Connect first to send files"}
          </p>
        </div>
      )}
      {staged.length > 0 && canSendFiles && (
        <SendPreview
          files={staged}
          peerName={chatName(conversation)}
          onChange={setStaged}
          onSend={async (files, caption) => {
            setStaged([]);
            await sendFiles(files);
            if (caption) await sendText(caption);
          }}
        />
      )}
      <ChatHeader
        nickname={chatName(conversation)}
        avatarDataUrl={conversation.peerAvatarDataUrl}
        sharedInterests={conversation.sharedInterests}
        connectionState={liveState ?? "closed"}
        typing={typing}
        saved={!!conversation.savedAt}
        onToggleSave={toggleSave}
        onExport={exportConversation}
        onDelete={deleteConversation}
        onBlock={block}
        onReport={() => setReportOpen(true)}
        onSearchToggle={() => setSearchOpen((v) => !v)}
        onStartVideoCall={() => call("video")}
        onStartAudioCall={() => call("audio")}
        callsDisabled={liveState !== "connected"}
        backTo="/chats"
        onIntroduce={isContact ? () => setIntroducing(true) : undefined}
        refreshId={isContact ? id : undefined}
        onConnectHere={() => setConnectHere(true)}
        onRename={() => setRenaming(chatName(conversation))}
        onTogglePin={() => toggle("pinned")}
        onToggleMute={() => toggle("muted")}
        onToggleArchive={() => toggle("archived")}
        pinned={conversation.pinned}
        muted={conversation.muted}
        archived={conversation.archived}
      />

      <ContactStatus conversationId={id} connected={liveState === "connected"} />
      {isContact === false && <AddContactBar conversationId={id} connected={liveState === "connected"} onConnectHere={() => setConnectHere(true)} />}

      {searchOpen && (
        <div className="flex items-center gap-2 border-b border-border bg-surface-2 px-4 py-2">
          <Search className="size-4 text-text-tertiary" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search this conversation…"
            className="flex-1 bg-transparent text-sm text-text-primary placeholder:text-text-tertiary outline-none"
          />
          <IconButton
            label="Close search"
            variant="ghost"
            size="sm"
            onClick={() => {
              setSearchOpen(false);
              setQuery("");
            }}
          >
            <X />
          </IconButton>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto chat-wallpaper px-3 py-2 sm:px-6">
        {visibleMessages.length === 0 ? (
          <EmptyState title={query ? "No matches" : "No messages yet"} />
        ) : (
          visibleMessages.map((m, i) => {
            const previous = visibleMessages[i - 1];
            const newDay = !previous || dayLabel(previous.createdAt) !== dayLabel(m.createdAt);
            return (
              <Fragment key={m.id}>
                {newDay && (
                  <p className="mx-auto my-3 w-fit rounded-lg bg-surface-2 px-3 py-1 text-[11px] font-medium text-text-secondary">
                    {dayLabel(m.createdAt)}
                  </p>
                )}
                <MessageBubble
                  message={m}
                  first={newDay || previous.sender !== m.sender}
                  progress={progress[m.id]}
                  replyToMessage={m.replyToId ? messageById.get(m.replyToId) : undefined}
                  onReply={setReplyToId}
                  onDelete={deleteMessage}
                  onReact={react}
                  onDeleteForAll={deleteForAll}
                  onEdit={startEdit}
                  onForward={(messageId) => setForwarding(messageById.get(messageId) ?? null)}
                  onStar={toggleStar}
                />
              </Fragment>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      <Composer
        value={value}
        onChange={(next) => {
          setValue(next);
          if (next && getPref("typing", "on") === "on") getConnection(id)?.sendTyping();
        }}
        onSend={send}
        replyTo={replyToMessage}
        onShareInvite={shareInvite}
        editing={editingId !== null}
        onCancelEdit={cancelEdit}
        onCancelReply={() => setReplyToId(null)}
        isCode={isCode}
        onToggleCode={() => setIsCode((v) => !v)}
        onSendFiles={canSendFiles ? (files, voice) => (voice ? sendFiles(files, true) : stage(files)) : undefined}
      />

      <ChatInviteDialog open={connectHere} conversationId={id} name={chatName(conversation)} onClose={closeConnectHere} />
      <Dialog open={introducing} onClose={() => setIntroducing(false)} title={`Introduce ${chatName(conversation)} to…`} description="Both need to be online, and both must accept.">
        {introducing && (
          <PeoplePicker
            exclude={contactId}
            onPick={async (other) => {
              const mine = await db.contacts.where("conversationId").equals(id).first();
              const error = mine && (await introduce(mine, other));
              show(error || "Introduction sent", error ? "warning" : "success");
              setIntroducing(false);
            }}
          />
        )}
      </Dialog>
      <ForwardDialog message={forwarding} onClose={() => setForwarding(null)} />
      <Dialog open={renaming !== null} onClose={() => setRenaming(null)} title="Rename chat" description="Only you see this name.">
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            db.conversations.update(id, { alias: renaming?.trim() || undefined });
            setRenaming(null);
          }}
        >
          <input autoFocus value={renaming ?? ""} maxLength={40} onChange={(e) => setRenaming(e.target.value)} placeholder={conversation.peerNickname} aria-label="Chat name" className="w-full rounded-[var(--radius-md)] border border-border-strong bg-surface px-3 py-2 text-sm text-text-primary outline-none focus:border-accent" />
          <div className="flex justify-end">
            <Button type="submit" size="sm">
              Save
            </Button>
          </div>
        </form>
      </Dialog>

      <ReportDialog
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        onSubmit={submitReport}
        nickname={conversation.peerNickname}
      />
    </div>
  );
}
