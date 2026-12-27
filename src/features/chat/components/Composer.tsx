import { getPref } from "@/utils/preferences";
import { useRef, useState } from "react";
import { Send, X, Code2, Paperclip, Mic, Trash2, Camera, Smile, Image, FileText, QrCode } from "lucide-react";
import { useDismiss } from "@/hooks/useDismiss";
import { useVoiceRecorder } from "./useVoiceRecorder";
import { cn } from "@/utils/cn";
import { duration } from "@/utils/chatTime";
import type { MessageRecord } from "@/services/storage/db";

const EMOJIS = "😀 😂 🤣 😊 😍 😘 😎 🤔 😅 😇 🙂 😉 😢 😭 😡 😱 🥳 😴 🤗 🙄 👍 👎 👏 🙏 💪 👌 ✌️ 👋 ❤️ 💔 🔥 ✨ 🎉 🎂 💯 ✅ ❌ 🌹 ☕ 🍕".split(" ");

const round = "flex size-11 shrink-0 items-center justify-center rounded-full";
const icon = "flex size-9 shrink-0 items-center justify-center rounded-full text-text-secondary hover:text-text-primary";

export function Composer({
  value,
  onChange,
  onSend,
  replyTo,
  onCancelReply,
  isCode,
  onToggleCode,
  disabled,
  disabledReason,
  onSendFiles,
  onShareInvite,
  editing,
  onCancelEdit,
}: {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  replyTo?: MessageRecord;
  onCancelReply: () => void;
  isCode: boolean;
  onToggleCode: () => void;
  disabled?: boolean;
  disabledReason?: string;
  /** Present only while media can be sent or queued. */
  onSendFiles?: (files: File[], voice?: boolean) => void;
  onShareInvite?: () => void;
  editing?: boolean;
  onCancelEdit?: () => void;
}) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const mediaRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const docRef = useRef<HTMLInputElement>(null);
  const [panel, setPanel] = useState<"emoji" | "attach" | null>(null);
  const root = useDismiss<HTMLDivElement>(panel !== null, () => setPanel(null));
  const recorder = useVoiceRecorder((file) => onSendFiles?.([file], true));
  const showMic = !editing && !!onSendFiles && !value.trim() && !recorder.recording;

  const send = () => {
    if (!value.trim()) return;
    onSend();
    setPanel(null);
  };

  const insert = (emoji: string) => {
    const at = textareaRef.current?.selectionStart ?? value.length;
    onChange(value.slice(0, at) + emoji + value.slice(at));
  };

  const fileInput = (ref: React.RefObject<HTMLInputElement | null>, accept?: string, capture?: "environment") => (
    <input
      ref={ref}
      type="file"
      accept={accept}
      capture={capture}
      multiple={!capture}
      hidden
      onChange={(e) => {
        onSendFiles?.(Array.from(e.target.files ?? []));
        e.target.value = "";
      }}
    />
  );

  const attachItem = (label: string, Icon: typeof Image, onClick: () => void) => (
    <button
      onClick={() => {
        setPanel(null);
        onClick();
      }}
      className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-text-primary hover:bg-surface-3"
    >
      <Icon className="size-4 text-accent" />
      {label}
    </button>
  );

  return (
    <div ref={root} className="relative bg-bg-elevated px-2 py-2 sm:px-3">
      {replyTo && (
        <div className="mb-2 flex items-center justify-between rounded-lg border-l-4 border-accent bg-surface-2 px-3 py-1.5">
          <p className="truncate text-xs text-text-secondary">
            Replying to <span className="text-text-primary">{replyTo.attachment?.name ?? replyTo.text}</span>
          </p>
          <button aria-label="Cancel reply" className={icon} onClick={onCancelReply}>
            <X className="size-4" />
          </button>
        </div>
      )}
      {editing && (
        <div className="mb-2 flex items-center justify-between rounded-lg border-l-4 border-accent bg-surface-2 px-3 py-1.5">
          <p className="text-xs font-medium text-accent">Editing message</p>
          <button aria-label="Cancel editing" className={icon} onClick={onCancelEdit}>
            <X className="size-4" />
          </button>
        </div>
      )}
      {disabled && disabledReason && <p className="mb-2 text-xs text-text-tertiary">{disabledReason}</p>}
      {recorder.error && <p className="mb-2 text-xs text-danger">{recorder.error}</p>}

      {panel === "emoji" && (
        <div className="mb-2 grid max-h-40 grid-cols-8 gap-1 overflow-y-auto rounded-xl bg-surface p-2 sm:grid-cols-10">
          {EMOJIS.map((e) => (
            <button key={e} onClick={() => insert(e)} className="rounded p-1 text-xl hover:bg-surface-3">
              {e}
            </button>
          ))}
        </div>
      )}
      {panel === "attach" && (
        <div className="absolute bottom-full right-3 z-20 w-52 rounded-xl border border-border-strong bg-surface-2 py-1 shadow-xl">
          {onSendFiles && attachItem("Photos & videos", Image, () => mediaRef.current?.click())}
          {onSendFiles && attachItem("Camera", Camera, () => cameraRef.current?.click())}
          {onSendFiles && attachItem("Document", FileText, () => docRef.current?.click())}
          {onShareInvite && attachItem("Send an invite (QR)", QrCode, onShareInvite)}
          {attachItem(isCode ? "Plain message" : "Code block", Code2, onToggleCode)}
        </div>
      )}
      {fileInput(mediaRef, "image/*,video/*")}
      {fileInput(cameraRef, "image/*", "environment")}
      {fileInput(docRef)}

      <div className="flex items-end gap-2">
        {recorder.recording ? (
          <div className="flex min-h-11 flex-1 items-center gap-3 rounded-3xl bg-surface px-2" role="status">
            <button aria-label="Discard recording" className={icon} onClick={recorder.cancel}>
              <Trash2 className="size-5 text-danger" />
            </button>
            <span className="size-2.5 animate-pulse rounded-full bg-danger" />
            <span className="text-sm tabular-nums text-text-primary">{duration(recorder.seconds)}</span>
            <span className="text-xs text-text-tertiary">Recording…</span>
          </div>
        ) : (
          <div className="flex min-h-11 flex-1 items-end gap-0.5 rounded-3xl bg-surface px-1.5 py-1">
            <button aria-label="Emoji" className={icon} onClick={() => setPanel(panel === "emoji" ? null : "emoji")}>
              <Smile className={cn("size-5", panel === "emoji" && "text-accent")} />
            </button>
            <textarea
              ref={textareaRef}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onFocus={() => setPanel((p) => (p === "attach" ? null : p))}
              onPaste={(e) => {
                const files = Array.from(e.clipboardData.files);
                if (!files.length || !onSendFiles) return;
                e.preventDefault();
                onSendFiles(files);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && getPref("enter-sends", "on") === "on") {
                  e.preventDefault();
                  send();
                }
              }}
              disabled={disabled}
              placeholder={isCode ? "Paste code…" : "Message"}
              aria-label="Message"
              rows={1}
              className="max-h-32 min-w-0 flex-1 resize-none self-center bg-transparent px-1 py-1.5 text-sm text-text-primary outline-none placeholder:text-text-tertiary"
              style={{ fontFamily: isCode ? "var(--font-mono)" : undefined }}
            />
            <button aria-label="Attach" className={icon} onClick={() => setPanel(panel === "attach" ? null : "attach")}>
              <Paperclip className={cn("size-5", (panel === "attach" || isCode) && "text-accent")} />
            </button>
          </div>
        )}

        {showMic ? (
          <button aria-label="Record voice message" className={cn(round, "bg-accent text-text-on-accent")} onClick={recorder.start}>
            <Mic className="size-5" />
          </button>
        ) : (
          <button
            aria-label={recorder.recording ? "Send voice message" : "Send"}
            className={cn(round, "bg-accent text-text-on-accent disabled:opacity-50")}
            disabled={!recorder.recording && (disabled || !value.trim())}
            onClick={recorder.recording ? recorder.stop : send}
          >
            <Send className="size-5" />
          </button>
        )}
      </div>
    </div>
  );
}
