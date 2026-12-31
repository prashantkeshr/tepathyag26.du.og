import { db } from "@/services/storage/db";
import { getConnection, registerConnection, removeConnection } from "@/services/webrtc/activeConnections";
import type { ExtBody, WebRTCService } from "@/services/webrtc/WebRTCService";
import { generateCode } from "@/services/signaling/crypto";
import { deviceId } from "./identity";
import { linkPeer, type LinkPhase } from "./link";
import { forgetReach, noteFailure, noteSignal } from "./reachability";
import { keepData } from "@/services/storage/persist";
import { bindSession } from "./session";
import { getCall, subscribeCall } from "@/services/calls/calls";
import { idleRunner } from "@/services/calls/whenIdle";
import { getGroupCall, subscribeGroupCall } from "@/services/calls/groupCall";
import { safetyCode } from "./certificate";
import { askApproval, setWaitingCode, type Decision } from "./requests";
import { expectHistory, sendHistory } from "./history";
import { chatName } from "@/utils/chatName";

const links = new Map<string, { secret: string; stop: Promise<() => void> }>();

/** Contacts whose identity changed; no connection until the user confirms. */
const held = new Set<string>();

const isBlocked = async (peerId: string) => (await db.blockedUsers.get(peerId)) !== undefined;

async function rememberOwnFingerprint(service: WebRTCService) {
  const { local } = service.fingerprints();
  if (local) await db.settings.put({ key: "fingerprint", value: local });
}

/** Pins a contact's certificate and refuses a different one until confirmed. */
async function sameIdentity(contactId: string, service: WebRTCService) {
  const contact = await db.contacts.get(contactId);
  const { remote } = service.fingerprints();
  if (!contact || !remote) return true;
  if (contact.fingerprint && contact.fingerprint !== remote) {
    held.add(contactId);
    await db.contacts.update(contactId, { pendingFingerprint: remote });
    return false;
  }
  await db.contacts.update(contactId, { fingerprint: remote });
  return true;
}

export async function trustNewIdentity(contactId: string) {
  const contact = await db.contacts.get(contactId);
  if (!contact?.pendingFingerprint) return;
  await db.contacts.update(contactId, { fingerprint: contact.pendingFingerprint, pendingFingerprint: undefined });
  held.delete(contactId);
}

async function openConversation(conversationId: string, service: WebRTCService) {
  if (!(await db.conversations.get(conversationId))) {
    await db.conversations.add({ id: conversationId, peerNickname: "Connecting…", sharedInterests: [], startedAt: Date.now() });
  }
  registerConnection(conversationId, service);
  await bindSession(conversationId, service);
}

/** Listens for every saved contact while the app is open. Safe to call again
 * after contacts change. */
export async function syncContacts() {
  const contacts = await db.contacts.toArray();
  for (const c of contacts) if (c.pendingFingerprint) held.add(c.id);
  for (const [id, link] of links) {
    if (!contacts.some((c) => c.id === id && c.secret === link.secret)) {
      link.stop.then((stop) => stop());
      links.delete(id);
    }
  }
  for (const c of contacts) {
    if (links.has(c.id)) continue;
    links.set(c.id, {
      secret: c.secret,
      stop: linkPeer({
        secret: c.secret,
        role: deviceId() < c.id ? "host" : "guest",
        isLive: () => held.has(c.id) || getConnection(c.conversationId)?.state === "connected",
        accept: (peerId) => peerId === c.id && !held.has(c.id),
        onSignal: (mode) => noteSignal(c.id, mode),
        onFailed: () => noteFailure(c.id),
        onConnected: async (service) => {
          forgetReach(c.id);
          await rememberOwnFingerprint(service);
          if (await sameIdentity(c.id, service)) await openConversation(c.conversationId, service);
          else service.close();
        },
      }),
    });
  }
}

let lastRestart = 0;

/** Starts again for every contact that isn't connected: after the network
 * returns, the phone wakes, or the user asks. */
export async function reconnectContacts(force = false) {
  if (!force && Date.now() - lastRestart < 5000) return;
  lastRestart = Date.now();
  // After sleeping, a dead connection can still look alive.
  if (!force) dropSilent();
  for (const c of await db.contacts.toArray()) {
    const link = links.get(c.id);
    if (!link || getConnection(c.conversationId)?.state === "connected") continue;
    links.delete(c.id);
    link.stop.then((stop) => stop());
  }
  await syncContacts();
}

/** Closes connections that no longer answer, then starts again for them. */
async function dropSilent() {
  if (getCall() || getGroupCall()) return;
  const silent: string[] = [];
  await Promise.all(
    (await db.contacts.toArray()).map(async (c) => {
      const service = getConnection(c.conversationId);
      if (service?.state !== "connected" || (await service.probe())) return;
      service.sendExt({ type: "renew" });
      removeConnection(c.conversationId);
      silent.push(c.id);
    }),
  );
  if (!silent.length) return;
  for (const id of silent) {
    links.get(id)?.stop.then((stop) => stop());
    links.delete(id);
  }
  await syncContacts();
}

async function rebuildNow() {
  for (const c of await db.contacts.toArray()) {
    const service = getConnection(c.conversationId);
    if (service?.state !== "connected") continue;
    service.sendExt({ type: "renew" });
    removeConnection(c.conversationId);
  }
  for (const [id, link] of links) {
    link.stop.then((stop) => stop());
    links.delete(id);
  }
  await syncContacts();
}

/** Connects everyone afresh, so a new network mode takes effect. A call is left
 * alone and this happens when it ends; returns false then. */
export const rebuildConnections = idleRunner(
  () => Boolean(getCall() || getGroupCall()),
  [subscribeCall, subscribeGroupCall],
  rebuildNow,
  1000,
);

const WAIT_MS = 9000;

/** What the refresh buttons do. Asking for one chat rebuilds its connection even
 * if it looks alive, which clears one that has silently died. */
export async function refreshContacts(conversationId?: string): Promise<{ online: number; total: number }> {
  const wanted = (await db.contacts.toArray()).filter((c) => !conversationId || c.conversationId === conversationId);
  // Never pull the connection out from under a call.
  if (conversationId && getCall()?.conversationId !== conversationId && !getGroupCall()) {
    for (const c of wanted) {
      const service = getConnection(c.conversationId);
      if (service?.state !== "connected") continue;
      // Tell them too, or they may keep holding the old one.
      service.sendExt({ type: "renew" });
      setTimeout(() => removeConnection(c.conversationId), 200);
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  await reconnectContacts(true);
  const online = () => wanted.filter((c) => getConnection(c.conversationId)?.state === "connected").length;
  const until = Date.now() + WAIT_MS;
  while (online() < wanted.length && Date.now() < until) await new Promise((resolve) => setTimeout(resolve, 300));
  return { online: online(), total: wanted.length };
}

export async function removeContact(conversationId: string, block = false) {
  const contact = await db.contacts.where("conversationId").equals(conversationId).first();
  removeConnection(conversationId);
  if (!contact) return false;
  if (block) {
    const conversation = await db.conversations.get(conversationId);
    await db.blockedUsers.put({ id: contact.id, nickname: conversation?.peerNickname ?? "Contact", blockedAt: Date.now() });
  }
  await db.contacts.delete(contact.id);
  await syncContacts();
  return true;
}

async function conversationFor(peerId: string) {
  return (await db.contacts.get(peerId))?.conversationId ?? crypto.randomUUID();
}

/** A different device is joining a chat: unlink the old one, and never hand it
 * messages that were written for the old one. */
async function takeOver(conversationId: string, peerId: string) {
  const old = (await db.contacts.where("conversationId").equals(conversationId).toArray()).filter((c) => c.id !== peerId);
  if (!old.length) return;
  await db.messages
    .where("conversationId")
    .equals(conversationId)
    .modify((m) => {
      if (m.sender !== "me") return;
      if (m.status === "queued" || m.status === "sending" || m.status === "sent") m.status = "failed";
      m.sync = false;
    });
  await db.contacts.bulkDelete(old.map((c) => c.id));
}

export async function remember(peerId: string, secret: string, conversationId: string, service: WebRTCService) {
  held.delete(peerId);
  await rememberOwnFingerprint(service);
  const { remote } = service.fingerprints();
  // One chat, one device: whatever was linked to this chat before is dropped.
  await db.contacts.where("conversationId").equals(conversationId).filter((c) => c.id !== peerId).delete();
  // Asked here too, because pairing follows a tap, which some browsers require.
  keepData();
  await db.contacts.put({ id: peerId, secret, conversationId, addedAt: Date.now(), fingerprint: remote });
  await syncContacts();
}

interface Card {
  name: string;
  avatar?: string;
}

async function myCard() {
  const profile = await db.profile.get("local");
  const avatar = profile?.visibility.avatar ? profile.avatarDataUrl : undefined;
  return { type: "hello", name: profile?.displayName ?? "Someone", avatar: avatar && avatar.length < 180000 ? avatar : undefined };
}

const readCard = (body: ExtBody): Card => ({
  name: String(body.name ?? "").trim().slice(0, 40) || "Someone",
  avatar: typeof body.avatar === "string" && /^data:image\/(png|jpeg|gif|webp);base64,/.test(body.avatar) && body.avatar.length < 180000 ? body.avatar : undefined,
});

async function safetyFor(service: WebRTCService) {
  const { local, remote } = service.fingerprints();
  return local && remote ? safetyCode(local, remote) : undefined;
}

/** A contact whose device id is being used with a different key. */
async function changedContact(peerId: string, service: WebRTCService) {
  const known = await db.contacts.get(peerId);
  const { remote } = service.fingerprints();
  return known?.fingerprint && remote && known.fingerprint !== remote ? known : undefined;
}

async function nameOf(conversationId: string) {
  const conversation = await db.conversations.get(conversationId);
  return conversation ? chatName(conversation) : "this contact";
}

/** Puts the person into their chat, creating it under the name they gave now.
 * The name stays until you choose to update it. */
async function fileContact(conversationId: string, card: Card | undefined) {
  if (await db.conversations.get(conversationId)) await db.conversations.update(conversationId, { hidden: false });
  else {
    await db.conversations.add({ id: conversationId, peerNickname: card?.name ?? "Connecting…", peerAvatarDataUrl: card?.avatar, sharedInterests: [], startedAt: Date.now() });
  }
}

/** The person who made the code decides who gets in. */
async function admit(service: WebRTCService, peerId: string, target: string | undefined, onPaired: (id: string) => void, onPhase?: (phase: LinkPhase) => void) {
  let card: Card | undefined;
  let heard: () => void = () => {};
  const greeting = new Promise<void>((resolve) => (heard = resolve));
  const off = service.ext.on((body) => {
    if (body.type !== "hello") return;
    card = readCard(body);
    heard();
  });
  // Older versions of the app don't introduce themselves.
  await Promise.race([greeting, new Promise((resolve) => setTimeout(resolve, 8000))]);
  off();

  const known = await db.contacts.get(peerId);
  const changed = await changedContact(peerId, service);
  // A contact with the same key, using their own chat's code or a general one.
  let decision: Decision | null = known && !changed && (!target || target === known.conversationId) ? {} : null;
  if (!decision) {
    const onlyChat = changed?.conversationId ?? target;
    onPhase?.("approval");
    decision = await askApproval(
      {
        name: card?.name ?? "Someone (older app version)",
        avatar: card?.avatar,
        safety: await safetyFor(service),
        only: onlyChat ? { conversationId: onlyChat, name: await nameOf(onlyChat), reason: changed ? "changed" : "reconnect" } : undefined,
      },
      (cancel) => service.onStateChange((state) => (state === "closed" || state === "failed") && cancel()),
    );
  }
  if (!decision) {
    service.sendExt({ type: "refused" });
    setTimeout(() => service.close(), 500);
    onPhase?.("declined");
    return;
  }

  const conversationId = decision.replace ?? (await conversationFor(peerId));
  if (decision.replace) await takeOver(decision.replace, peerId);
  await fileContact(conversationId, card);
  const secret = generateCode() + generateCode() + generateCode() + generateCode();
  await openConversation(conversationId, service);
  await remember(peerId, secret, conversationId, service);
  service.sendExt(await myCard());
  service.sendContact(secret);
  if (decision.sendHistory) await sendHistory(service, conversationId);
  onPaired(conversationId);
}

/** The person joining introduces themselves and waits to be accepted. */
async function join(service: WebRTCService, peerId: string, onPaired: (id: string) => void, onPhase?: (phase: LinkPhase) => void) {
  let card: Card | undefined;
  let done = false;
  const refuse = () => {
    if (done) return;
    done = true;
    onPhase?.("declined");
    service.close();
  };
  const off = service.ext.on((body) => {
    if (body.type === "hello") card = readCard(body);
    else if (body.type === "refused") refuse();
  });
  service.onStateChange((state) => (state === "closed" || state === "failed") && !done && refuse());
  const offSecret = service.contacts.on(async (secret) => {
    // First, so what follows waits for the chat to be ready.
    off();
    offSecret?.();
    done = true;
    const changed = await changedContact(peerId, service);
    if (changed) {
      const name = await nameOf(changed.conversationId);
      const ok = await askApproval(
        { name: card?.name ?? name, avatar: card?.avatar, safety: await safetyFor(service), only: { conversationId: changed.conversationId, name, reason: "changed" } },
        (cancel) => service.onStateChange((state) => state === "closed" && cancel()),
      );
      if (!ok) return service.close();
    }
    const conversationId = await conversationFor(peerId);
    await fileContact(conversationId, card);
    expectHistory(conversationId);
    await remember(peerId, secret, conversationId, service);
    await openConversation(conversationId, service);
    onPaired(conversationId);
  });
  setWaitingCode(await safetyFor(service));
  onPhase?.("approval");
  service.sendExt(await myCard());
}

/** Pair with someone using a short code. The host creates it, the guest types
 * it in. Returns a cancel function; the code works once. */
export async function pair(
  code: string,
  role: "host" | "guest",
  onPaired: (conversationId: string) => void,
  onPhase?: (phase: LinkPhase) => void,
  /** Made from inside this chat, to bring that person back. */
  target?: string,
): Promise<() => void> {
  let joined: WebRTCService | undefined;
  let paired = false;
  const done = (conversationId: string) => {
    paired = true;
    onPaired(conversationId);
  };
  const stop = await linkPeer({
    secret: `pair/${code}`,
    role,
    onPhase,
    accept: async (peerId) => !(await isBlocked(peerId)),
    onConnected: async (service, peerId) => {
      stop();
      joined = service;
      await rememberOwnFingerprint(service);
      if (role === "host") await admit(service, peerId, target, done, onPhase);
      else await join(service, peerId, done, onPhase);
    },
  });
  return () => {
    stop();
    if (!paired) joined?.close();
  };
}
