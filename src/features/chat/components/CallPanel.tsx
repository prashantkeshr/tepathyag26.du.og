import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, MicOff, Video, VideoOff, PhoneOff, Phone, SwitchCamera, MonitorUp, MonitorOff, Settings2, Maximize2, Minimize2, ChevronDown } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { FloatingTile } from "@/features/chat/components/FloatingTile";
import { useToast } from "@/components/ui/Toast";
import { useDismiss } from "@/hooks/useDismiss";
import { cn } from "@/utils/cn";
import { duration } from "@/utils/chatTime";
import { flipCamera, setSpeaker, switchDevice, toggleScreenShare, toggleTrack, type Call } from "@/services/calls/calls";

const canShareScreen = typeof navigator !== "undefined" && !!navigator.mediaDevices?.getDisplayMedia;
const canPickSpeaker = typeof HTMLMediaElement !== "undefined" && "setSinkId" in HTMLMediaElement.prototype;

function VideoEl({ stream, muted, mirror, className, sinkId, onShape, onBlocked }: { stream: MediaStream; muted?: boolean; mirror?: boolean; className?: string; sinkId?: string; onShape?: (ratio: number) => void; onBlocked?: (message: string) => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
  }, [stream]);
  useEffect(() => {
    // The empty string is the system's own default.
    if (sinkId !== undefined && canPickSpeaker) ref.current?.setSinkId(sinkId === "default" ? "" : sinkId).catch(() => onBlocked?.("Couldn't use that speaker"));
  }, [sinkId, onBlocked]);
  useEffect(() => {
    // Some phones refuse to start sound by themselves.
    if (!muted) ref.current?.play().catch((e: DOMException) => e.name === "NotAllowedError" && onBlocked?.("Tap the screen to hear them"));
    const resume = () => ref.current?.play().catch(() => {});
    window.addEventListener("pointerdown", resume);
    return () => window.removeEventListener("pointerdown", resume);
  }, [stream, muted, onBlocked]);
  // Fires again when a phone is turned or a screen share starts.
  const measure = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const { videoWidth, videoHeight } = e.currentTarget;
    if (videoWidth && videoHeight) onShape?.(videoWidth / videoHeight);
  };
  return <video ref={ref} autoPlay playsInline muted={muted} onLoadedMetadata={measure} onResize={measure} className={className} style={mirror ? { transform: "scaleX(-1)" } : undefined} />;
}

function Round({ label, onClick, tone, children }: { label: string; onClick: () => void; tone?: "off" | "end" | "accept"; children: React.ReactNode }) {
  return (
    <button
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        "flex size-11 shrink-0 items-center justify-center rounded-full text-white sm:size-14 [&>svg]:size-6",
        tone === "end" ? "bg-red-600" : tone === "accept" ? "bg-green-600" : tone === "off" ? "bg-white text-black" : "bg-white/10 hover:bg-white/20",
      )}
    >
      {children}
    </button>
  );
}

function Devices({ call, onClose }: { call: Call; onClose: () => void }) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const { show } = useToast();
  const ref = useDismiss<HTMLDivElement>(true, onClose);
  useEffect(() => {
    const load = () => navigator.mediaDevices.enumerateDevices().then(setDevices, () => {});
    load();
    navigator.mediaDevices.addEventListener("devicechange", load);
    return () => navigator.mediaDevices.removeEventListener("devicechange", load);
  }, []);

  const current = (kind: "audio" | "video") => call.local?.getTracks().find((t) => t.kind === kind)?.getSettings().deviceId ?? "";
  const picker = (label: string, kind: MediaDeviceKind, value: string, onPick: (id: string) => void) => {
    const list = devices.filter((d) => d.kind === kind && d.deviceId);
    if (!list.length) return null;
    return (
      <label className="block text-xs text-white/70">
        {label}
        <select value={value} onChange={(e) => onPick(e.target.value)} className="mt-1 w-full rounded-lg bg-neutral-800 px-2 py-2 text-sm text-white">
          {list.map((d, i) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.label || `${label} ${i + 1}`}
            </option>
          ))}
        </select>
      </label>
    );
  };

  return (
    <div ref={ref} role="dialog" aria-label="Devices" className="absolute bottom-24 left-1/2 z-40 w-72 max-w-[90%] -translate-x-1/2 space-y-3 rounded-2xl border border-white/15 bg-neutral-900 p-4 shadow-2xl">
      {!devices.some((d) => d.deviceId) && <p className="text-xs text-white/60">No devices to choose from.</p>}
      {picker("Microphone", "audioinput", current("audio"), (id) => switchDevice("audio", id).then((e) => e && show(e, "warning")))}
      {call.kind === "video" && picker("Camera", "videoinput", current("video"), (id) => switchDevice("video", id).then((e) => e && show(e, "warning")))}
      {canPickSpeaker ? (
        picker("Speaker", "audiooutput", call.speakerId ?? "default", setSpeaker)
      ) : (
        <p className="text-xs text-white/60">This browser can't switch speakers. Use your device's sound controls.</p>
      )}
    </div>
  );
}

export function CallPanel({
  call,
  peerNickname,
  peerAvatar,
  onEndCall,
  compact,
  onMinimize,
  onExpand,
}: {
  call: Call;
  peerNickname: string;
  peerAvatar?: string;
  onEndCall: () => void;
  compact: boolean;
  onMinimize: () => void;
  onExpand: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const [devicesOpen, setDevicesOpen] = useState(false);
  const [fill, setFill] = useState(false);
  const [shapes, setShapes] = useState<Record<string, number>>({});
  /** Which picture fills the screen; the rest float over it. */
  const [picked, setPicked] = useState<string | null>(null);
  const { show } = useToast();
  const warn = useCallback((message: string) => show(message, "warning"), [show]);

  const { kind, status, startedAt, local, remote, screen, micOn, cameraOn } = call;
  const theirScreen = call.remoteScreen;
  const hasTheirVideo = kind === "video" && !!remote?.getVideoTracks().length;
  const showRemoteVideo = hasTheirVideo || !!theirScreen;
  const label = status === "active" && startedAt ? duration((now - startedAt) / 1000) : status === "ringing" ? "Calling…" : "Connecting…";

  // Over video, the controls get out of the way until the screen is touched.
  const [shown, setShown] = useState(true);
  const [activity, setActivity] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => setShown(false), 4000);
    return () => clearTimeout(timer);
  }, [activity]);
  const wake = () => {
    setShown(true);
    setActivity((a) => a + 1);
  };
  const hidden = showRemoteVideo && !shown && !devicesOpen;
  const showMine = !compact && kind === "video" && cameraOn && !!local;
  const showMyScreen = !compact && !!screen;
  const available = [theirScreen && "theirScreen", hasTheirVideo && "theirs", showMine && "mine", showMyScreen && "myScreen"].filter(Boolean) as string[];
  // Theirs takes the screen unless you've picked another; minimised, there is only room for one.
  const main = !compact && picked && available.includes(picked) ? picked : theirScreen ? "theirScreen" : hasTheirVideo ? "theirs" : null;
  const clearOfControls = hidden ? 16 : 104;
  const chrome = cn("transition-opacity duration-300", hidden && "pointer-events-none opacity-0 has-[:focus-visible]:opacity-100");

  function tile(id: string, stream: MediaStream, visible: boolean, initial: { x: "left" | "right"; y: "top" | "bottom"; size: number }, name: string) {
    // Minimised, only the main picture shows; theirs stays mounted for its sound.
    const floating = !compact && id !== main;
    const theirs = id === "theirs";
    return (
      <FloatingTile
        key={id}
        hidden={!visible || (compact && id !== main)}
        floating={floating}
        ratio={shapes[id] ?? 3 / 4}
        storeKey={`tile-${id}`}
        initial={initial}
        bottomInset={clearOfControls}
        onTap={() => setPicked(id)}
        tapLabel={`${name}. Tap to make it big`}
      >
        <VideoEl
          stream={stream}
          muted={!theirs}
          sinkId={theirs ? call.speakerId : undefined}
          onBlocked={theirs ? warn : undefined}
          mirror={id === "mine"}
          onShape={(ratio) => setShapes((s) => (s[id] === ratio ? s : { ...s, [id]: ratio }))}
          className={floating || (fill && !id.endsWith("Screen")) ? "size-full object-cover" : "size-full object-contain"}
        />
      </FloatingTile>
    );
  }

  return (
    <div className="relative flex-1 overflow-hidden bg-neutral-950 text-white" onPointerMove={wake} onPointerDown={wake} onKeyDown={wake}>
      {/* "Contain" shows the whole picture whatever shape the other device sends.
          Tap any floating picture to give it the screen. */}
      {remote && tile("theirs", remote, hasTheirVideo, { x: "right", y: "top", size: 0.25 }, "Their video")}
      {theirScreen && tile("theirScreen", theirScreen, true, { x: "left", y: "bottom", size: 0.3 }, "Their screen")}
      {showMine && tile("mine", local!, true, { x: "right", y: "bottom", size: 0.22 }, "Your video")}
      {showMyScreen && tile("myScreen", screen!, true, { x: "left", y: "bottom", size: 0.22 }, "Your screen")}
      {!compact && showRemoteVideo && <div className={cn("pointer-events-none absolute inset-x-0 top-0 z-10 h-28 bg-gradient-to-b from-black/70 to-transparent", chrome)} />}

      {compact && (
        <>
          <button aria-label="Return to call" className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-1 px-2 text-center" onClick={onExpand}>
            <span className="max-w-full truncate rounded bg-black/50 px-2 text-sm font-semibold">{peerNickname}</span>
            <span className="rounded bg-black/50 px-2 text-xs">{label}</span>
          </button>
          <button aria-label="End call" className="absolute bottom-2 left-1/2 z-10 -translate-x-1/2 rounded-full bg-red-600 p-2.5" onClick={onEndCall}>
            <PhoneOff className="size-4" />
          </button>
        </>
      )}

      {!compact && (
        <button aria-label="Minimise call" title="Back to chat" className={cn("absolute left-3 top-3 z-30 rounded-full bg-black/45 p-2.5 ring-1 ring-white/25", chrome)} onClick={onMinimize}>
          <ChevronDown className="size-5" />
        </button>
      )}

      {!compact && (
      <div className={cn("pointer-events-none absolute inset-x-0 z-10 flex flex-col items-center gap-2 px-4 text-center", showRemoteVideo ? "top-5 drop-shadow-lg" : "top-[18%]", chrome)}>
        {!showRemoteVideo && <Avatar name={peerNickname} src={peerAvatar} size="xl" className="!size-32 !text-3xl" />}
        <p className="mt-2 text-xl font-semibold">{peerNickname}</p>
        <p className="text-sm text-white/70">{screen ? `${label} · sharing your screen` : label}</p>
      </div>
      )}

      {!compact && devicesOpen && <Devices call={call} onClose={() => setDevicesOpen(false)} />}

      {!compact && (
      <div className={cn("pointer-events-none absolute inset-x-0 bottom-0 z-30 flex justify-center px-2 pb-[calc(16px+env(safe-area-inset-bottom))]", chrome)}>
      <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 rounded-[2rem] bg-black/55 p-2 ring-1 ring-white/10 backdrop-blur-md sm:gap-3 sm:px-4">
        {kind === "video" && (
          <>
            <Round label="Switch camera" onClick={flipCamera}>
              <SwitchCamera />
            </Round>
            <Round label={cameraOn ? "Turn off camera" : "Turn on camera"} tone={cameraOn ? undefined : "off"} onClick={() => toggleTrack("video")}>
              {cameraOn ? <Video /> : <VideoOff />}
            </Round>
          </>
        )}
        {canShareScreen && status === "active" && (
          <Round label={screen ? "Stop sharing screen" : "Share screen"} tone={screen ? "off" : undefined} onClick={toggleScreenShare}>
            {screen ? <MonitorOff /> : <MonitorUp />}
          </Round>
        )}
        {showRemoteVideo && (
          <Round label={fill ? "Show whole picture" : "Fill the screen"} onClick={() => setFill((f) => !f)}>
            {fill ? <Minimize2 /> : <Maximize2 />}
          </Round>
        )}
        <Round label="Devices and speaker" onClick={() => setDevicesOpen((v) => !v)}>
          <Settings2 />
        </Round>
        <Round label={micOn ? "Mute microphone" : "Unmute microphone"} tone={micOn ? undefined : "off"} onClick={() => toggleTrack("audio")}>
          {micOn ? <Mic /> : <MicOff />}
        </Round>
        <Round label="End call" tone="end" onClick={onEndCall}>
          <PhoneOff />
        </Round>
      </div>
      </div>
      )}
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
  onAcceptAudioOnly?: () => void;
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
        {kind === "video" && onAcceptAudioOnly && (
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
