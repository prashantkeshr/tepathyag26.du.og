/** Group calls are a mesh: everyone sends to everyone over their own direct
 * connection, so they suit small groups. Each connection gets its own copy of
 * the stream, so losing one person never stops your camera for the others. */
import { db, type GroupDef } from "@/services/storage/db";
import { deviceId } from "@/services/contacts/identity";
import { serviceFor } from "@/services/social/groups";
import { requestMedia, mediaFailureMessages } from "@/services/webrtc/media";
import { raiseAlert } from "@/services/alerts/alerts";
import { getCall } from "./calls";
import type { ExtBody, WebRTCService } from "@/services/webrtc/WebRTCService";

export const MAX_IN_CALL = 4;
const RING_MS = 40000;

export interface Participant {
  id: string;
  name: string;
  stream: MediaStream | null;
}

export interface GroupCall {
  groupId: string;
  name: string;
  video: boolean;
  status: "ringing" | "in";
  /** Who is ringing you. */
  from?: string;
  local: MediaStream | null;
  micOn: boolean;
  cameraOn: boolean;
  people: Participant[];
  startedAt: number;
}

interface Link {
  service: WebRTCService;
  sending: MediaStream | null;
  off: () => void;
}

let call: GroupCall | null = null;
let ringTimer: ReturnType<typeof setTimeout> | undefined;
const links = new Map<string, Link>();
const listeners = new Set<() => void>();

export const getGroupCall = () => call;
export function subscribeGroupCall(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function set(next: GroupCall | null) {
  call = next;
  listeners.forEach((l) => l());
}

const groupOf = async (id: string) => (await db.conversations.get(id))?.group;
const others = (group: GroupDef) => group.members.filter((m) => m.id !== deviceId());

async function tell(groupId: string, action: string, video: boolean) {
  const group = await groupOf(groupId);
  for (const m of group ? others(group) : []) (await serviceFor(m.id))?.sendExt({ type: "gcall", group: groupId, action, video });
}

function send(link: Link) {
  if (link.sending || !call?.local) return;
  link.sending = call.local.clone();
  link.service.addMedia(link.sending);
  applyToggles();
}

function drop(memberId: string) {
  const link = links.get(memberId);
  if (!link) return;
  link.off();
  link.service.stopSending();
  link.sending?.getTracks().forEach((t) => t.stop());
  links.delete(memberId);
  if (call) set({ ...call, people: call.people.filter((p) => p.id !== memberId) });
}

/** Someone is in the call. To avoid both offering at once, the lower id sends
 * first and the other answers when that media arrives. */
function meet(memberId: string, name: string, service: WebRTCService) {
  if (!call || call.status !== "in") return;
  if (!links.has(memberId)) {
    if (links.size >= MAX_IN_CALL - 1) return;
    const link: Link = { service, sending: null, off: () => {} };
    links.set(memberId, link);
    set({ ...call, people: [...call.people, { id: memberId, name, stream: null }] });
    const offStream = service.onRemoteStream((stream) => {
      send(link);
      if (call) set({ ...call, people: call.people.map((p) => (p.id === memberId ? { ...p, stream } : p)) });
    });
    const offState = service.onStateChange((state) => {
      if (state === "closed" || state === "failed" || state === "reconnecting") drop(memberId);
    });
    link.off = () => {
      offStream();
      offState();
    };
  }
  if (deviceId() < memberId) send(links.get(memberId)!);
}

async function media(video: boolean) {
  let result = await requestMedia(video ? "video" : "audio");
  if (!result.stream && video && result.error !== "denied") {
    video = false;
    result = await requestMedia("audio");
  }
  return { ...result, video };
}

export async function startGroupCall(groupId: string, video: boolean): Promise<string | void> {
  if (call || getCall()) return "You're already in a call";
  const conversation = await db.conversations.get(groupId);
  if (!conversation?.group) return "Group not found";
  const online = await Promise.all(others(conversation.group).map((m) => serviceFor(m.id)));
  if (!online.some(Boolean)) return "Nobody in this group is online";
  const got = await media(video);
  if (!got.stream) return mediaFailureMessages[got.error ?? "unknown"];
  set({ groupId, name: conversation.group.name, video: got.video, status: "in", local: got.stream, micOn: true, cameraOn: got.video, people: [], startedAt: Date.now() });
  await tell(groupId, "ring", got.video);
}

export async function answerGroupCall(): Promise<string | void> {
  if (!call || call.status !== "ringing") return;
  const ringing = call;
  clearTimeout(ringTimer);
  const got = await media(ringing.video);
  if (!call || call.groupId !== ringing.groupId) return got.stream?.getTracks().forEach((t) => t.stop());
  if (!got.stream) {
    set(null);
    return mediaFailureMessages[got.error ?? "unknown"];
  }
  set({ ...call, status: "in", local: got.stream, video: got.video, cameraOn: got.video, startedAt: Date.now() });
  await tell(call.groupId, "join", got.video);
}

export async function leaveGroupCall() {
  const ended = call;
  if (!ended) return;
  clearTimeout(ringTimer);
  [...links.keys()].forEach(drop);
  ended.local?.getTracks().forEach((t) => t.stop());
  set(null);
  if (ended.status !== "in") return;
  await tell(ended.groupId, "leave", ended.video);
  await db.messages.add({
    id: crypto.randomUUID(),
    conversationId: ended.groupId,
    sender: "me",
    text: ended.video ? "Group video call" : "Group voice call",
    reactions: [],
    createdAt: Date.now(),
    call: { video: ended.video, outcome: "answered", seconds: Math.round((Date.now() - ended.startedAt) / 1000) },
  });
}

function applyToggles() {
  if (!call) return;
  for (const stream of [call.local, ...[...links.values()].map((l) => l.sending)]) {
    stream?.getTracks().forEach((t) => (t.enabled = t.kind === "audio" ? call!.micOn : call!.cameraOn));
  }
}

export function toggleGroupTrack(kind: "audio" | "video") {
  if (!call) return;
  set(kind === "audio" ? { ...call, micOn: !call.micOn } : { ...call, cameraOn: !call.cameraOn });
  applyToggles();
}

export async function onGroupCallSignal(memberId: string, body: ExtBody, service: WebRTCService) {
  const groupId = String(body.group);
  const group = await groupOf(groupId);
  const member = group?.members.find((m) => m.id === memberId);
  if (!group || !member) return;
  const here = call?.groupId === groupId ? call : null;

  if (body.action === "ring") {
    if (call || getCall()) return;
    set({ groupId, name: group.name, video: body.video === true, status: "ringing", from: memberId, local: null, micOn: true, cameraOn: body.video === true, people: [], startedAt: Date.now() });
    ringTimer = setTimeout(() => call?.status === "ringing" && set(null), RING_MS);
    raiseAlert({ conversationId: groupId, text: `${member.name} started a group call`, systemOnly: true });
  } else if (body.action === "join" && here?.status === "in") {
    service.sendExt({ type: "gcall", group: groupId, action: "here", video: here.video });
    meet(memberId, member.name, service);
  } else if (body.action === "here") {
    meet(memberId, member.name, service);
  } else if (body.action === "leave" && here) {
    if (here.status === "ringing" && here.from === memberId) {
      clearTimeout(ringTimer);
      set(null);
    } else drop(memberId);
  }
}
