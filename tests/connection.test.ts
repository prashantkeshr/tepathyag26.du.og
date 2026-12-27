import { test } from "node:test";
import assert from "node:assert/strict";
import { FakePeer, FakeChannel } from "./fakeRtc.mjs";
import { WebRTCService } from "@/services/webrtc/WebRTCService";
import { filterLocal, setLocalNetwork } from "@/services/webrtc/localNetwork";

globalThis.RTCPeerConnection = FakePeer as never;

async function connected() {
  const service = new WebRTCService();
  await service.createOffer();
  const peer = FakePeer.last as FakePeer;
  const channel = peer.channels[0] as FakeChannel;
  peer.becomes("connected");
  return { service, peer, channel };
}

test("a connection that recovers from a blip counts as connected again", async () => {
  const { service, peer } = await connected();
  peer.becomes("disconnected");
  assert.equal(service.state, "reconnecting");
  peer.becomes("connected");
  assert.equal(service.state, "connected");
});

test("a message is acknowledged only when the app says it is stored", async () => {
  const { service, channel } = await connected();
  const got: string[] = [];
  service.chats.on((c) => got.push(c.text));
  channel.receive({ kind: "chat", id: "m1", text: "hi", isCode: false });
  assert.deepEqual(got, ["hi"]);
  assert.equal(channel.sent.filter((m) => m.kind === "ack").length, 0);
  service.sendAck("m1");
  assert.equal(channel.sent.filter((m) => m.kind === "ack").length, 1);
});

test("a ping is answered, and a goodbye closes at once", async () => {
  const { service, channel } = await connected();
  channel.receive({ kind: "ping" });
  assert.equal(channel.sent.at(-1).kind, "pong");
  channel.receive({ kind: "ext", body: { type: "renew" } });
  assert.equal(service.state, "closed");
});

test("local addresses are left out unless the setting is on", () => {
  const sdp = "v=0\r\na=candidate:1 1 udp 2 abc.local 5000 typ host\r\na=candidate:2 1 udp 1 203.0.113.5 6000 typ srflx\r\n";
  setLocalNetwork(false);
  assert.equal(filterLocal({ type: "offer", sdp }).sdp, "v=0\r\na=candidate:2 1 udp 1 203.0.113.5 6000 typ srflx\r\n");
  setLocalNetwork(true);
  assert.equal(filterLocal({ type: "offer", sdp }).sdp, sdp);
});
