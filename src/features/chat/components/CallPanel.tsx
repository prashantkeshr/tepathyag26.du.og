import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, Video, VideoOff, PhoneOff, Phone, SwitchCamera } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { cn } from "@/utils/cn";
import { duration } from "@/utils/chatTime";

function VideoEl({ stream, muted, mirror, className }: { stream: MediaStream; muted?: boolean; mirror?: boolean; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
  }, [stream]);
  return <video ref={ref} autoPlay playsInline muted={muted} className={className} style={mirror ? { transform: "scaleX(-1)" } : undefined} />;
}

function Round({ label, onClick, tone, children }: { label: string; onClick: () => void; tone?: "off" | "end" | "accept"; children: React.ReactNode }) {
  return (
    <button
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        "flex size-14 items-center justify-center rounded-full text-white [&>svg]:size-6",
        tone === "end" ? "bg-red-600" : tone === "accept" ? "bg-green-600" : tone === "off" ? "bg-white text-black" : "bg-white/15",
      )}
    >
      {children}
    </button>
  );
}

export function CallPanel({
  kind,
  peerNickname,
  peerAvatar,
  startedAt,
  status,
  localStream,
  remoteStream,
  micEnabled,
  cameraEnabled,
  onToggleMic,
  onToggleCamera,
  onFlipCamera,
  onEndCall,
}: {
  kind: "video" | "audio";
  peerNickname: string;
  peerAvatar?: string;
  startedAt?: number;
  status: "ringing" | "connecting" | "active";
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  micEnabled: boolean;
  cameraEnabled: boolean;
  onToggleMic: () => void;
  onToggleCamera: () => void;
  onFlipCamera: () => void;
  onEndCall: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const showRemoteVideo = kind === "video" && !!remoteStream?.getVideoTracks().length;
  const label = status === "active" && startedAt ? duration((now - startedAt) / 1000) : status === "ringing" ? "Calling…" : "Connecting…";

  return (
    <div className="relative flex-1 overflow-hidden bg-neutral-950 text-white">
      {remoteStream && <VideoEl stream={remoteStream} className={showRemoteVideo ? "size-full object-cover" : "hidden"} />}

      <div className={cn("absolute inset-x-0 flex flex-col items-center gap-2 px-4 text-center", showRemoteVideo ? "top-5 drop-shadow-lg" : "top-[18%]")}>
        {!showRemoteVideo && <Avatar name={peerNickname} src={peerAvatar} size="xl" className="!size-32 !text-3xl" />}
        <p className="mt-2 text-xl font-semibold">{peerNickname}</p>
        <p className="text-sm text-white/70">{label}</p>
      </div>

      {kind === "video" && localStream && cameraEnabled && (
        <div className="absolute bottom-28 right-4 h-44 w-28 overflow-hidden rounded-2xl border border-white/20 shadow-lg sm:w-32">
          <VideoEl stream={localStream} muted mirror className="size-full object-cover" />
        </div>
      )}

      <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-4 pb-[calc(20px+env(safe-area-inset-bottom))] pt-4">
        {kind === "video" && (
          <>
            <Round label="Switch camera" onClick={onFlipCamera}>
              <SwitchCamera />
            </Round>
            <Round label={cameraEnabled ? "Turn off camera" : "Turn on camera"} tone={cameraEnabled ? undefined : "off"} onClick={onToggleCamera}>
              {cameraEnabled ? <Video /> : <VideoOff />}
            </Round>
          </>
        )}
        <Round label={micEnabled ? "Mute microphone" : "Unmute microphone"} tone={micEnabled ? undefined : "off"} onClick={onToggleMic}>
          {micEnabled ? <Mic /> : <MicOff />}
        </Round>
        <Round label="End call" tone="end" onClick={onEndCall}>
          <PhoneOff />
        </Round>
      </div>
    </div>
  );
}

export function IncomingCallScreen({
  peerNickname,
  peerAvatar,
  kind,
  onAccept,
  onAcceptAudioOnly,
  onDecline,
}: {
  peerNickname: string;
  peerAvatar?: string;
  kind: "video" | "audio";
  onAccept: () => void;
  onAcceptAudioOnly: () => void;
  onDecline: () => void;
}) {
  return (
    <div role="alertdialog" aria-label="Incoming call" className="fixed inset-0 z-50 flex flex-col items-center justify-between bg-neutral-950 px-6 pb-12 pt-[16%] text-white">
      <div className="flex flex-col items-center gap-2 text-center">
        <Avatar name={peerNickname} src={peerAvatar} size="xl" className="!size-32 !text-3xl" />
        <p className="mt-2 text-2xl font-semibold">{peerNickname}</p>
        <p className="text-sm text-white/70">Incoming {kind === "video" ? "video" : "voice"} call</p>
      </div>
      <div className="flex w-full max-w-xs flex-col items-center gap-6">
        {kind === "video" && (
          <button onClick={onAcceptAudioOnly} className="text-sm text-white/80 underline">
            Answer with voice only
          </button>
        )}
        <div className="flex w-full justify-between">
          <div className="flex flex-col items-center gap-2 text-xs">
            <Round label="Decline" tone="end" onClick={onDecline}>
              <PhoneOff />
            </Round>
            Decline
          </div>
          <div className="flex flex-col items-center gap-2 text-xs">
            <Round label="Accept" tone="accept" onClick={onAccept}>
              {kind === "video" ? <Video /> : <Phone />}
            </Round>
            Accept
          </div>
        </div>
      </div>
    </div>
  );
}
