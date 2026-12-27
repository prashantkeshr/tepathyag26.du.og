import { test } from "node:test";
import assert from "node:assert/strict";
import { deriveRoom, generateCode, open, parseCode, seal } from "@/services/signaling/crypto";
import { readInvite } from "@/features/connect/invite";

test("a code survives being typed loosely or pasted as a link", () => {
  const code = generateCode();
  assert.equal(parseCode(` ${code.slice(0, 4).toLowerCase()}-${code.slice(4)} `), code);
  assert.equal(readInvite(`https://telepathy.dhurta.com/#join=${code}`), code);
  assert.equal(readInvite("hello there"), null);
});

test("only someone with the same code can read the setup messages", async () => {
  const [a, b, other] = await Promise.all([deriveRoom("pair/AAAA"), deriveRoom("pair/AAAA"), deriveRoom("pair/BBBB")]);
  assert.equal(a.topic, b.topic);
  assert.notEqual(a.topic, other.topic);
  const sealed = await seal(a.key, { t: "join" });
  assert.deepEqual(await open(b.key, sealed), { t: "join" });
  assert.equal(await open(other.key, sealed), null);
});
