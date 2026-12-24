import { useEffect, useState } from "react";
import { Download, FileText } from "lucide-react";
import type { Attachment } from "@/services/storage/db";

// Only these are rendered inline. Anything else (including SVG and HTML,
// which can carry script) is offered as a download and never opened.
const IMAGE = /^image\/(png|jpeg|gif|webp|avif)$/;
const VIDEO = /^video\/(mp4|webm|ogg|quicktime)(;|$)/;
const AUDIO = /^audio\/(webm|ogg|mpeg|mp4|wav|x-wav|aac)(;|$)/;

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function AttachmentView({ attachment }: { attachment: Attachment }) {
  const { blob, mime, name, size, voice } = attachment;
  const [url, setUrl] = useState<string>();

  useEffect(() => {
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
    // Dexie returns a new Blob object on every live query; size identifies it
    // well enough, and recreating the URL would restart audio/video playback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size, name]);

  if (!url) return null;

  return (
    <div className="space-y-1.5">
      {IMAGE.test(mime) && <img src={url} alt={name} className="max-h-72 max-w-full rounded-[var(--radius-sm)]" />}
      {VIDEO.test(mime) && <video src={url} controls className="max-h-72 max-w-full rounded-[var(--radius-sm)]" />}
      {AUDIO.test(mime) && <audio src={url} controls className="max-w-full" />}
      <a href={url} download={name} className="flex items-center gap-2 text-xs underline-offset-2 hover:underline">
        <FileText className="size-4 shrink-0" />
        <span className="break-all">{voice ? "Voice message" : name}</span>
        <span className="shrink-0 opacity-70">{formatSize(size)}</span>
        <Download className="size-3.5 shrink-0" />
      </a>
    </div>
  );
}
