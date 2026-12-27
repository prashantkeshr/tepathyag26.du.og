/** Turns someone you're already talking to into a contact, so the two of you
 * reconnect by yourselves. Both sides have to agree. */
import { db } from "@/services/storage/db";
import { generateCode } from "@/services/signaling/crypto";
import type { ExtBody, WebRTCService } from "@/services/webrtc/WebRTCService";
import { chatName } from "@/utils/chatName";
import { getCertificate } from "./certificate";
import { deviceId } from "./identity";
import { askApproval } from "./requests";

type Remember = (peerId: string, secret: string, conversationId: string, service: WebRTCService) => Promise<void>;

/** Connections on which we asked, so an unasked-for "yes" is ignored. */
const asked = new WeakSet<WebRTCService>();

export function askToAdd(service: WebRTCService) {
  asked.add(service);
  return service.sendExt({ type: "add-ask", id: deviceId() });
}

/** A device id is only believed if it isn't already tied to a different key. */
async function acceptable(peerId: string, service: WebRTCService) {
  if (!peerId || peerId === deviceId() || (await db.blockedUsers.get(peerId))) return false;
  const known = await db.contacts.get(peerId);
  return !known || (!!known.fingerprint && known.fingerprint === service.fingerprints().remote);
}

export async function onAddMessage(conversationId: string, body: ExtBody, service: WebRTCService, remember: Remember) {
  const peerId = String(body.id ?? "").slice(0, 64);
  // Without our lasting key the other side couldn't recognise us next time.
  if (!getCertificate() || !(await acceptable(peerId, service))) return;
  const conversation = await db.conversations.get(conversationId);
  if (!conversation) return;

  if (body.type === "add-ask") {
    const name = chatName(conversation);
    const ok = await askApproval(
      { name, avatar: conversation.peerAvatarDataUrl, only: { conversationId, name, reason: "add" } },
      (cancel) => service.onStateChange((state) => state === "closed" && cancel()),
    );
    if (!ok) return void service.sendExt({ type: "add-no" });
    const secret = generateCode() + generateCode() + generateCode() + generateCode();
    // Sent first: remembering starts listening for them with this secret.
    service.sendExt({ type: "add-yes", id: deviceId(), secret });
    await remember(peerId, secret, conversationId, service);
  } else if (body.type === "add-yes" && asked.has(service) && typeof body.secret === "string" && body.secret.length >= 16) {
    asked.delete(service);
    await remember(peerId, body.secret.slice(0, 64), conversationId, service);
  }
}
