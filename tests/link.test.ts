import { test } from "node:test";
import assert from "node:assert/strict";
import { linkPeer } from "@/services/contacts/link";

type Message = Record<string, unknown>;

/** Signalling in memory, able to lose chosen messages. */
function room(lose: (m: Message) => boolean = () => false) {
  const members: ((m: Message) => void)[] = [];
  return (_room: unknown, onMessage: (m: Message) => void, onReady?: () => void) => {
    members.push(onMessage);
    setTimeout(() => onReady?.(), 10);
    return {
      send(m: Message) {
        if (lose(m)) return;
        for (const other of members) if (other !== onMessage) setTimeout(() => other({ ...m }), 5);
      },
      close() {
        const at = members.indexOf(onMessage);
        if (at >= 0) members.splice(at, 1);
      },
    };
  };
}

/** A connection that opens once offer and answer have both crossed. */
function fakeService() {
  let opened = () => {};
  const open = () => setTimeout(() => opened(), 5);
  return {
    state: "connecting",
    onOpen: (h: () => void) => (opened = h),
    createOffer: async () => "offer",
    createAnswer: async () => {
      // The joining side opens when the other accepts.
      pending.push(open);
      return "answer";
    },
    acceptAnswer: async () => {
      open();
      pending.splice(0).forEach((o) => o());
    },
    close() {
      this.state = "closed";
    },
  };
}
const pending: (() => void)[] = [];

async function connect(signaling: ReturnType<typeof room>, limit: number) {
  const started = Date.now();
  let done!: () => void;
  const connected = new Promise<void>((r) => (done = r));
  const options = { secret: "t", signaling: signaling as never, createService: () => fakeService() as never };
  const host = await linkPeer({ ...options, role: "host", onConnected: () => {} });
  const guest = await linkPeer({ ...options, role: "guest", onConnected: () => done() });
  const inTime = await Promise.race([connected.then(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), limit))]);
  host();
  guest();
  return { inTime, ms: Date.now() - started };
}

test("two sides find each other", async () => {
  assert.equal((await connect(room(), 3000)).inTime, true);
});

test("a lost answer is sent again within seconds", async () => {
  let lost = false;
  const result = await connect(
    room((m) => m.t === "answer" && !lost && (lost = true)),
    5000,
  );
  assert.equal(result.inTime, true);
  assert.equal(lost, true);
});

test("a lost offer is sent again within seconds", async () => {
  let lost = false;
  const result = await connect(
    room((m) => m.t === "offer" && !lost && (lost = true)),
    5000,
  );
  assert.equal(result.inTime, true);
});

test("each side learns the other's network mode", async () => {
  const signaling = room();
  const heard: string[] = [];
  const options = { secret: "m", signaling: signaling as never, createService: () => fakeService() as never, onConnected: () => {} };
  const host = await linkPeer({ ...options, role: "host", onSignal: (mode) => heard.push(`host:${mode}`) });
  const guest = await linkPeer({ ...options, role: "guest", onSignal: (mode) => heard.push(`guest:${mode}`) });
  await new Promise((r) => setTimeout(r, 300));
  host();
  guest();
  assert.ok(heard.includes("host:internet"), heard.join());
  assert.ok(heard.includes("guest:internet"), heard.join());
});
