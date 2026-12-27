/** When to suggest a backup: a while after the first contact, then now and then. */
import { getPref, setPref } from "@/utils/preferences";

const DAY = 86_400_000;
const FIRST_AFTER = 3 * DAY;
const AGAIN_AFTER = 14 * DAY;
const SNOOZE = 7 * DAY;

export const noteBackup = (now = Date.now()) => setPref("backup-at", String(now));
export const snoozeBackup = (now = Date.now()) => setPref("backup-later", String(now + SNOOZE));

export function backupDue(firstContactAt: number | undefined, now = Date.now()) {
  if (firstContactAt === undefined || now < Number(getPref("backup-later", "0"))) return false;
  const last = Number(getPref("backup-at", "0"));
  return last ? now - last > AGAIN_AFTER : now - firstContactAt > FIRST_AFTER;
}
