import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { backupDue, noteBackup, snoozeBackup } from "@/services/backup/reminder";

const DAY = 86_400_000;
const now = 1000 * DAY;
beforeEach(() => localStorage.clear());

test("nothing to remind about without contacts, or on the first days", () => {
  assert.equal(backupDue(undefined, now), false);
  assert.equal(backupDue(now - DAY, now), false);
  assert.equal(backupDue(now - 4 * DAY, now), true);
});

test("a backup quietens it for two weeks, and Later for one", () => {
  noteBackup(now);
  assert.equal(backupDue(now - 30 * DAY, now + 13 * DAY), false);
  assert.equal(backupDue(now - 30 * DAY, now + 15 * DAY), true);
  snoozeBackup(now + 15 * DAY);
  assert.equal(backupDue(now - 30 * DAY, now + 21 * DAY), false);
  assert.equal(backupDue(now - 30 * DAY, now + 23 * DAY), true);
});
