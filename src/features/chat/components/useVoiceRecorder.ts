import { useEffect, useRef, useState } from "react";
import { mediaFailureMessages, requestMedia } from "@/services/webrtc/media";

const MAX_SECONDS = 300;

/** Records a voice note. The mic is opened only on start() (a button click)
 * and released as soon as recording ends, is discarded, or the view closes. */
export function useVoiceRecorder(onDone: (file: File) => void) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const discardRef = useRef(false);
  const startingRef = useRef(false);
  const mountedRef = useRef(true);
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  });

  const stop = () => {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  };
  const cancel = () => {
    discardRef.current = true;
    stop();
  };

  const start = async () => {
    if (startingRef.current || recorderRef.current?.state === "recording") return;
    startingRef.current = true;
    setError(null);
    const { stream, error: reason } = await requestMedia("audio");
    startingRef.current = false;
    if (!stream) {
      setError(mediaFailureMessages[reason ?? "unknown"]);
      return;
    }
    const release = () => stream.getTracks().forEach((t) => t.stop());
    if (!mountedRef.current) return release();
    const recorder = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    discardRef.current = false;
    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.onstop = () => {
      release();
      setRecording(false);
      if (discardRef.current || chunks.length === 0) return;
      const type = recorder.mimeType || "audio/webm";
      const ext = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
      doneRef.current(new File(chunks, `voice-message.${ext}`, { type }));
    };
    recorderRef.current = recorder;
    setSeconds(0);
    setRecording(true);
    recorder.start();
  };

  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [recording]);

  useEffect(() => {
    if (seconds >= MAX_SECONDS) stop();
  }, [seconds]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cancel();
    };
  }, []);

  return { recording, seconds, error, start, stop, cancel };
}
