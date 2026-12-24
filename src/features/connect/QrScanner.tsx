import { useEffect, useRef, useState } from "react";
import { Camera, ImageUp } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { mediaFailureMessages } from "@/services/webrtc/media";
import { readInvite } from "./invite";

async function decode(source: CanvasImageSource, width: number, height: number) {
  const { default: jsQR } = await import("jsqr");
  const scale = Math.min(1, 800 / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return jsQR(image.data, image.width, image.height)?.data ?? null;
}

/** Reads an invite from the camera or from a picture of a QR code. */
export function QrScanner({ onCode }: { onCode: (code: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const found = useRef(onCode);
  useEffect(() => {
    found.current = onCode;
  });

  // The camera is released as soon as it's stopped or this screen closes.
  useEffect(() => {
    if (!stream) return;
    let done = false;
    let timer: ReturnType<typeof setTimeout>;
    const video = videoRef.current!;
    video.srcObject = stream;
    const tick = async () => {
      if (done) return;
      if (video.videoWidth) {
        const text = await decode(video, video.videoWidth, video.videoHeight).catch(() => null);
        if (done) return;
        const code = text && readInvite(text);
        if (code) return found.current(code);
        if (text) setMessage("That QR code isn't a Telepathy invite.");
      }
      timer = setTimeout(tick, 200);
    };
    tick();
    return () => {
      done = true;
      clearTimeout(timer);
      stream.getTracks().forEach((t) => t.stop());
    };
  }, [stream]);

  const start = async () => {
    setMessage(null);
    try {
      setStream(await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } }));
    } catch (e) {
      const name = (e as DOMException).name;
      setMessage(mediaFailureMessages[name === "NotAllowedError" ? "denied" : name === "NotFoundError" ? "not-found" : "unknown"]);
    }
  };

  const scanFile = async (file: File | undefined) => {
    if (!file) return;
    setMessage(null);
    try {
      const bitmap = await createImageBitmap(file);
      const text = await decode(bitmap, bitmap.width, bitmap.height);
      const code = text && readInvite(text);
      if (code) found.current(code);
      else setMessage("No Telepathy QR code found in that picture.");
    } catch {
      setMessage("Couldn't open that picture.");
    }
  };

  return (
    <div
      className="space-y-3"
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        scanFile(e.dataTransfer.files[0]);
      }}
    >
      <div className={`relative mx-auto aspect-square w-full max-w-72 overflow-hidden rounded-2xl border-2 border-dashed bg-black ${dragging ? "border-accent" : "border-border-strong"}`}>
        {stream ? (
          <>
            <video ref={videoRef} autoPlay playsInline muted className="size-full object-cover" />
            <div className="pointer-events-none absolute inset-8 rounded-xl border-2 border-white/80" />
          </>
        ) : (
          <div className="flex size-full flex-col items-center justify-center gap-3 px-6 text-center text-sm text-white/70">
            <Camera className="size-10" />
            Point your camera at their QR code, or drop a screenshot of it here.
          </div>
        )}
      </div>
      {message && <p role="status" className="text-center text-xs text-danger">{message}</p>}
      <div className="flex justify-center gap-2">
        <Button size="sm" iconLeft={<Camera />} onClick={stream ? () => setStream(null) : start}>
          {stream ? "Stop camera" : "Start camera"}
        </Button>
        <Button size="sm" variant="outline" iconLeft={<ImageUp />} onClick={() => fileRef.current?.click()}>
          Choose picture
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            scanFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
    </div>
  );
}
