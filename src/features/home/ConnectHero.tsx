import { useNavigate } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { QrCode, ScanLine, Keyboard, ChevronRight } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { chatName } from "@/utils/chatName";
import { db } from "@/services/storage/db";
import { NetworkModePicker } from "@/features/connect/NetworkModePicker";
import { RefreshButton } from "@/features/connect/RefreshButton";
import { BackupReminder } from "@/components/BackupReminder";
import type { ConnectMode } from "@/features/connect/ConnectPanel";

const actions: { mode: ConnectMode; icon: typeof QrCode; title: string; text: string }[] = [
  { mode: "show", icon: QrCode, title: "Show my QR", text: "Let them scan you" },
  { mode: "scan", icon: ScanLine, title: "Scan a QR", text: "Use your camera" },
  { mode: "enter", icon: Keyboard, title: "Enter a code", text: "Or paste a link" },
];

/** Connecting is the main thing to do here, so it comes first. */
export function ConnectHero() {
  const navigate = useNavigate();
  const recent = useLiveQuery(
    async () => (await db.conversations.orderBy("startedAt").reverse().filter((c) => !c.hidden).limit(4).toArray()),
    [],
    [],
  );

  return (
    <div className="mb-8 space-y-4">
      <BackupReminder />
      <NetworkModePicker className="rounded-2xl border border-border bg-surface p-4" />
      <div className="grid gap-3 sm:grid-cols-3">
        {actions.map((a) => (
          <button
            key={a.mode}
            onClick={() => navigate("/chats/new", { state: { mode: a.mode } })}
            className="hover-lift flex items-center gap-4 rounded-2xl border border-border bg-surface p-4 text-left sm:flex-col sm:items-start"
          >
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-accent text-text-on-accent">
              <a.icon className="size-6" />
            </span>
            <span>
              <span className="block text-sm font-semibold text-text-primary">{a.title}</span>
              <span className="block text-[13px] text-text-secondary">{a.text}</span>
            </span>
          </button>
        ))}
      </div>

      {recent.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-border bg-surface">
          <div className="flex items-center justify-between border-b border-border px-4 py-1">
            <p className="text-xs font-medium uppercase tracking-wide text-text-tertiary">Recent chats</p>
            <RefreshButton />
          </div>
          {recent.map((c) => (
            <button key={c.id} onClick={() => navigate(`/chats/${c.id}`)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-surface-2">
              <Avatar name={chatName(c)} src={c.peerAvatarDataUrl} size="sm" />
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-text-primary">{chatName(c)}</span>
              <ChevronRight className="size-4 text-text-tertiary" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
