import { db } from "@/services/storage/db";
import { getConnection, registerConnection, removeConnection } from "@/services/webrtc/activeConnections";
import type { WebRTCService } from "@/services/webrtc/WebRTCService";
import { generateCode } from "@/services/signaling/crypto";
import { deviceId } from "./identity";
import { linkPeer } from "./link";
import { bindSession } from "./session";

const links = new Map<string, { secret: string; stop: Promise<() => void> }>();

const isBlocked = async (peerId: string) => (await db.blockedUsers.get(peerId)) !== undefined;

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
        isLive: () => getConnection(c.conversationId)?.state === "connected",
        accept: (peerId) => peerId === c.id,
        onConnected: (service) => {
          openConversation(c.conversationId, service);
        },
      }),
    });
  }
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

async function remember(peerId: string, secret: string, conversationId: string) {
  await db.contacts.put({ id: peerId, secret, conversationId, addedAt: Date.now() });
  await syncContacts();
}

/** Pair with someone using a short code. The host creates it, the guest types
 * it in. Returns a cancel function; the code works once. */
export async function pair(
  code: string,
  role: "host" | "guest",
  onPaired: (conversationId: string) => void,
): Promise<() => void> {
  const stop = await linkPeer({
    secret: `pair/${code}`,
    role,
    accept: async (peerId) => !(await isBlocked(peerId)),
    onConnected: async (service, peerId) => {
      stop();
      const conversationId = await conversationFor(peerId);
      if (role === "guest") {
        service.contacts.on((secret) => remember(peerId, secret, conversationId));
      }
      await openConversation(conversationId, service);
      if (role === "host") {
        const secret = generateCode() + generateCode() + generateCode() + generateCode();
        await remember(peerId, secret, conversationId);
        service.sendContact(secret);
      }
      onPaired(conversationId);
    },
  });
  return stop;
}
