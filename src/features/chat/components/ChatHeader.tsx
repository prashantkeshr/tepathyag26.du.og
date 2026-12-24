import { useState } from "react";
import { ArrowLeft, Bookmark, BookmarkCheck, Download, Trash2, ShieldAlert, ShieldX, Search, Video, Phone, MoreVertical } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Avatar } from "@/components/ui/Avatar";
import { IconButton } from "@/components/ui/IconButton";
import { Badge } from "@/components/ui/Badge";
import type { ConnectionState } from "@/services/connection/connectionState";
import { connectionStateLabels } from "@/services/connection/connectionState";

const connectionTone: Record<ConnectionState, "success" | "warning" | "danger" | "neutral" | "accent"> = {
  idle: "neutral",
  searching: "warning",
  matched: "accent",
  connecting: "warning",
  negotiating: "warning",
  connected: "success",
  degraded: "warning",
  reconnecting: "warning",
  failed: "danger",
  fallback: "warning",
  closed: "neutral",
};

export function ChatHeader({
  nickname,
  avatarDataUrl,
  sharedInterests,
  connectionState,
  saved,
  onToggleSave,
  onExport,
  onDelete,
  onBlock,
  onReport,
  onSearchToggle,
  onStartVideoCall,
  onStartAudioCall,
  callsDisabled,
  backTo,
}: {
  nickname: string;
  avatarDataUrl?: string;
  sharedInterests: string[];
  connectionState: ConnectionState;
  saved?: boolean;
  onToggleSave?: () => void;
  onExport?: () => void;
  onDelete?: () => void;
  onBlock?: () => void;
  onReport?: () => void;
  onSearchToggle?: () => void;
  onStartVideoCall?: () => void;
  onStartAudioCall?: () => void;
  callsDisabled?: boolean;
  backTo: string;
}) {
  const navigate = useNavigate();
  const [confirmDelete, setConfirmDelete] = useState(false);
  // On narrow screens everything but the call buttons folds into a menu row.
  const [more, setMore] = useState(false);

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-border bg-bg-elevated px-3 py-3 sm:gap-3 sm:px-4">
      <IconButton label="Back" variant="ghost" onClick={() => navigate(backTo)}>
        <ArrowLeft />
      </IconButton>
      <Avatar name={nickname} src={avatarDataUrl} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-text-primary">{nickname}</p>
        <div className="flex items-center gap-1.5">
          <Badge tone={connectionTone[connectionState]}>{connectionStateLabels[connectionState]}</Badge>
          {sharedInterests.slice(0, 2).map((i) => (
            <Badge key={i} tone="neutral">{i}</Badge>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-0.5">
        {onStartAudioCall && (
          <IconButton label="Start voice call" variant="ghost" disabled={callsDisabled} className="disabled:opacity-40" onClick={onStartAudioCall}>
            <Phone />
          </IconButton>
        )}
        {onStartVideoCall && (
          <IconButton label="Start video call" variant="ghost" disabled={callsDisabled} className="disabled:opacity-40" onClick={onStartVideoCall}>
            <Video />
          </IconButton>
        )}
        <IconButton label="More actions" variant="ghost" className="sm:hidden" active={more} onClick={() => setMore((v) => !v)}>
          <MoreVertical />
        </IconButton>
      </div>
      <div className={`${more ? "flex" : "hidden"} w-full justify-end gap-0.5 sm:flex sm:w-auto`}>
        {onSearchToggle && (
          <IconButton label="Search in conversation" variant="ghost" onClick={onSearchToggle}>
            <Search />
          </IconButton>
        )}
        {onToggleSave && (
          <IconButton label={saved ? "Saved" : "Save conversation"} variant="ghost" active={saved} onClick={onToggleSave}>
            {saved ? <BookmarkCheck /> : <Bookmark />}
          </IconButton>
        )}
        {onExport && (
          <IconButton label="Export conversation" variant="ghost" onClick={onExport}>
            <Download />
          </IconButton>
        )}
        {onReport && (
          <IconButton label="Report" variant="ghost" onClick={onReport}>
            <ShieldAlert />
          </IconButton>
        )}
        {onBlock && (
          <IconButton label="Block" variant="danger" onClick={onBlock}>
            <ShieldX />
          </IconButton>
        )}
        {onDelete && (
          <IconButton
            label="Delete conversation"
            variant="danger"
            onClick={() => {
              if (confirmDelete) {
                onDelete();
                setConfirmDelete(false);
              } else {
                setConfirmDelete(true);
                setTimeout(() => setConfirmDelete(false), 2500);
              }
            }}
          >
            <Trash2 />
          </IconButton>
        )}
      </div>
    </div>
  );
}
