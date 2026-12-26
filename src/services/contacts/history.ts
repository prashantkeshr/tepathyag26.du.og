/** Recent messages for someone who is back on a new device or cleared browser.
 * Text only; files are listed by name. */
import { db, type MessageRecord } from "@/services/storage/db";
import type { ExtBody, WebRTCService } from "@/services/webrtc/WebRTCService";

const LIMIT = 100;
const BATCH = 20;
const WINDOW_MS = 60000;

/** Chats that have just been paired from here, and so may receive history. */
const expected = new Map<string, number>();
export const expectHistory = (conversationId: string) => expected.set(conversationId, Date.now() + WINDOW_MS);

export async function sendHistory(service: WebRTCService, conversationId: string) {
  const all = await db.messages.where("conversationId").equals(conversationId).sortBy("createdAt");
  const recent = all.filter((m) => !m.deleted && !m.intro && !m.groupInvite).slice(-LIMIT);
  for (let at = 0; at < recent.length; at += BATCH) {
    const messages = recent.slice(at, at + BATCH).map((m) => ({
      id: m.sender === "peer" ? (m.remoteId ?? m.id) : m.id,
      mine: m.sender === "me",
      text: (m.attachment ? `📎 ${m.attachment.name} (file not resent)` : m.text).slice(0, 4000),
      isCode: m.isCode === true,
      createdAt: m.createdAt,
    }));
    if (!service.sendExt({ type: "history", messages })) return;
  }
  await db.messages.bulkUpdate(recent.filter((m) => m.sender === "me").map((m) => ({ key: m.id, changes: { status: "delivered" as const } })));
}

export async function receiveHistory(conversationId: string, body: ExtBody) {
  if ((expected.get(conversationId) ?? 0) < Date.now() || !Array.isArray(body.messages)) return;
  await db.transaction("rw", db.messages, async () => {
    const have = new Set<string>();
    await db.messages.where("conversationId").equals(conversationId).each((m) => {
      have.add(m.id);
      if (m.remoteId) have.add(m.remoteId);
    });
    const rows: MessageRecord[] = [];
    for (const m of (body.messages as Record<string, unknown>[]).slice(0, BATCH)) {
      const id = String(m?.id).slice(0, 64);
      if (have.has(id)) continue;
      have.add(id);
      // "Mine" is from their side.
      const theirs = m.mine === true;
      rows.push({
        id: theirs ? crypto.randomUUID() : id,
        remoteId: theirs ? id : undefined,
        conversationId,
        sender: theirs ? "peer" : "me",
        status: theirs ? undefined : "delivered",
        sync: false,
        text: String(m.text).slice(0, 4000),
        isCode: m.isCode === true,
        reactions: [],
        createdAt: Math.min(Number(m.createdAt) || Date.now(), Date.now()),
      });
    }
    await db.messages.bulkPut(rows);
  });
}
