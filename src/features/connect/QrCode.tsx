import { useEffect, useRef, useState } from "react";

export function QrCode({ value }: { value: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    import("qrcode")
      .then((qr) => qr.toCanvas(ref.current!, value, { width: 240, margin: 2 }))
      .catch(() => setFailed(true));
  }, [value]);

  if (failed) return <p className="text-sm text-danger">Couldn't draw the QR code. Use the link or code instead.</p>;
  // Always dark on white: many scanners can't read inverted codes.
  return <canvas ref={ref} role="img" aria-label="QR code to connect with you" className="mx-auto rounded-2xl bg-white" />;
}
