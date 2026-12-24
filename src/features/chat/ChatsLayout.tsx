import { useEffect, useState } from "react";
import { useMatch, useNavigate, useOutlet, useParams } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import {
  MessageSquarePlus, Search, Check, CheckCheck, Clock, Camera, Mic, FileText, Phone, Video,
  ArrowUpRight, ArrowDownLeft, Lock,
} from "lucide-react";
import { db, type MessageRecord } from "@/services/storage/db";
import { getConnection, onConnectionsChange } from "@/services/webrtc/activeConnections";
import { Avatar } from "@/components/ui/Avatar";
import { cn } from "@/utils/cn";
import { clockTime, dayLabel } from "@/utils/chatTime";

type Tab = "all" | "unread" | "calls";

const listTime = (ts: number) => (dayLabel(ts) === "Today" ? clockTime(ts) : dayLabel(ts));

function Preview({ m }: { m: MessageRecord | undefined }) {
  if (!m) return <span>No messages yet</span>;
  const Tick = m.sender === "me" && m.status ? (m.status === "delivered" ? CheckCheck : m.status === "sent" ? Check : Clock) : null;
  const a = m.attachment;
  const Kind = m.call ? (m.call.video ? Video : Phone) : !a ? null : a.voice ? Mic : /^(image|video)\//.test(a.mime) ? Camera : FileText;
  return (
    <span className="flex min-w-0 items-center gap-1">
      {Tick && <Tick className="size-3.5 shrink-0" />}
      {Kind && <Kind className="size-3.5 shrink-0" />}
      <span className="truncate">{a ? (a.voice ? "Voice message" : a.name) : m.text}</span>
    </span>
  );
}

/** Chat list beside the open conversation; on phones, one at a time. */
export function ChatsLayout() {
  const navigate = useNavigate();
  const outlet = useOutlet();
  const openId = useParams().id;
  const onList = !!useMatch("/chats");
  const [tab, setTab] = useState<Tab>("all");
  const [query, setQuery] = useState("");

  const data = useLiveQuery(async () => {
    const conversations = await db.conversations.toArray();
    const rows = await Promise.all(
      conversations.map(async (c) => {
        const messages = await db.messages.where("conversationId").equals(c.id).sortBy("createdAt");
        const last = messages.at(-1);
        return {
          ...c,
          last,
          unread: messages.filter((m) => m.unread).length,
          calls: messages.filter((m) => m.call),
          at: last?.createdAt ?? c.startedAt,
        };
      }),
    );
    const calls = rows.flatMap((r) => r.calls.map((m) => ({ ...m, who: r }))).sort((a, b) => b.createdAt - a.createdAt);
    return { rows: rows.sort((a, b) => b.at - a.at), calls };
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

  const q = query.trim().toLowerCase();
  const rows = (data?.rows ?? []).filter((r) => (tab !== "unread" || r.unread > 0) && r.peerNickname.toLowerCase().includes(q));
  const calls = (data?.calls ?? []).filter((c) => c.who.peerNickname.toLowerCase().includes(q));

  return (
    <div className="flex h-full min-h-0">
      <section aria-label="Chat list" className={cn("min-h-0 w-full flex-col border-r border-border lg:flex lg:w-[360px] lg:shrink-0", onList ? "flex" : "hidden")}>
        <div className="flex items-center justify-between px-4 pb-2 pt-4">
          <h1 className="text-xl font-bold text-text-primary">Chats</h1>
          <button aria-label="New chat" title="New chat" className="rounded-full p-2 text-text-secondary hover:bg-surface-2 hover:text-text-primary" onClick={() => navigate("/chats/new")}>
            <MessageSquarePlus className="size-5" />
          </button>
        </div>
        <label className="mx-3 flex items-center gap-2 rounded-full bg-surface-2 px-3 py-2">
          <Search className="size-4 text-text-tertiary" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" aria-label="Search chats" className="min-w-0 flex-1 bg-transparent text-sm text-text-primary outline-none placeholder:text-text-tertiary" />
        </label>
        <div className="flex gap-2 px-3 py-2">
          {(["all", "unread", "calls"] as const).map((t) => (
            <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)} className={cn("rounded-full px-3 py-1 text-xs font-medium capitalize", tab === t ? "bg-accent-muted text-accent" : "bg-surface-2 text-text-secondary")}>
              {t}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {tab === "calls"
            ? calls.map((c) => {
                const Arrow = c.sender === "me" ? ArrowUpRight : ArrowDownLeft;
                return (
                  <button key={c.id} onClick={() => navigate(`/chats/${c.conversationId}`)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-surface-2">
                    <Avatar name={c.who.peerNickname} src={c.who.peerAvatarDataUrl} />
                    <span className="min-w-0 flex-1">
                      <span className={cn("block truncate text-sm font-medium", c.call!.outcome === "answered" ? "text-text-primary" : "text-danger")}>{c.who.peerNickname}</span>
                      <span className="flex items-center gap-1 text-xs text-text-tertiary">
                        <Arrow className={cn("size-3.5", c.call!.outcome === "answered" ? "text-success" : "text-danger")} />
                        {listTime(c.createdAt)}
                      </span>
                    </span>
                    {c.call!.video ? <Video className="size-5 text-accent" /> : <Phone className="size-5 text-accent" />}
                  </button>
                );
              })
            : rows.map((r) => (
                <button
                  key={r.id}
                  onClick={() => navigate(`/chats/${r.id}`)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const files = Array.from(e.dataTransfer.files);
                    // A fresh key remounts the chat even if it is already open.
                    if (files.length) navigate(`/chats/${r.id}`, { state: { files } });
                  }} aria-current={r.id === openId || undefined} className={cn("flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-surface-2", r.id === openId && "bg-surface-2")}>
                  <Avatar name={r.peerNickname} src={r.peerAvatarDataUrl} status={getConnection(r.id)?.state === "connected" ? "online" : undefined} />
                  <span className="min-w-0 flex-1 border-b border-border pb-2.5 -mb-2.5">
                    <span className="flex items-baseline gap-2">
                      <span className="min-w-0 flex-1 truncate text-sm font-medium text-text-primary">{r.peerNickname}</span>
                      <span className={cn("shrink-0 text-[11px]", r.unread ? "font-semibold text-accent" : "text-text-tertiary")}>{listTime(r.at)}</span>
                    </span>
                    <span className="flex items-center gap-2 text-[13px] text-text-tertiary">
                      <span className="min-w-0 flex-1">
                        <Preview m={r.last} />
                      </span>
                      {r.unread > 0 && (
                        <span className="min-w-5 rounded-full bg-accent px-1.5 text-center text-[11px] font-semibold text-text-on-accent">{r.unread}</span>
                      )}
                    </span>
                  </span>
                </button>
              ))}
          {data && (tab === "calls" ? calls : rows).length === 0 && (
            <p className="px-6 py-10 text-center text-sm text-text-tertiary">
              {q ? "No matches" : tab === "calls" ? "No calls yet" : tab === "unread" ? "No unread chats" : "No chats yet. Tap the new chat button to connect with someone."}
            </p>
          )}
        </div>
      </section>

      <div className={cn("min-h-0 min-w-0 flex-1 flex-col overflow-y-auto lg:flex", onList ? "hidden" : "flex")}>
        {outlet ?? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 px-8 text-center">
            <MessageSquarePlus className="size-12 text-text-tertiary" />
            <p className="text-lg font-semibold text-text-primary">Pick a chat, or start one</p>
            <p className="text-sm text-text-secondary">You can also drag files onto a chat in the list.</p>
            <button onClick={() => navigate("/chats/new")} className="rounded-full bg-accent px-4 py-2 text-sm font-medium text-text-on-accent">
              New chat
            </button>
            <p className="mt-4 flex items-center gap-1.5 text-xs text-text-tertiary">
              <Lock className="size-3.5" /> Messages, files and calls go directly between devices, encrypted by WebRTC.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
