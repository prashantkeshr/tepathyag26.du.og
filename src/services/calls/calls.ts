/** One call at a time, owned here rather than by a screen, so it rings wherever
 * you are and survives navigation. Invite, accept and decline travel over the
 * chat channel; media is added only after the call is accepted. */
import { getConnection } from "@/services/webrtc/activeConnections";
import { requestMedia, mediaFailureMessages } from "@/services/webrtc/media";
import { isViewing, raiseAlert } from "@/services/alerts/alerts";
import { db } from "@/services/storage/db";
import type { WebRTCService } from "@/services/webrtc/WebRTCService";

import { getGroupCall } from "./groupCall";
import { setPref } from "@/utils/preferences";

const RING_MS = 40000;

export interface Call {
  conversationId: string;
  direction: "in" | "out";
  kind: "video" | "audio";
  status: "ringing" | "connecting" | "active";
  local: MediaStream | null;
  remote: MediaStream | null;
  micOn: boolean;
  cameraOn: boolean;
  /** Set while the screen is being sent in place of the camera. */
  screen?: MediaStream | null;
  /** The screen they are sharing. */
  remoteScreen?: MediaStream | null;
  speakerId?: string;
  /** When both sides' media was flowing. */
  startedAt?: number;
}

let call: Call | null = null;
let service: WebRTCService | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let mediaAdded = false;
const listeners = new Set<() => void>();

export const getCall = () => call;
export function subscribeCall(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function set(next: Call | null) {
  call = next;
  listeners.forEach((l) => l());
}
const update = (patch: Partial<Call>) => call && set({ ...call, ...patch });

/** Leaves the call in the chat history, on each side separately. */
function logCall(ended: Call, declined: boolean) {
  const answered = ended.startedAt !== undefined;
  const outcome = answered ? "answered" : declined ? "declined" : "missed";
  db.messages.add({
    id: crypto.randomUUID(),
    conversationId: ended.conversationId,
    sender: ended.direction === "out" ? "me" : "peer",
    text: ended.kind === "video" ? "Video call" : "Voice call",
    reactions: [],
    createdAt: Date.now(),
    unread: outcome === "missed" && ended.direction === "in" && !isViewing(ended.conversationId),
    call: {
      video: ended.kind === "video",
      outcome,
      seconds: answered ? Math.round((Date.now() - ended.startedAt!) / 1000) : 0,
    },
  });
}

function finish(notice?: string, declined = false) {
  if (!call) return;
  logCall(call, declined);
  clearTimeout(timer);
  call.local?.getTracks().forEach((t) => t.stop());
  call.screen?.getTracks().forEach((t) => t.stop());
  const { conversationId } = call;
  service = null;
  mediaAdded = false;
  set(null);
  if (notice) raiseAlert({ conversationId, text: notice });
}

export function endCall(notice?: string) {
  service?.endCall();
  finish(notice);
}

async function getMedia(kind: "video" | "audio") {
  let result = await requestMedia(kind);
  // No usable camera: carry on as a voice call.
  if (!result.stream && kind === "video" && result.error !== "denied") {
    kind = "audio";
    result = await requestMedia(kind);
  }
  return { ...result, kind };
}

/** Returns an error message, or nothing once it's ringing. */
export async function startCall(conversationId: string, wanted: "video" | "audio"): Promise<string | void> {
  const peer = getConnection(conversationId);
  if (call || getGroupCall()) return "You're already in a call";
  if (peer?.state !== "connected") return "Not connected";
  const { stream, error, kind } = await getMedia(wanted);
  if (!stream) return mediaFailureMessages[error ?? "unknown"];
  if (call) {
    stream.getTracks().forEach((t) => t.stop());
    return "You're already in a call";
  }
  service = peer;
  set({ conversationId, direction: "out", kind, status: "ringing", local: stream, remote: null, micOn: true, cameraOn: kind === "video" });
  peer.sendCallSignal("invite", kind === "video");
  timer = setTimeout(() => endCall("No answer"), RING_MS);
}

export async function acceptCall(audioOnly = false): Promise<string | void> {
  if (!call || call.direction !== "in" || call.status !== "ringing") return;
  const ringing = call;
  clearTimeout(timer);
  update({ status: "connecting" });
  const { stream, error, kind } = await getMedia(audioOnly ? "audio" : ringing.kind);
  if (!call || call.conversationId !== ringing.conversationId) {
    stream?.getTracks().forEach((t) => t.stop());
    return;
  }
  if (!stream) {
    declineCall();
    return mediaFailureMessages[error ?? "unknown"];
  }
  update({ local: stream, kind, cameraOn: kind === "video" });
  service?.sendCallSignal("accept", kind === "video");
}

export function declineCall() {
  service?.sendCallSignal("decline", false);
  finish(undefined, true);
}

const open = (kind: "audio" | "video", constraints: MediaTrackConstraints | true) =>
  navigator.mediaDevices.getUserMedia({ [kind]: constraints }).then((s) => s.getTracks()[0], () => undefined);

/** Swaps the microphone or camera in use, keeping mute and camera-off as they
 * were. Returns a message if the chosen one wouldn't open. */
async function swapInput(kind: "audio" | "video", constraints: MediaTrackConstraints): Promise<string | void> {
  const current = call?.local?.getTracks().find((t) => t.kind === kind);
  if (!current) return;
  const previous = current.getSettings().deviceId;
  // Release first: many phones otherwise hand back the device already open.
  current.stop();
  let next = await open(kind, constraints);
  const failed = !next;
  next ??= (await open(kind, previous ? { deviceId: { exact: previous } } : true)) ?? (await open(kind, true));
  if (!next) return `The ${kind === "audio" ? "microphone" : "camera"} stopped working. End the call and try again.`;
  if (!call?.local) return next.stop();
  next.enabled = kind === "audio" ? call.micOn : call.cameraOn;
  await service?.replaceTrack(next);
  call.local.removeTrack(current);
  call.local.addTrack(next);
  update({ local: new MediaStream(call.local.getTracks()) });
  if (failed) return `Couldn't switch ${kind === "audio" ? "microphone" : "camera"}, so the previous one is still on`;
}

export async function switchDevice(kind: "audio" | "video", deviceId: string) {
  const error = await swapInput(kind, { deviceId: { exact: deviceId } });
  if (!error) setPref(`device-${kind}`, deviceId);
  return error;
}

/** Switches between front and back cameras, where there is more than one. */
export function flipCamera() {
  const facing = call?.local?.getVideoTracks()[0]?.getSettings().facingMode === "environment" ? "user" : "environment";
  return swapInput("video", { facingMode: facing });
}

export const setSpeaker = (speakerId: string) => update({ speakerId });

function stopScreenShare() {
  if (!call?.screen) return;
  call.screen.getTracks().forEach((t) => t.stop());
  service?.shareScreen(null);
  update({ screen: null });
}

export async function toggleScreenShare() {
  if (!call || call.status !== "active") return;
  if (call.screen) return stopScreenShare();
  const screen = await navigator.mediaDevices.getDisplayMedia({ video: true }).catch(() => null);
  const track = screen?.getVideoTracks()[0];
  if (!screen || !track) return;
  if (!call) return track.stop();
  service?.shareScreen(screen);
  // The browser has its own "stop sharing" button.
  track.onended = stopScreenShare;
  update({ screen });
}

export function toggleTrack(kind: "audio" | "video") {
  if (!call) return;
  const on = kind === "audio" ? !call.micOn : !call.cameraOn;
  call.local?.getTracks().filter((t) => t.kind === kind).forEach((t) => (t.enabled = on));
  update(kind === "audio" ? { micOn: on } : { cameraOn: on });
}

/** Wire a connection's call traffic. Called once per connection. */
export function attachCalls(conversationId: string, peer: WebRTCService) {
  const current = () => service === peer && call !== null;

  peer.calls.on(({ action, video }) => {
    if (action === "invite") {
      if (call || getGroupCall()) return peer.sendCallSignal("busy", false);
      service = peer;
      const kind = video ? "video" : "audio";
      set({ conversationId, direction: "in", kind, status: "ringing", local: null, remote: null, micOn: true, cameraOn: video });
      timer = setTimeout(() => finish("Missed call"), RING_MS);
      raiseAlert({ conversationId, text: `Incoming ${kind} call`, systemOnly: true });
    } else if (!current()) {
      return;
    } else if (action === "accept" && call!.direction === "out" && call!.local) {
      clearTimeout(timer);
      mediaAdded = true;
      update({ status: "connecting" });
      peer.addMedia(call!.local);
    } else if (action === "decline") {
      finish("Call declined", true);
    } else if (action === "busy") {
      finish("They're on another call");
    }
  });

  peer.onRemoteStream((remote) => {
    if (!current() || !call!.local) return;
    // The callee adds its media after the caller's offer arrives, so the two
    // renegotiations don't collide.
    if (call!.direction === "in" && !mediaAdded) {
      mediaAdded = true;
      peer.addMedia(call!.local);
    }
    update({ remote, status: "active", startedAt: call!.startedAt ?? Date.now() });
  });
  peer.onRemoteScreen((remoteScreen) => {
    if (current()) update({ remoteScreen });
  });
  peer.onCallEnd(() => {
    if (current()) finish("Call ended");
  });
  peer.onStateChange((state) => {
    if (current() && (state === "closed" || state === "failed" || state === "reconnecting")) finish("Call lost");
  });
}
