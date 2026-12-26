import { useState } from "react";
import { ArrowLeft, MoreVertical, Video, Phone } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { RefreshButton } from "@/features/connect/RefreshButton";
import { useDismiss } from "@/hooks/useDismiss";
import { Avatar } from "@/components/ui/Avatar";
import { cn } from "@/utils/cn";
import type { ConnectionState } from "@/services/connection/connectionState";
import { connectionStateLabels } from "@/services/connection/connectionState";

const button = "flex size-10 shrink-0 items-center justify-center rounded-full text-text-secondary hover:bg-surface-2 hover:text-text-primary disabled:opacity-35";

export function ChatHeader({
  nickname,
  avatarDataUrl,
  sharedInterests,
  connectionState,
  typing,
  saved,
  onToggleSave,
  onExport,
  onDelete,
  onBlock,
  onReport,
  onSearchToggle,
  refreshId,
  onConnectHere,
  onIntroduce,
  onRename,
  onTogglePin,
  onToggleMute,
  onToggleArchive,
  pinned,
  muted,
  archived,
  onStartVideoCall,
  onStartAudioCall,
  callsDisabled,
  backTo,
}: {
  nickname: string;
  avatarDataUrl?: string;
  sharedInterests: string[];
  connectionState: ConnectionState;
  typing?: boolean;
  saved?: boolean;
  onToggleSave?: () => void;
  onExport?: () => void;
  onDelete?: () => void;
  onBlock?: () => void;
  onReport?: () => void;
  onSearchToggle?: () => void;
  onConnectHere?: () => void;
  /** Set for a saved contact, which can be reached again. */
  refreshId?: string;
  onIntroduce?: () => void;
  onRename?: () => void;
  onTogglePin?: () => void;
  onToggleMute?: () => void;
  onToggleArchive?: () => void;
  pinned?: boolean;
  muted?: boolean;
  archived?: boolean;
  onStartVideoCall?: () => void;
  onStartAudioCall?: () => void;
  callsDisabled?: boolean;
  backTo: string;
}) {
  const navigate = useNavigate();
  const [menu, setMenu] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const connected = connectionState === "connected";
  const menuRef = useDismiss<HTMLDivElement>(menu, () => {
    setMenu(false);
    setConfirmDelete(false);
  });

  const status = typing
    ? "typing…"
    : connected
      ? "online"
      : connectionState === "closed"
        ? "offline"
        : connectionStateLabels[connectionState].toLowerCase();

  const item = (label: string, onClick: (() => void) | undefined, danger = false) =>
    onClick && (
      <button
        onClick={() => {
          setMenu(false);
          onClick();
        }}
        className={cn("block w-full px-4 py-2.5 text-left text-sm hover:bg-surface-3", danger ? "text-danger" : "text-text-primary")}
      >
        {label}
      </button>
    );

  return (
    <div ref={menuRef} className="relative flex items-center gap-2 border-b border-border bg-bg-elevated px-2 py-2 sm:px-3">
      <button aria-label="Back" className={cn(button, "lg:hidden")} onClick={() => navigate(backTo)}>
        <ArrowLeft className="size-5" />
      </button>
      <Avatar name={nickname} src={avatarDataUrl} size="md" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-text-primary">{nickname}</p>
        <p className={cn("truncate text-xs", typing || connected ? "text-success" : "text-text-tertiary")}>
          {status}
          {sharedInterests.length > 0 && !typing && <span className="text-text-tertiary"> · {sharedInterests.slice(0, 2).join(", ")}</span>}
        </p>
      </div>
      {refreshId && <RefreshButton conversationId={refreshId} className="size-10" />}
      {onStartVideoCall && (
        <button aria-label="Start video call" className={button} disabled={callsDisabled} onClick={onStartVideoCall}>
          <Video className="size-5" />
        </button>
      )}
      {onStartAudioCall && (
        <button aria-label="Start voice call" className={button} disabled={callsDisabled} onClick={onStartAudioCall}>
          <Phone className="size-5" />
        </button>
      )}
      {(onSearchToggle || onDelete) && (
        <button aria-label="More actions" aria-expanded={menu} className={button} onClick={() => setMenu((v) => !v)}>
          <MoreVertical className="size-5" />
        </button>
      )}
      {menu && (
        <div className="absolute right-2 top-full z-30 max-h-[75dvh] w-60 overflow-y-auto rounded-[var(--radius-md)] border border-border-strong bg-surface-2 py-1 shadow-xl">
          {item("Search", onSearchToggle)}
          {item(saved ? "Remove from saved" : "Save chat", onToggleSave)}
          {item("Rename", onRename)}
          {item(pinned ? "Unpin" : "Pin to top", onTogglePin)}
          {item(muted ? "Unmute" : "Mute", onToggleMute)}
          {item(archived ? "Unarchive" : "Archive", onToggleArchive)}
          <p className="mt-1 border-t border-border px-4 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-text-tertiary">More</p>
          {item("Reconnect with QR or link", onConnectHere)}
          {item("Introduce to a contact", onIntroduce)}
          {item("Connect someone new", () => navigate("/chats/new"))}
          {item("Export chat", onExport)}
          <div className="my-1 border-t border-border" />
          {item("Report", onReport)}
          {item("Block", onBlock, true)}
          {onDelete && (
            <button
              onClick={() => (confirmDelete ? onDelete() : setConfirmDelete(true))}
              className="block w-full px-4 py-2.5 text-left text-sm text-danger hover:bg-surface-3"
            >
              {confirmDelete ? "Tap again to delete" : "Delete chat"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
