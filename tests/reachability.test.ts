import { test } from "node:test";
import assert from "node:assert/strict";
import { advise } from "@/services/contacts/reachability";

const now = 1_000_000;
const seen = (mode: "auto" | "internet" | "local", failures = 0) => ({ at: now, mode, failures });

test("says they aren't there when nothing has been heard lately", () => {
  assert.match(advise("auto", undefined, now).text, /Waiting for them/);
  assert.match(advise("auto", { at: now - 60_000, mode: "auto", failures: 3 }, now).text, /Waiting for them/);
});

test("modes that can never connect are named at once", () => {
  for (const [mine, theirs] of [["internet", "local"], ["local", "internet"]] as const) {
    const advice = advise(mine, seen(theirs), now);
    assert.match(advice.text, /can't connect/);
    assert.equal(advice.offerAuto, true);
  }
});

test("Auto is suggested after a failure only where it would help", () => {
  assert.equal(advise("local", seen("local", 1), now).offerAuto, true);
  assert.equal(advise("internet", seen("internet", 1), now).offerAuto, true);
  assert.equal(advise("auto", seen("auto", 1), now).offerAuto, false);
  assert.match(advise("internet", seen("internet"), now).text, /Connecting/);
});

test("an internet-only device is never told to use Auto", () => {
  for (const theirs of ["auto", "internet", "local"] as const) {
    const advice = advise("internet", seen(theirs, 2), now, true);
    assert.equal(advice.offerAuto, false);
    assert.doesNotMatch(advice.text, /you both need Auto|One of you/);
  }
});
