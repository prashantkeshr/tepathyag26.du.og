/** A short update your contacts can see for a day. It reaches the ones who are
 * connected, and the rest when they next connect. */
import { db, type StatusRecord } from "@/services/storage/db";
import { connectedServices } from "@/services/webrtc/activeConnections";
import type { ExtBody, WebRTCService } from "@/services/webrtc/WebRTCService";

export const STATUS_LIFE_MS = 24 * 60 * 60 * 1000;
/** Data channels refuse messages much beyond this. */
const MAX_IMAGE_CHARS = 180000;
const IMAGE = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;

const wire = (s: StatusRecord): ExtBody => ({ type: "status", id: s.id, text: s.text, image: s.image, createdAt: s.createdAt });

async function shrink(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  for (let edge = 720; edge >= 240; edge = Math.round(edge * 0.7)) {
    const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL("image/jpeg", 0.7);
    if (data.length <= MAX_IMAGE_CHARS) return data;
  }
  throw new Error("That picture is too large");
}

export async function postStatus(text: string, file?: File) {
  const status: StatusRecord = {
    id: crypto.randomUUID(),
    from: "me",
    text: text.slice(0, 500),
    image: file ? await shrink(file) : undefined,
    createdAt: Date.now(),
  };
  await db.statuses.add(status);
  (await contactServices()).forEach((s) => s.sendExt(wire(status)));
}

export async function deleteStatus(id: string) {
  await db.statuses.delete(id);
  (await contactServices()).forEach((s) => s.sendExt({ type: "status-remove", id }));
}

async function contactServices() {
  const chats = new Set((await db.contacts.toArray()).map((c) => c.conversationId));
  return connectedServices().filter(([id]) => chats.has(id)).map(([, s]) => s);
}

export const pruneStatuses = () => db.statuses.where("createdAt").below(Date.now() - STATUS_LIFE_MS).delete();

export async function sendMyStatuses(service: WebRTCService) {
  await pruneStatuses();
  for (const s of await db.statuses.where("from").equals("me").toArray()) service.sendExt(wire(s));
}

export async function receiveStatus(contactId: string, body: ExtBody) {
  const id = `${contactId}/${String(body.id).slice(0, 64)}`;
  if (body.type === "status-remove") return db.statuses.delete(id);
  const createdAt = Math.min(Number(body.createdAt) || 0, Date.now());
  if (Date.now() - createdAt > STATUS_LIFE_MS) return;
  const image = typeof body.image === "string" && body.image.length <= MAX_IMAGE_CHARS && IMAGE.test(body.image) ? body.image : undefined;
  const existing = await db.statuses.get(id);
  await db.statuses.put({ id, from: contactId, text: String(body.text ?? "").slice(0, 500), image, createdAt, seen: existing?.seen });
}
