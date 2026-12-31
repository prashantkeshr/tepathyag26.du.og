import { test } from "node:test";
import assert from "node:assert/strict";
import { FakePeer, FakeChannel } from "./fakeRtc.mjs";
import { WebRTCService } from "@/services/webrtc/WebRTCService";
import { filterRoutes, networkMode, setNetworkBeta, setNetworkMode, setWorkDevice } from "@/services/webrtc/networkMode";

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

const line = (address: string, type: string) => `a=candidate:1 1 udp 1 ${address} 5000 typ ${type}\r\n`;
const lan = line("abc.local", "host") + line("192.168.1.4", "host");
const internet = line("2001:db8::7", "host") + line("203.0.113.5", "srflx");
const routes = () => filterRoutes({ type: "offer", sdp: "v=0\r\n" + lan + internet }).sdp;

test("internet only is the default, even if the old local network switch was on", () => {
  localStorage.clear();
  assert.equal(networkMode(), "internet");
  localStorage.setItem("telepathy:local-network", "on");
  assert.equal(networkMode(), "internet");
  localStorage.clear();
});

test("everything is internet only until the beta is switched on", () => {
  localStorage.clear();
  setNetworkMode("auto");
  assert.equal(networkMode(), "internet");
  assert.equal(routes(), "v=0\r\n" + line("203.0.113.5", "srflx"));
  setNetworkBeta(true);
  assert.equal(networkMode(), "auto");
});

test("each network mode keeps only its own routes", () => {
  setNetworkBeta(true);
  setNetworkMode("auto");
  assert.equal(routes(), "v=0\r\n" + lan + internet);
  setNetworkMode("internet");
  assert.equal(routes(), "v=0\r\n" + line("203.0.113.5", "srflx"));
  // A public address offered as a local one must not slip through.
  setNetworkMode("local");
  assert.equal(routes(), "v=0\r\n" + lan);
});

test("a work device never offers or accepts a local address", () => {
  setNetworkBeta(true);
  setNetworkMode("auto");
  setWorkDevice(true);
  assert.equal(networkMode(), "internet");
  assert.equal(routes(), "v=0\r\n" + line("203.0.113.5", "srflx"));
  // Choosing another mode changes nothing while locked.
  setNetworkMode("local");
  assert.equal(networkMode(), "internet");
  // A private address reported as public is left out too.
  assert.equal(filterRoutes({ type: "offer", sdp: line("10.0.0.8", "srflx") }).sdp, "");
  setWorkDevice(false);
  assert.equal(networkMode(), "local");
});
