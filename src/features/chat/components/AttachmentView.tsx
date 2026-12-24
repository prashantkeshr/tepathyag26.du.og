import { useEffect, useRef, useState } from "react";
import { Download, FileText, Mic, Pause, Play, X } from "lucide-react";
import type { Attachment } from "@/services/storage/db";
import { duration } from "@/utils/chatTime";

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
  const [viewing, setViewing] = useState(false);

  useEffect(() => {
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
    // Dexie returns a new Blob object on every live query; size identifies it
    // well enough, and recreating the URL would restart audio/video playback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size, name]);

  useEffect(() => {
    if (!viewing) return;
    const close = (e: KeyboardEvent) => e.key === "Escape" && setViewing(false);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [viewing]);

  if (!url) return null;

  if (IMAGE.test(mime)) {
    return (
      <>
        <button onClick={() => setViewing(true)} aria-label={`View ${name}`} className="block">
          <img src={url} alt={name} className="max-h-80 max-w-full rounded-md" />
        </button>
        {viewing && (
          <div role="dialog" aria-label={name} className="fixed inset-0 z-[60] flex flex-col bg-black/95">
            <div className="flex items-center gap-3 px-4 py-3 text-white">
              <p className="min-w-0 flex-1 truncate text-sm">{name}</p>
              <a href={url} download={name} aria-label="Download" className="p-2">
                <Download className="size-5" />
              </a>
              <button onClick={() => setViewing(false)} aria-label="Close" className="p-2">
                <X className="size-5" />
              </button>
            </div>
            <img src={url} alt={name} className="min-h-0 flex-1 object-contain p-4" />
          </div>
        )}
      </>
    );
  }

  if (VIDEO.test(mime)) return <video src={url} controls playsInline className="max-h-80 max-w-full rounded-md" />;
  if (AUDIO.test(mime)) return <AudioPlayer url={url} voice={voice} name={name} />;

  return (
    <a href={url} download={name} className="flex min-w-56 items-center gap-3 rounded-md bg-black/20 p-2.5">
      <FileText className="size-7 shrink-0 text-accent" />
      <span className="min-w-0 flex-1">
        <span className="block break-all text-sm">{name}</span>
        <span className="text-[11px] text-text-secondary">
          {name.includes(".") ? `${name.split(".").pop()!.toUpperCase()} · ` : ""}
          {formatSize(size)}
        </span>
      </span>
      <Download className="size-4 shrink-0" />
    </a>
  );
}

function AudioPlayer({ url, voice, name }: { url: string; voice: boolean; name: string }) {
  const ref = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [length, setLength] = useState(0);

  // Recorded WebM has no duration header; seeking far ahead makes the browser work it out.
  const measure = () => {
    const audio = ref.current!;
    if (Number.isFinite(audio.duration)) {
      setLength(audio.duration);
      if (audio.paused && audio.currentTime > audio.duration - 0.01) audio.currentTime = 0;
    } else {
      audio.currentTime = 1e9;
    }
  };

  return (
    <div className="w-64 max-w-full">
      {!voice && <p className="mb-1 truncate text-xs">{name}</p>}
      <div className="flex items-center gap-2.5 py-1">
        {voice && <Mic className="size-5 shrink-0 text-accent" />}
        <button aria-label={playing ? "Pause" : "Play"} onClick={() => (playing ? ref.current?.pause() : ref.current?.play())}>
          {playing ? <Pause className="size-5" /> : <Play className="size-5" />}
        </button>
        <input
          type="range"
          aria-label="Seek"
          min={0}
          max={length || 1}
          step="any"
          value={Math.min(time, length || 0)}
          onChange={(e) => {
            if (ref.current) ref.current.currentTime = Number(e.target.value);
          }}
          className="h-1 min-w-0 flex-1 accent-[var(--color-accent)]"
        />
        <span className="w-9 text-[11px] tabular-nums text-text-secondary">{duration(playing ? time : length)}</span>
      </div>
      <audio
        ref={ref}
        src={url}
        preload="metadata"
        onLoadedMetadata={measure}
        onDurationChange={measure}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setTime(0)}
      />
    </div>
  );
}
