import { useEffect, useRef, useState } from "react";
import { FileText, Plus, Send, X } from "lucide-react";
import { MAX_FILE_BYTES } from "@/services/webrtc/fileTransfer";

const PREVIEWABLE = /^(image\/(png|jpeg|gif|webp|avif)|video\/(mp4|webm|ogg|quicktime))$/;

/** Nothing leaves the device until the user has seen it and pressed Send. */
export function SendPreview({
  files,
  peerName,
  onChange,
  onSend,
}: {
  files: File[];
  peerName: string;
  onChange: (files: File[]) => void;
  onSend: (files: File[], caption: string) => void;
}) {
  const [caption, setCaption] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const [urls, setUrls] = useState<(string | null)[]>([]);
  useEffect(() => {
    const next = files.map((f) => (PREVIEWABLE.test(f.type) ? URL.createObjectURL(f) : null));
    setUrls(next);
    return () => next.forEach((u) => u && URL.revokeObjectURL(u));
  }, [files]);
  const sendable = files.filter((f) => f.size <= MAX_FILE_BYTES);

  const submit = () => sendable.length && onSend(sendable, caption.trim());

  return (
    <div
      role="dialog"
      aria-label="Preview before sending"
      className="absolute inset-0 z-40 flex flex-col bg-bg"
      onKeyDown={(e) => e.key === "Escape" && onChange([])}
    >
      <div className="flex items-center gap-3 border-b border-border px-3 py-3">
        <button aria-label="Cancel" className="rounded-full p-2 text-text-secondary hover:bg-surface-2" onClick={() => onChange([])}>
          <X className="size-5" />
        </button>
        <p className="truncate text-sm font-semibold text-text-primary">Send to {peerName}</p>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-2 content-start gap-3 overflow-y-auto p-4 sm:grid-cols-3">
        {files.map((f, i) => (
          <figure key={`${f.name}-${i}`} className="relative overflow-hidden rounded-xl border border-border bg-surface">
            <div className="flex aspect-square items-center justify-center">
              {urls[i] && f.type.startsWith("image/") ? (
                <img src={urls[i]!} alt={f.name} className="size-full object-cover" />
              ) : urls[i] ? (
                <video src={urls[i]!} muted className="size-full object-cover" />
              ) : (
                <FileText className="size-12 text-accent" />
              )}
            </div>
            <figcaption className="truncate px-2 py-1.5 text-xs text-text-secondary">
              {f.size > MAX_FILE_BYTES ? <span className="text-danger">Over 500 MB: </span> : null}
              {f.name}
            </figcaption>
            <button
              aria-label={`Remove ${f.name}`}
              className="absolute right-1.5 top-1.5 rounded-full bg-black/60 p-1 text-white"
              onClick={() => onChange(files.filter((_, n) => n !== i))}
            >
              <X className="size-3.5" />
            </button>
          </figure>
        ))}
        <button
          aria-label="Add more files"
          className="flex aspect-square items-center justify-center rounded-xl border-2 border-dashed border-border-strong text-text-tertiary"
          onClick={() => inputRef.current?.click()}
        >
          <Plus className="size-8" />
        </button>
        <input
          ref={inputRef}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            onChange([...files, ...Array.from(e.target.files ?? [])]);
            e.target.value = "";
          }}
        />
      </div>

      <form
        className="flex items-center gap-2 bg-bg-elevated px-3 py-2"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <input
          autoFocus
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder="Add a message"
          aria-label="Add a message"
          className="min-w-0 flex-1 rounded-full bg-surface px-4 py-2.5 text-sm text-text-primary outline-none"
        />
        <button type="submit" aria-label={`Send ${sendable.length} files`} disabled={!sendable.length} className="relative flex size-11 shrink-0 items-center justify-center rounded-full bg-accent text-text-on-accent disabled:opacity-50">
          <Send className="size-5" />
          {sendable.length > 1 && <span className="absolute -right-1 -top-1 rounded-full bg-surface-3 px-1.5 text-[10px] font-bold text-text-primary">{sendable.length}</span>}
        </button>
      </form>
    </div>
  );
}
