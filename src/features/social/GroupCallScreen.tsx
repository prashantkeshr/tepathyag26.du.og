import { useEffect, useRef } from "react";
import { Mic, MicOff, PhoneOff, Video, VideoOff } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { cn } from "@/utils/cn";
import { leaveGroupCall, toggleGroupTrack, type GroupCall } from "@/services/calls/groupCall";

function Tile({ stream, name, mine, showVideo }: { stream: MediaStream | null; name: string; mine?: boolean; showVideo: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
  }, [stream]);
  const picture = showVideo && !!stream?.getVideoTracks().length;
  return (
    <div className="relative flex min-h-0 items-center justify-center overflow-hidden rounded-2xl bg-neutral-900">
      {/* Always mounted: it carries their sound even without a picture. */}
      <video ref={ref} autoPlay playsInline muted={mine} className={picture ? "size-full object-contain" : "hidden"} style={mine ? { transform: "scaleX(-1)" } : undefined} />
      {!picture && <Avatar name={name} size="xl" />}
      <span className="absolute bottom-2 left-2 rounded-full bg-black/60 px-2 py-0.5 text-xs">{stream ? name : `${name} · connecting`}</span>
    </div>
  );
}

export function GroupCallScreen({ call }: { call: GroupCall }) {
  const button = "flex size-12 items-center justify-center rounded-full [&>svg]:size-6";
  return (
    <div role="dialog" aria-label={`Call in ${call.name}`} className="fixed inset-0 z-50 flex flex-col bg-neutral-950 text-white">
      <p className="px-4 py-3 text-center text-sm font-semibold">
        {call.name}
        {call.people.length === 0 && <span className="block text-xs font-normal text-white/60">Waiting for others to join…</span>}
      </p>
      <div className={cn("grid min-h-0 flex-1 auto-rows-fr gap-2 px-2", call.people.length > 1 ? "grid-cols-2" : "grid-cols-1 sm:grid-cols-2")}>
        <Tile stream={call.local} name="You" mine showVideo={call.cameraOn} />
        {call.people.map((p) => (
          <Tile key={p.id} stream={p.stream} name={p.name} showVideo />
        ))}
      </div>
      <div className="flex justify-center gap-4 py-4 pb-[calc(16px+env(safe-area-inset-bottom))]">
        {call.video && (
          <button aria-label={call.cameraOn ? "Turn off camera" : "Turn on camera"} className={cn(button, call.cameraOn ? "bg-white/10" : "bg-white text-black")} onClick={() => toggleGroupTrack("video")}>
            {call.cameraOn ? <Video /> : <VideoOff />}
          </button>
        )}
        <button aria-label={call.micOn ? "Mute microphone" : "Unmute microphone"} className={cn(button, call.micOn ? "bg-white/10" : "bg-white text-black")} onClick={() => toggleGroupTrack("audio")}>
          {call.micOn ? <Mic /> : <MicOff />}
        </button>
        <button aria-label="Leave call" className={cn(button, "bg-red-600")} onClick={leaveGroupCall}>
          <PhoneOff />
        </button>
      </div>
    </div>
  );
}
