/** Automates the offer/answer exchange over an encrypted signaling room.
 * The guest keeps asking to join; the host answers each new request with an
 * offer. Used both for one-off pairing codes and for saved contacts. */
import { deriveRoom } from "@/services/signaling/crypto";
import { mqttSignaling, type SignalingChannel, type SignalingFactory, type SignalMessage } from "@/services/signaling/signaling";
import { WebRTCService } from "@/services/webrtc/WebRTCService";
import { deviceId } from "./identity";
import { loadCertificate } from "./certificate";

const RETRY_MS = 2000;
const STALL_MS = 12000;

/** How far pairing has got: no broker yet, listening, or talking to a peer. */
export type LinkPhase = "reaching" | "waiting" | "found" | "approval" | "declined";

export interface LinkOptions {
  onPhase?: (phase: LinkPhase) => void;
  secret: string;
  role: "host" | "guest";
  /** While true, the guest doesn't ask for a new connection. */
  isLive?: () => boolean;
  accept?: (peerId: string) => boolean | Promise<boolean>;
  onConnected: (service: WebRTCService, peerId: string) => void;
  signaling?: SignalingFactory;
  createService?: () => WebRTCService;
}

interface Attempt {
  boot: string;
  startedAt: number;
  service?: WebRTCService;
  offer?: string;
  answer?: string;
  /** When the host started listening; a later time means it started afresh. */
  since?: number;
  opened: boolean;
}

export async function linkPeer(options: LinkOptions): Promise<() => void> {
  const { role, secret } = options;
  const create = options.createService ?? (() => new WebRTCService());
  if (!options.createService) await loadCertificate();
  const room = await deriveRoom(secret);
  let attempt: Attempt | null = null;
  let channel: SignalingChannel | null = null;
  let stopped = false;
  const since = Date.now();

  const drop = () => {
    if (attempt && !attempt.opened) attempt.service?.close();
    attempt = null;
  };

  const start = (boot: string): Attempt => {
    drop();
    attempt = { boot, startedAt: Date.now(), opened: false };
    return attempt;
  };

  const watch = (current: Attempt, service: WebRTCService, peerId: string) => {
    current.service = service;
    service.onOpen(() => {
      if (stopped || current.opened) return;
      current.opened = true;
      options.onConnected(service, peerId);
    });
  };

  const onMessage = async (m: SignalMessage) => {
    const { t, from, boot, code } = m;
    if (stopped || typeof from !== "string" || typeof boot !== "string") return;
    if (options.accept && !(await options.accept(from))) return;
    // The other side has just opened: ask now, not at the next tick.
    if (role === "guest" && t === "here") {
      // They started again, so what we're holding is dead even if it looks fine.
      if (attempt?.opened && attempt.since && typeof m.since === "number" && m.since > attempt.since) attempt.service?.close();
      return ask();
    }
    if ((role === "host" && t === "join") || (role === "guest" && t === "offer")) options.onPhase?.("found");
    if (role === "host" && t === "join") {
      if (attempt?.boot === boot) {
        if (attempt.offer) channel?.send({ t: "offer", from: deviceId(), boot, code: attempt.offer, since });
        return;
      }
      const current = start(boot);
      const service = create();
      watch(current, service, from);
      const offer = await service.createOffer();
      if (attempt !== current) return;
      current.offer = offer;
      channel?.send({ t: "offer", from: deviceId(), boot, code: offer, since });
    } else if (role === "host" && t === "answer" && attempt?.boot === boot && typeof code === "string") {
      await attempt.service?.acceptAnswer(code).catch(() => {}); // duplicate answer
    } else if (role === "guest" && t === "offer" && attempt?.boot === boot && !attempt.service && typeof code === "string") {
      const current = attempt;
      if (typeof m.since === "number") current.since = m.since;
      const service = create();
      watch(current, service, from);
      const answer = await service.createAnswer(code);
      current.answer = answer;
      if (attempt === current) channel?.send({ t: "answer", from: deviceId(), boot, code: answer });
    }
  };

  let found = false;
  channel = (options.signaling ?? mqttSignaling)(
    room,
    (m) => {
      found = true;
      onMessage(m).catch(() => drop());
    },
    () => {
      if (!found) options.onPhase?.("waiting");
      if (role === "host") channel?.send({ t: "here", from: deviceId(), boot: "", since });
    },
  );

  const ask = () => {
    if (role !== "guest" || stopped || options.isLive?.()) return;
    const failed = attempt?.service?.state === "failed" || attempt?.service?.state === "closed";
    const stale = attempt && (attempt.opened || failed || (attempt.service && Date.now() - attempt.startedAt > STALL_MS));
    const current = !attempt || stale ? start(crypto.randomUUID()) : attempt;
    if (!current.service) channel?.send({ t: "join", from: deviceId(), boot: current.boot });
    // The answer may have been lost on the way.
    else if (current.answer && !current.opened) channel?.send({ t: "answer", from: deviceId(), boot: current.boot, code: current.answer });
  };
  ask();
  const timer = setInterval(ask, RETRY_MS);

  return () => {
    stopped = true;
    clearInterval(timer);
    drop();
    channel?.close();
  };
}
