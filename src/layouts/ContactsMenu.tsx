import { RefreshButton } from "@/features/connect/RefreshButton";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { Keyboard, Phone, QrCode, ScanLine, Video, X } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { useToast } from "@/components/ui/Toast";
import { useDismiss } from "@/hooks/useDismiss";
import { useOnline } from "@/hooks/useOnline";
import { db } from "@/services/storage/db";
import { startCall } from "@/services/calls/calls";
import type { ConnectMode } from "@/features/connect/ConnectPanel";
import { cn } from "@/utils/cn";
import { chatName } from "@/utils/chatName";

const actions: { mode: ConnectMode; icon: typeof QrCode; label: string }[] = [
  { mode: "show", icon: QrCode, label: "My QR" },
  { mode: "scan", icon: ScanLine, label: "Scan" },
  { mode: "enter", icon: Keyboard, label: "Enter code" },
];

/** Connecting and reaching contacts, from whichever screen you are on. */
export function ContactsMenu({ className, children }: { className: string; children: React.ReactNode }) {
  const navigate = useNavigate();
  const { show } = useToast();
  const [open, setOpen] = useState(false);
  const panel = useDismiss<HTMLDivElement>(open, () => setOpen(false));
  const online = useOnline();
  const contacts = useLiveQuery(async () => {
    const saved = await db.contacts.toArray();
    const chats = await db.conversations.bulkGet(saved.map((c) => c.conversationId));
    return chats.filter((c) => c !== undefined).filter((c) => !c.hidden);
  }, [], []);
  const sorted = [...contacts].sort((a, b) => Number(online.has(b.id)) - Number(online.has(a.id)) || chatName(a).localeCompare(chatName(b)));

  const go = (path: string, state?: unknown) => {
    setOpen(false);
    navigate(path, { state });
  };
  const call = async (id: string, kind: "video" | "audio") => {
    setOpen(false);
    const error = await startCall(id, kind);
    if (error) show(error, "danger");
  };

  return (
    <>
      <button aria-label="Connect and contacts" title="Connect and contacts" className={className} onClick={() => setOpen(true)}>
        {children}
      </button>
      {open && (
        <div className="fixed inset-0 z-[90] flex items-end justify-center bg-[var(--color-overlay)] sm:items-center">
          <div ref={panel} role="dialog" aria-label="Connect and contacts" className="flex max-h-[85dvh] w-full max-w-sm flex-col rounded-t-2xl border border-border-strong bg-surface-2 shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between px-4 py-3">
              <p className="text-sm font-semibold text-text-primary">Connect</p>
              <button aria-label="Close" className="rounded-full p-1.5 text-text-secondary hover:bg-surface-3" onClick={() => setOpen(false)}>
                <X className="size-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2 px-4">
              {actions.map((a) => (
                <button key={a.mode} onClick={() => go("/chats/new", { mode: a.mode })} className="flex flex-col items-center gap-1.5 rounded-xl bg-surface py-3 text-xs font-medium text-text-primary hover:bg-surface-3">
                  <a.icon className="size-5 text-accent" />
                  {a.label}
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between px-4 pt-3">
              <p className="text-xs font-medium uppercase tracking-wide text-text-tertiary">Contacts</p>
              <RefreshButton />
            </div>
            <div className="min-h-0 overflow-y-auto pb-3">
              {sorted.length === 0 && <p className="px-4 py-2 text-[13px] text-text-secondary">People you connect with appear here.</p>}
              {sorted.map((c) => (
                <div key={c.id} className="flex items-center gap-1 px-2">
                  <button onClick={() => go(`/chats/${c.id}`)} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-surface-3">
                    <Avatar name={chatName(c)} src={c.peerAvatarDataUrl} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-text-primary">{chatName(c)}</span>
                      <span className={cn("block text-xs", online.has(c.id) ? "text-success" : "text-text-tertiary")}>
                        {online.has(c.id) ? "online" : "offline"}
                      </span>
                    </span>
                  </button>
                  {(["video", "audio"] as const).map((kind) => (
                    <button key={kind} aria-label={`${kind === "video" ? "Video" : "Voice"} call ${chatName(c)}`} disabled={!online.has(c.id)} onClick={() => call(c.id, kind)} className="rounded-full p-2 text-text-secondary hover:bg-surface-3 disabled:opacity-30">
                      {kind === "video" ? <Video className="size-5" /> : <Phone className="size-5" />}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
