/** Introductions and groups. There is no server, so a group message is sent to
 * each member over your own direct connection with them. Where two members
 * don't know each other yet, whoever makes the group hands both the same
 * secret so they can find each other. */
import { db, type ContactRecord, type GroupDef, type MessageRecord } from "@/services/storage/db";
import { generateCode } from "@/services/signaling/crypto";
import { deviceId } from "@/services/contacts/identity";
import { syncContacts } from "@/services/contacts/contacts";
import { getConnection } from "@/services/webrtc/activeConnections";
import { isViewing, raiseAlert } from "@/services/alerts/alerts";
import { chatName } from "@/utils/chatName";
import type { ExtBody, WebRTCService } from "@/services/webrtc/WebRTCService";

export const MAX_MEMBERS = 8;
const newSecret = () => generateCode() + generateCode() + generateCode() + generateCode();
const text = (v: unknown, max: number) => String(v ?? "").slice(0, max);

/** The live connection to a member, if they're online. */
export async function serviceFor(contactId: string): Promise<WebRTCService | undefined> {
  const contact = await db.contacts.get(contactId);
  const service = contact && getConnection(contact.conversationId);
  return service?.state === "connected" ? service : undefined;
}

async function myName() {
  return (await db.profile.get("local"))?.displayName ?? "Someone";
}

/** Remembers someone you were put in touch with, unless you already know them. */
async function addContact(id: string, name: string, secret: string, hidden: boolean) {
  if (id === deviceId() || (await db.blockedUsers.get(id))) return;
  const known = await db.contacts.get(id);
  if (known) {
    if (!hidden) await db.conversations.where("id").equals(known.conversationId).modify({ hidden: false });
    return;
  }
  const conversationId = crypto.randomUUID();
  await db.conversations.add({ id: conversationId, peerNickname: name, sharedInterests: [], startedAt: Date.now(), hidden });
  await db.contacts.add({ id, secret, conversationId, addedAt: Date.now() });
}

function card(conversationId: string, extra: Partial<MessageRecord> & { text: string; sender: "me" | "peer" }) {
  return db.messages.add({
    id: crypto.randomUUID(),
    conversationId,
    reactions: [],
    createdAt: Date.now(),
    unread: extra.sender === "peer" && !isViewing(conversationId),
    ...extra,
  });
}

/** Offers two of your contacts a direct connection to each other. Both must accept. */
export async function introduce(first: ContactRecord, second: ContactRecord): Promise<string | void> {
  const a = await serviceFor(first.id);
  const b = await serviceFor(second.id);
  if (!a || !b) return "Both of them need to be online";
  const [ca, cb] = await db.conversations.bulkGet([first.conversationId, second.conversationId]);
  const secret = newSecret();
  // Their own names, never what you have privately renamed them to.
  a.sendExt({ type: "intro", id: second.id, name: cb!.peerNickname, secret });
  b.sendExt({ type: "intro", id: first.id, name: ca!.peerNickname, secret });
  await card(first.conversationId, { sender: "me", text: `You introduced ${chatName(cb!)}` });
  await card(second.conversationId, { sender: "me", text: `You introduced ${chatName(ca!)}` });
}

export async function acceptIntro(message: MessageRecord) {
  const intro = message.intro;
  if (!intro) return;
  await addContact(intro.id, intro.name, intro.secret, false);
  await db.messages.update(message.id, { intro: { ...intro, accepted: true } });
  await syncContacts();
}

// ---------------------------------------------------------------- groups

export async function createGroup(name: string, members: ContactRecord[]): Promise<{ id: string } | { error: string }> {
  if (!members.length) return { error: "Choose at least one person" };
  if (members.length + 1 > MAX_MEMBERS) return { error: `Groups hold up to ${MAX_MEMBERS} people` };
  const services = await Promise.all(members.map((m) => serviceFor(m.id)));
  if (services.some((s) => !s)) return { error: "Everyone needs to be online to create the group" };
  const chats = await db.conversations.bulkGet(members.map((m) => m.conversationId));
  const group: GroupDef = {
    id: crypto.randomUUID(),
    name: name.trim().slice(0, 40) || "Group",
    members: [
      { id: deviceId(), name: await myName() },
      ...members.map((m, i) => ({ id: m.id, name: chats[i]?.peerNickname ?? "Member" })),
    ],
  };
  // One secret per pair of other members, the same for both of them.
  const secrets = new Map<string, string>();
  const between = (x: string, y: string) => {
    const key = [x, y].sort().join("|");
    if (!secrets.has(key)) secrets.set(key, newSecret());
    return secrets.get(key)!;
  };
  members.forEach((member, i) => {
    const links = Object.fromEntries(members.filter((o) => o.id !== member.id).map((o) => [o.id, between(member.id, o.id)]));
    services[i]!.sendExt({ type: "group-invite", group, links });
  });
  await db.conversations.add({ id: group.id, peerNickname: group.name, sharedInterests: [], startedAt: Date.now(), group });
  return { id: group.id };
}

export async function joinGroup(message: MessageRecord) {
  const invite = message.groupInvite;
  if (!invite) return;
  const { group, links } = invite;
  for (const member of group.members) {
    if (links[member.id]) await addContact(member.id, member.name, links[member.id], true);
  }
  await db.conversations.put({ id: group.id, peerNickname: group.name, sharedInterests: [], startedAt: Date.now(), group });
  await db.messages.update(message.id, { groupInvite: { ...invite, accepted: true } });
  await syncContacts();
}

export async function leaveGroup(group: GroupDef) {
  for (const member of group.members) (await serviceFor(member.id))?.sendExt({ type: "group-leave", group: group.id });
  await db.messages.where("conversationId").equals(group.id).delete();
  await db.conversations.delete(group.id);
}

const others = (group: GroupDef) => group.members.filter((m) => m.id !== deviceId()).map((m) => m.id);

/** Sends what one member hasn't had yet. */
export async function deliverTo(memberId: string, service: WebRTCService) {
  const groups = await db.conversations.filter((c) => !!c.group?.members.some((m) => m.id === memberId)).toArray();
  for (const g of groups) {
    const due = await db.messages
      .where("conversationId")
      .equals(g.id)
      .filter((m) => !!m.pending?.includes(memberId))
      .sortBy("createdAt");
    for (const m of due) {
      try {
        if (m.attachment) {
          const { name, mime, voice, blob } = m.attachment;
          await service.sendFile({ id: m.id, name, mime, voice, blob, group: g.id });
        } else if (!service.sendExt({ type: "group-chat", group: g.id, id: m.id, text: m.text, isCode: m.isCode === true })) {
          return;
        }
        await db.messages.where("id").equals(m.id).modify((r) => {
          if (r.status === "queued" || r.status === "sending") r.status = "sent";
        });
      } catch {
        return;
      }
    }
  }
}

export async function sendToGroup(group: GroupDef, content: Partial<MessageRecord> & { text: string }) {
  await db.messages.add({
    id: crypto.randomUUID(),
    conversationId: group.id,
    sender: "me",
    reactions: [],
    createdAt: Date.now(),
    status: "queued",
    pending: others(group),
    ...content,
  });
  for (const id of others(group)) {
    const service = await serviceFor(id);
    if (service) deliverTo(id, service);
  }
}

export function acknowledgeGroup(memberId: string, messageId: string) {
  return db.messages.where("id").equals(messageId).modify((m) => {
    if (!m.pending) return;
    m.pending = m.pending.filter((p) => p !== memberId);
    if (!m.pending.length) m.status = "delivered";
  });
}

/** Stores a message from a member, ignoring anyone who isn't in the group. */
export async function receiveGroupMessage(
  memberId: string,
  groupId: string,
  content: { remoteId: string; text: string; isCode?: boolean; attachment?: MessageRecord["attachment"] },
) {
  const conversation = await db.conversations.get(groupId);
  // Before you accept, keep what arrives so it's there once you join.
  const group = conversation?.group ?? (await db.messages.filter((m) => m.groupInvite?.group.id === groupId && !m.groupInvite.accepted).first())?.groupInvite?.group;
  const member = group?.members.find((m) => m.id === memberId);
  if (!member) return false;
  const added = await db.transaction("rw", db.messages, async () => {
    const seen = await db.messages.where("conversationId").equals(groupId).filter((m) => m.author === memberId && m.remoteId === content.remoteId).count();
    if (!seen) await card(groupId, { ...content, sender: "peer", author: memberId, unread: !!conversation && !isViewing(groupId) });
    return !seen;
  });
  if (added && conversation) raiseAlert({ conversationId: groupId, text: `${member.name}: ${content.text}` });
  return true;
}

/** Messages about introductions and groups from a connected contact. */
export async function receiveSocial(contact: ContactRecord, conversationId: string, body: ExtBody, service: WebRTCService) {
  if (body.type === "intro") {
    const id = text(body.id, 64);
    const secret = text(body.secret, 64);
    if (!id || id === deviceId() || secret.length < 16) return;
    const name = text(body.name, 40) || "Someone";
    await card(conversationId, { sender: "peer", text: `Introduction to ${name}`, intro: { id, name, secret } });
    raiseAlert({ conversationId, text: `Introduction to ${name}` });
  } else if (body.type === "group-invite") {
    const raw = body.group as GroupDef | undefined;
    if (!raw || !Array.isArray(raw.members) || raw.members.length > MAX_MEMBERS) return;
    const members = raw.members.map((m) => ({ id: text(m?.id, 64), name: text(m?.name, 40) || "Member" }));
    // Both the sender and you have to be in it, and it can't reuse a chat you have.
    if (!members.some((m) => m.id === contact.id) || !members.some((m) => m.id === deviceId())) return;
    const group = { id: text(raw.id, 64), name: text(raw.name, 40) || "Group", members };
    if (!group.id || (await db.conversations.get(group.id))) return;
    const links: Record<string, string> = {};
    for (const [id, secret] of Object.entries((body.links ?? {}) as Record<string, unknown>)) {
      if (members.some((m) => m.id === id) && typeof secret === "string" && secret.length >= 16) links[id] = secret.slice(0, 64);
    }
    await card(conversationId, { sender: "peer", text: `Invitation to ${group.name}`, groupInvite: { group, links } });
    raiseAlert({ conversationId, text: `Invitation to ${group.name}` });
  } else if (body.type === "group-chat") {
    const groupId = text(body.group, 64);
    const remoteId = text(body.id, 64);
    const kept = await receiveGroupMessage(contact.id, groupId, { remoteId, text: String(body.text ?? ""), isCode: body.isCode === true });
    if (kept) service.sendExt({ type: "group-ack", id: remoteId });
  } else if (body.type === "group-ack") {
    await acknowledgeGroup(contact.id, text(body.id, 64));
  } else if (body.type === "group-leave") {
    for (const m of await db.messages.where("conversationId").equals(text(body.group, 64)).filter((m) => !!m.pending?.includes(contact.id)).toArray()) {
      await acknowledgeGroup(contact.id, m.id);
    }
    await db.conversations.where("id").equals(text(body.group, 64)).modify((c) => {
      if (c.group) c.group.members = c.group.members.filter((m) => m.id !== contact.id);
    });
  }
}
