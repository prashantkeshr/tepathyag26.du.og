/** What must happen for a live connection whether or not its chat is on screen:
 * store incoming messages and files, apply receipts, flush the outbox. */
import { db, type MessageRecord } from "@/services/storage/db";
import { isViewing, raiseAlert } from "@/services/alerts/alerts";
import { attachCalls } from "@/services/calls/calls";
import { parseIntroMessage, buildIntroMessage } from "@/services/webrtc/introMessage";
import type { IntroMessage } from "@/services/webrtc/introMessage";
import type { WebRTCService } from "@/services/webrtc/WebRTCService";
import { profileKey } from "@/utils/chatName";
import { bindSocial } from "@/services/social/bind";
import { acknowledgeGroup, receiveGroupMessage } from "@/services/social/groups";
import { getPref } from "@/utils/preferences";

const bound = new WeakSet<WebRTCService>();

type Incoming = Pick<MessageRecord, "conversationId" | "text" | "isCode" | "attachment" | "remoteId">;

async function addIncoming(record: Incoming) {
  // A sender retries anything unacknowledged, so the same message can arrive twice.
  const added = await db.transaction("rw", db.messages, async () => {
    const duplicate =
      record.remoteId !== undefined &&
      (await db.messages
        .where("conversationId")
        .equals(record.conversationId)
        .filter((m) => m.remoteId === record.remoteId)
        .count()) > 0;
    if (!duplicate) {
      await db.messages.add({
        ...record,
        id: crypto.randomUUID(),
        sender: "peer",
        reactions: [],
        createdAt: Date.now(),
        unread: !isViewing(record.conversationId),
      });
    }
    return !duplicate;
  });
  if (added) raiseAlert({ conversationId: record.conversationId, text: record.text });
}

/** Finds a message by the id its author gave it. */
const byAuthorId = (conversationId: string, id: string, author: "me" | "peer") =>
  db.messages
    .where("conversationId")
    .equals(conversationId)
    .filter((m) => m.sender === author && (author === "me" ? m.id : m.remoteId) === id);

/** Sends reactions and deletions the other side hasn't had yet. */
export async function flushChanges(conversationId: string, service: WebRTCService) {
  const changed = await db.messages
    .where("conversationId")
    .equals(conversationId)
    .filter((m) => m.sync === true)
    .toArray();
  for (const m of changed) {
    const mine = m.sender === "me";
    const target = mine ? m.id : m.remoteId;
    let sent = true;
    if (target && m.deleted) sent = service.sendRemoval(target);
    else if (target) {
      if (mine && m.edited) sent = service.sendEdit(target, m.text);
      sent = sent && service.sendReaction(target, mine, m.reactions[0] ?? "");
    }
    if (!sent) return;
    await db.messages.update(m.id, { sync: false });
  }
}

/** Tells them which of their messages you've seen, unless you've turned that off. */
export async function sendReadReceipts(conversationId: string, service: WebRTCService) {
  const seen = await db.messages
    .where("conversationId")
    .equals(conversationId)
    .filter((m) => m.sender === "peer" && !!m.remoteId && m.unread !== true && !m.readSent)
    .toArray();
  if (!seen.length) return;
  if (getPref("receipts", "on") === "on" && !service.sendRead(seen.map((m) => m.remoteId!))) return;
  await db.messages.where("id").anyOf(seen.map((m) => m.id)).modify({ readSent: true });
}

export async function flushOutbox(conversationId: string, service: WebRTCService) {
  const pending = await db.messages
    .where("conversationId")
    .equals(conversationId)
    .filter((m) => m.sender === "me" && (m.status === "queued" || m.status === "sending" || m.status === "sent"))
    .sortBy("createdAt");
  for (const m of pending) {
    try {
      if (m.attachment) {
        const { name, mime, voice, blob } = m.attachment;
        await service.sendFile({ id: m.id, name, mime, voice, blob });
      } else if (!service.sendChat(m.id, m.text, m.isCode === true)) {
        return;
      }
      await db.messages.where("id").equals(m.id).modify((r) => {
        if (r.status !== "delivered" && r.status !== "read") r.status = "sent";
      });
    } catch {
      return; // connection dropped; the rest stays queued
    }
  }
}

const couldNotSave = (conversationId: string) =>
  raiseAlert({ conversationId, text: "Couldn't save a message from them. Free up space and they'll send it again." });

/** A saved contact keeps the name and photo you accepted them with. A change
 * on their side is only offered. */
async function applyIntro(conversationId: string, intro: IntroMessage, own: string[]) {
  const conversation = await db.conversations.get(conversationId);
  if (!conversation) return;
  const sharedInterests = Array.isArray(intro.interests) ? intro.interests.filter((i) => own.includes(i)) : [];
  const name = String(intro.displayName).slice(0, 40);
  const avatar = intro.avatarDataUrl;
  const saved = (await db.contacts.where("conversationId").equals(conversationId).count()) > 0;
  if (!saved || conversation.peerNickname === "Connecting…") {
    await db.conversations.update(conversationId, { peerNickname: name, peerAvatarDataUrl: avatar, sharedInterests });
    return;
  }
  const same = name === conversation.peerNickname && (!avatar || avatar === conversation.peerAvatarDataUrl);
  const offered = same || profileKey(name, avatar) === conversation.keptProfile ? undefined : { name, avatar };
  await db.conversations.update(conversationId, { offered, sharedInterests });
}

/** Call once a connection's data channel is open. */
export async function bindSession(conversationId: string, service: WebRTCService) {
  if (bound.has(service)) return;
  bound.add(service);
  const profile = await db.profile.get("local");

  service.onMessage((text) => {
    const intro = parseIntroMessage(text);
    if (!intro) {
      addIncoming({ conversationId, text });
      return;
    }
    applyIntro(conversationId, intro, profile?.interests ?? []);
  });
  service.chats.on((chat) => {
    addIncoming({ conversationId, remoteId: chat.id, text: chat.text, isCode: chat.isCode }).then(
      () => service.sendAck(chat.id),
      () => couldNotSave(conversationId),
    );
  });
  service.files.on(async ({ id, name, mime, size, voice, blob, group }) => {
    if (group) {
      const from = await db.contacts.where("conversationId").equals(conversationId).first();
      try {
        if (from) {
          await receiveGroupMessage(from.id, group, {
            remoteId: id,
            text: voice ? "Voice message" : name,
            attachment: { name, mime, size, voice, blob },
          });
        }
        service.sendAck(id);
      } catch {
        couldNotSave(conversationId);
      }
      return;
    }
    addIncoming({
      conversationId,
      remoteId: id,
      text: voice ? "Voice message" : name,
      attachment: { name, mime, size, voice, blob },
    }).then(
      () => service.sendAck(id),
      () => couldNotSave(conversationId),
    );
  });
  service.acks.on(async (id) => {
    const from = await db.contacts.where("conversationId").equals(conversationId).first();
    if (from && (await db.messages.get(id))?.pending) return acknowledgeGroup(from.id, id);
    db.messages.where("id").equals(id).modify((m) => {
      if (m.status !== "read") m.status = "delivered";
    });
  });
  service.reactions.on(({ target, mine, emoji }) => {
    // "Mine" is from their side: a message they wrote is the peer's here.
    byAuthorId(conversationId, target, mine ? "peer" : "me").modify((m) => {
      m.peerReaction = emoji || undefined;
    });
  });
  service.removals.on((target) => {
    // Only ever their own messages.
    byAuthorId(conversationId, target, "peer").modify((m) => {
      m.deleted = true;
      m.text = "This message was deleted";
      m.reactions = [];
      delete m.attachment;
      delete m.peerReaction;
    });
  });
  service.edits.on(({ target, text }) => {
    byAuthorId(conversationId, target, "peer").modify((m) => {
      if (m.deleted || m.attachment || m.call) return;
      m.text = text;
      m.edited = true;
    });
  });
  service.reads.on((ids) => {
    db.messages
      .where("id")
      .anyOf(ids)
      .modify((m) => {
        if (m.conversationId === conversationId && m.sender === "me") m.status = "read";
      });
  });
  attachCalls(conversationId, service);
  // Send what piled up while a shaky connection was away.
  service.onStateChange((state) => {
    if (state === "connected") flushOutbox(conversationId, service).then(() => flushChanges(conversationId, service));
  });
  // Not awaited: it may be sending files.
  bindSocial(conversationId, service);

  if (profile) {
    service.send(
      buildIntroMessage(profile.displayName, profile.interests, profile.visibility.avatar ? profile.avatarDataUrl : undefined),
    );
  }
  await flushOutbox(conversationId, service);
  await flushChanges(conversationId, service);
}
