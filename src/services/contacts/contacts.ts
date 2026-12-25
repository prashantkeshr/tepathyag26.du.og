import { db } from "@/services/storage/db";
import { getConnection, registerConnection, removeConnection } from "@/services/webrtc/activeConnections";
import type { WebRTCService } from "@/services/webrtc/WebRTCService";
import { generateCode } from "@/services/signaling/crypto";
import { deviceId } from "./identity";
import { linkPeer, type LinkPhase } from "./link";
import { bindSession } from "./session";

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
        onConnected: async (service) => {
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
  for (const c of await db.contacts.toArray()) {
    const link = links.get(c.id);
    if (!link || getConnection(c.conversationId)?.state === "connected") continue;
    links.delete(c.id);
    link.stop.then((stop) => stop());
  }
  await syncContacts();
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

// Pairing again with a fresh code is itself a confirmation, so it re-pins.
async function remember(peerId: string, secret: string, conversationId: string, service: WebRTCService) {
  held.delete(peerId);
  await rememberOwnFingerprint(service);
  const { remote } = service.fingerprints();
  await db.contacts.put({ id: peerId, secret, conversationId, addedAt: Date.now(), fingerprint: remote });
  await syncContacts();
}

/** Pair with someone using a short code. The host creates it, the guest types
 * it in. Returns a cancel function; the code works once. */
export async function pair(
  code: string,
  role: "host" | "guest",
  onPaired: (conversationId: string) => void,
  onPhase?: (phase: LinkPhase) => void,
  /** Put them into this chat instead of their usual or a new one. */
  target?: string,
): Promise<() => void> {
  const stop = await linkPeer({
    secret: `pair/${code}`,
    role,
    onPhase,
    accept: async (peerId) => !(await isBlocked(peerId)),
    onConnected: async (service, peerId) => {
      stop();
      const conversationId = target ?? (await conversationFor(peerId));
      if (target) await takeOver(target, peerId);
      // Pairing on purpose with a group member gives them their own chat.
      await db.conversations.where("id").equals(conversationId).modify({ hidden: false });
      if (role === "guest") {
        service.contacts.on((secret) => remember(peerId, secret, conversationId, service));
      }
      await openConversation(conversationId, service);
      if (role === "host") {
        const secret = generateCode() + generateCode() + generateCode() + generateCode();
        await remember(peerId, secret, conversationId, service);
        service.sendContact(secret);
      }
      onPaired(conversationId);
    },
  });
  return stop;
}
