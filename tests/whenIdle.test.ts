import { test } from "node:test";
import assert from "node:assert/strict";
import { idleRunner } from "@/services/calls/whenIdle";

test("a change made during a call is applied once the call ends", async () => {
  let inCall = true;
  let ran = 0;
  const listeners = new Set<() => void>();
  const subscribe = (l: () => void) => {
    listeners.add(l);
    return () => void listeners.delete(l);
  };
  const run = idleRunner(() => inCall, [subscribe], () => ran++);
  assert.equal(run(), false);
  assert.equal(run(), false);
  assert.equal(listeners.size, 1, "asking twice waits only once");
  listeners.forEach((l) => l());
  assert.equal(ran, 0, "still in the call");
  inCall = false;
  listeners.forEach((l) => l());
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(ran, 1);
  assert.equal(listeners.size, 0);
});
