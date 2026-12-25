/** Password-locked export of everything on this device. The file holds the
 * secrets that let contacts reconnect, so it is never written unencrypted.
 *
 * The device certificate is left out (its private key stays in the browser),
 * so after moving devices, contacts are asked to confirm the new identity. */
import { db, type MessageRecord } from "@/services/storage/db";
import { deviceId } from "@/services/contacts/identity";

const MAGIC = "TPBK1";
const ITERATIONS = 600000;
export const MIN_PASSWORD = 8;

const TABLES = ["profile", "conversations", "messages", "contacts", "statuses", "savedPeople", "ideas", "blockedUsers", "reports"] as const;
type TableName = (typeof TABLES)[number];
type Row = Record<string, unknown> & { id: string };

interface Backup {
  version: 1;
  createdAt: number;
  deviceId: string;
  turn: string | null;
  tables: Record<TableName, Row[]>;
}

export interface RestoreSummary {
  added: Partial<Record<TableName, number>>;
  /** False when this device already had contacts and kept its own id, so the
   * restored contacts need pairing again. */
  contactsWillReconnect: boolean;
}

async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: ITERATIONS },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

const toDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

export async function createBackup(password: string, includeFiles: boolean): Promise<Blob> {
  const tables = {} as Backup["tables"];
  for (const name of TABLES) tables[name] = (await db.table(name).toArray()) as Row[];

  tables.messages = await Promise.all(
    (tables.messages as unknown as MessageRecord[]).map(async (m) => {
      if (!m.attachment) return m as unknown as Row;
      const { blob, ...meta } = m.attachment;
      if (!includeFiles) {
        const { attachment: _left, ...rest } = m;
        return { ...rest, text: `${meta.name} (file not included in backup)` } as unknown as Row;
      }
      return { ...m, attachment: { ...meta, data: await toDataUrl(blob) } } as unknown as Row;
    }),
  );

  const backup: Backup = {
    version: 1,
    createdAt: Date.now(),
    deviceId: deviceId(),
    turn: localStorage.getItem("telepathy:turn"),
    tables,
  };
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await deriveKey(password, salt),
    new TextEncoder().encode(JSON.stringify(backup)),
  );
  return new Blob([MAGIC, salt, iv, sealed], { type: "application/octet-stream" });
}

async function openBackup(file: Blob, password: string): Promise<Backup> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (new TextDecoder().decode(bytes.subarray(0, 5)) !== MAGIC) throw new Error("That isn't a Telepathy backup file.");
  let plain: ArrayBuffer;
  try {
    const key = await deriveKey(password, bytes.slice(5, 21));
    plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(21, 33) }, key, bytes.slice(33));
  } catch {
    throw new Error("Wrong password, or the file is damaged.");
  }
  const backup = JSON.parse(new TextDecoder().decode(plain)) as Backup;
  if (backup.version !== 1) throw new Error("This backup comes from a newer version of Telepathy.");
  return backup;
}

/** Adds what's missing. Nothing already on this device is overwritten. */
export async function restoreBackup(file: Blob, password: string): Promise<RestoreSummary> {
  const backup = await openBackup(file, password);

  for (const row of backup.tables.messages ?? []) {
    const attachment = row.attachment as { data?: string; mime: string; blob?: Blob } | undefined;
    if (!attachment?.data) continue;
    const base64 = attachment.data.slice(attachment.data.indexOf(",") + 1);
    attachment.blob = new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: attachment.mime });
    delete attachment.data;
  }

  // Contacts recognise this device by its id, so take the old one unless
  // there are already contacts here that know the current one.
  const fresh = (await db.contacts.count()) === 0;
  const sameDevice = backup.deviceId === localStorage.getItem("telepathy:device");

  const added: RestoreSummary["added"] = {};
  await db.transaction("rw", TABLES.map((t) => db.table(t)), async () => {
    for (const name of TABLES) {
      const rows = (backup.tables[name] ?? []).filter((r) => typeof r?.id === "string");
      const existing = await db.table(name).bulkGet(rows.map((r) => r.id));
      const missing = rows.filter((_, i) => existing[i] === undefined);
      await db.table(name).bulkAdd(missing);
      added[name] = missing.length;
    }
  });

  if (fresh && typeof backup.deviceId === "string") localStorage.setItem("telepathy:device", backup.deviceId);
  if (backup.turn && !localStorage.getItem("telepathy:turn")) localStorage.setItem("telepathy:turn", backup.turn);

  return { added, contactsWillReconnect: fresh || sameDevice };
}
