import { nextConnectionState, type ConnectionEvent, type ConnectionState } from "@/services/connection/connectionState";
import { encodeSignal, decodeSignal } from "./signal";
import { filterRoutes } from "./networkMode";
import { iceServers } from "./ice";
import { getCertificate, fingerprintOf } from "@/services/contacts/certificate";
import { receiveFiles, sendFileOverChannel, type ReceivedFile } from "./fileTransfer";


const CONTROL_MARKER = "__telepathy_control__";
const PROBE_MS = 4000;
const SETTLE_MS = 500;

type ControlMessage =
  | { marker: typeof CONTROL_MARKER; kind: "sdp"; sdpType: "offer" | "answer"; description: RTCSessionDescriptionInit }
  | { marker: typeof CONTROL_MARKER; kind: "call-end" }
  | { marker: typeof CONTROL_MARKER; kind: "typing" }
  | { marker: typeof CONTROL_MARKER; kind: "ping" | "pong" }
  | { marker: typeof CONTROL_MARKER; kind: "call"; action: CallAction; video: boolean }
  | { marker: typeof CONTROL_MARKER; kind: "chat"; id: string; text: string; isCode: boolean }
  | { marker: typeof CONTROL_MARKER; kind: "ack"; id: string }
  | { marker: typeof CONTROL_MARKER; kind: "react"; target: string; mine: boolean; emoji: string }
  | { marker: typeof CONTROL_MARKER; kind: "remove"; target: string }
  | { marker: typeof CONTROL_MARKER; kind: "edit"; target: string; text: string }
  | { marker: typeof CONTROL_MARKER; kind: "read"; ids: string[] }
  | { marker: typeof CONTROL_MARKER; kind: "ext"; body: ExtBody }
  | { marker: typeof CONTROL_MARKER; kind: "contact"; secret: string };

function isControlMessage(text: string): ControlMessage | null {
  try {
    const data = JSON.parse(text);
    if (data && data.marker === CONTROL_MARKER) return data as ControlMessage;
  } catch {
    // not JSON, or not ours — a normal application message
  }
  return null;
}

type MessageHandler = (text: string) => void;
type StateHandler = (state: ConnectionState) => void;
type StreamHandler = (stream: MediaStream) => void;
type VoidHandler = () => void;

export type CallAction = "invite" | "accept" | "decline" | "busy";

export interface ChatPayload {
  id: string;
  text: string;
  isCode: boolean;
}

/** A reaction. `mine` says the message it is on was written by whoever sent this. */
export interface ReactionPayload {
  target: string;
  mine: boolean;
  emoji: string;
}

/** Newer features share one message kind; each checks its own fields. */
export type ExtBody = { type: string } & Record<string, unknown>;

/** Holds events that arrive while no view is subscribed. */
class Inbox<T> {
  private handlers = new Set<(value: T) => void>();
  private pending: T[] = [];
  emit(value: T) {
    if (this.handlers.size === 0) this.pending.push(value);
    else this.handlers.forEach((h) => h(value));
  }
  on(handler: (value: T) => void) {
    this.handlers.add(handler);
    this.pending.splice(0).forEach(handler);
    return () => {
      this.handlers.delete(handler);
    };
  }
}

/**
 * A provider-shaped wrapper around one RTCPeerConnection + one data channel
 * (spec §71/§72 — WebRTCService, swappable, no UI dependency on it). Uses
 * non-trickle ICE for the *initial* connection: it waits for ICE gathering
 * to finish, then serializes the complete local description into one
 * copy-pastable code — the whole signaling exchange for Mode A, no backend.
 *
 * Once that data channel is open, it doubles as the signaling path for
 * *renegotiation* (adding/removing audio/video tracks) — no second manual
 * code exchange is needed to start a call mid-conversation.
 *
 * Owns exactly one connection's lifecycle. In Mode A there's no persistent
 * signaling channel outside this one, so "reconnecting" here means
 * accurately detecting and reporting loss, not silently re-establishing —
 * recovering a fully dropped connection needs a fresh code exchange.
 */
export class WebRTCService {
  private pc: RTCPeerConnection;
  private channel: RTCDataChannel | null = null;
  private _state: ConnectionState = "idle";
  private localStream: MediaStream | null = null;
  private messageHandlers = new Set<MessageHandler>();
  private stateHandlers = new Set<StateHandler>();
  private openHandlers = new Set<VoidHandler>();
  private remoteStreamHandlers = new Set<StreamHandler>();
  private callEndHandlers = new Set<VoidHandler>();
  private typingHandlers = new Set<VoidHandler>();
  private lastTypingSent = 0;
  private answersPing = false;
  private lastPong = 0;
  /** Messages that arrive before anything is listening yet — e.g. in the
   * gap between a room-creation flow completing and the chat view mounting
   * and subscribing — are queued here rather than dropped. */
  private pendingMessages: string[] = [];
  private negotiating = false;
  /** Set on the side that created the room; breaks ties when both renegotiate. */
  private isHost = false;
  private fileChannel: RTCDataChannel | null = null;
  private fileQueue: Promise<unknown> = Promise.resolve();
  private inFlight = new Map<string, Promise<void>>();
  readonly chats = new Inbox<ChatPayload>();
  readonly files = new Inbox<ReceivedFile>();
  readonly acks = new Inbox<string>();
  readonly reactions = new Inbox<ReactionPayload>();
  /** Ids of the sender's own messages they deleted for both of us. */
  readonly removals = new Inbox<string>();
  /** Long-term secret offered by the other side, for reconnecting later. */
  readonly contacts = new Inbox<string>();
  private remoteStream: MediaStream | null = null;
  readonly edits = new Inbox<{ target: string; text: string }>();
  readonly reads = new Inbox<string[]>();
  readonly ext = new Inbox<ExtBody>();
  /** A shared screen travels beside the camera, on a track of its own. */
  private screenSender: RTCRtpSender | null = null;
  private remoteScreenId: string | null = null;
  private remoteScreen: MediaStream | null = null;
  private screenHandlers = new Set<(stream: MediaStream | null) => void>();
  readonly calls = new Inbox<{ action: CallAction; video: boolean }>();

  constructor() {
    this.pc = new RTCPeerConnection({
      iceServers: iceServers(),
      certificates: getCertificate() ? [getCertificate()!] : undefined,
    });
    this.pc.onconnectionstatechange = () => this.handlePcState();
    this.pc.ontrack = (e) => {
      if (!e.streams[0]) return;
      if (e.streams[0].id === this.remoteScreenId) return this.setRemoteScreen(e.streams[0]);
      this.remoteStream = e.streams[0];
      this.remoteStreamHandlers.forEach((h) => h(e.streams[0]));
    };
    this.pc.onnegotiationneeded = () => {
      this.renegotiate().catch(() => {
        // The peer may not be ready yet (e.g. initial connection still
        // mid-handshake) — the next onnegotiationneeded, if any, retries.
      });
    };
  }

  get state() {
    return this._state;
  }

  onMessage(handler: MessageHandler) {
    this.messageHandlers.add(handler);
    if (this.pendingMessages.length) {
      const queued = this.pendingMessages;
      this.pendingMessages = [];
      queued.forEach((text) => handler(text));
    }
    return () => this.messageHandlers.delete(handler);
  }

  onStateChange(handler: StateHandler) {
    this.stateHandlers.add(handler);
    return () => this.stateHandlers.delete(handler);
  }

  onOpen(handler: VoidHandler) {
    this.openHandlers.add(handler);
    return () => this.openHandlers.delete(handler);
  }

  onRemoteStream(handler: StreamHandler) {
    this.remoteStreamHandlers.add(handler);
    // A call can start before its chat is on screen; replay it.
    if (this.remoteStream?.getTracks().some((t) => t.readyState === "live")) handler(this.remoteStream);
    return () => this.remoteStreamHandlers.delete(handler);
  }

  onRemoteScreen(handler: (stream: MediaStream | null) => void) {
    this.screenHandlers.add(handler);
    if (this.remoteScreen) handler(this.remoteScreen);
    return () => this.screenHandlers.delete(handler);
  }

  private setRemoteScreen(stream: MediaStream | null) {
    this.remoteScreen = stream;
    this.screenHandlers.forEach((h) => h(stream));
  }

  onCallEnd(handler: VoidHandler) {
    this.callEndHandlers.add(handler);
    return () => this.callEndHandlers.delete(handler);
  }

  private setState(event: ConnectionEvent) {
    const next = nextConnectionState(this._state, event);
    if (next !== this._state) {
      this._state = next;
      this.stateHandlers.forEach((h) => h(next));
    }
  }

  private handlePcState() {
    const cs = this.pc.connectionState;
    if (cs === "connected") this.setState(this._state === "reconnecting" ? "reconnect_succeeded" : "connection_established");
    else if (cs === "disconnected") this.setState("connection_lost");
    else if (cs === "failed") this.setState(this._state === "reconnecting" ? "reconnect_failed" : "connection_lost");
    else if (cs === "closed") this.setState("close");
  }

  private wireChannel(channel: RTCDataChannel) {
    this.channel = channel;
    channel.onmessage = (e) => {
      const control = isControlMessage(e.data);
      if (control) {
        this.handleControlMessage(control);
        return;
      }
      if (this.messageHandlers.size === 0) this.pendingMessages.push(e.data);
      else this.messageHandlers.forEach((h) => h(e.data));
    };
    channel.onopen = () => {
      this.sendControl({ marker: CONTROL_MARKER, kind: "ping" });
      this.openHandlers.forEach((h) => h());
    };
    // Arrives well before ICE notices, when the other side closes the app.
    channel.onclose = () => this.setState("close");
  }

  private wireFileChannel(channel: RTCDataChannel) {
    this.fileChannel = channel;
    receiveFiles(channel, (file) => {
      this.files.emit(file);
    });
  }

  /** Resolves false if the other side no longer answers. Older versions never
   * answer, so they are taken to be there. */
  probe(): Promise<boolean> {
    if (!this.answersPing) return Promise.resolve(true);
    const before = this.lastPong;
    this.sendControl({ marker: CONTROL_MARKER, kind: "ping" });
    return new Promise((resolve) => setTimeout(() => resolve(this.lastPong !== before), PROBE_MS));
  }

  /** Call once what they sent is safely stored; until then they keep it. */
  sendAck(id: string) {
    this.sendControl({ marker: CONTROL_MARKER, kind: "ack", id });
  }

  /** Returns false when there's no open channel to send on. */
  sendChat(id: string, text: string, isCode: boolean): boolean {
    if (this.channel?.readyState !== "open") return false;
    this.sendControl({ marker: CONTROL_MARKER, kind: "chat", id, text, isCode });
    return true;
  }

  sendCallSignal(action: CallAction, video: boolean) {
    this.sendControl({ marker: CONTROL_MARKER, kind: "call", action, video });
  }

  fingerprints() {
    return {
      local: fingerprintOf(this.pc.localDescription?.sdp),
      remote: fingerprintOf(this.pc.remoteDescription?.sdp),
    };
  }

  onTyping(handler: VoidHandler) {
    this.typingHandlers.add(handler);
    return () => {
      this.typingHandlers.delete(handler);
    };
  }

  sendTyping() {
    if (Date.now() - this.lastTypingSent < 2000) return;
    this.lastTypingSent = Date.now();
    this.sendControl({ marker: CONTROL_MARKER, kind: "typing" });
  }

  /** Swaps the outgoing camera, screen or microphone without renegotiating. */
  async replaceTrack(next: MediaStreamTrack) {
    const sender = this.pc.getSenders().find((s) => s !== this.screenSender && s.track?.kind === next.kind);
    await sender?.replaceTrack(next);
  }

  /** Both return false when there's no open channel, so the caller can retry later. */
  sendReaction(target: string, mine: boolean, emoji: string): boolean {
    if (this.channel?.readyState !== "open") return false;
    this.sendControl({ marker: CONTROL_MARKER, kind: "react", target, mine, emoji });
    return true;
  }

  sendRemoval(target: string): boolean {
    if (this.channel?.readyState !== "open") return false;
    this.sendControl({ marker: CONTROL_MARKER, kind: "remove", target });
    return true;
  }

  sendEdit(target: string, text: string): boolean {
    if (this.channel?.readyState !== "open") return false;
    this.sendControl({ marker: CONTROL_MARKER, kind: "edit", target, text });
    return true;
  }

  sendRead(ids: string[]): boolean {
    if (this.channel?.readyState !== "open") return false;
    this.sendControl({ marker: CONTROL_MARKER, kind: "read", ids });
    return true;
  }

  sendExt(body: ExtBody): boolean {
    if (this.channel?.readyState !== "open") return false;
    this.sendControl({ marker: CONTROL_MARKER, kind: "ext", body });
    return true;
  }

  /** Starts or stops sending a screen, leaving the camera as it is. */
  shareScreen(stream: MediaStream | null) {
    if (this.screenSender) this.pc.removeTrack(this.screenSender);
    this.screenSender = null;
    // Sent first, so they know which incoming track is the screen.
    this.sendExt({ type: "screen", on: !!stream, stream: stream?.id });
    if (stream) this.screenSender = this.pc.addTrack(stream.getVideoTracks()[0], stream);
  }

  /** Removes what we send without stopping it or ending a one-to-one call. */
  stopSending() {
    this.pc.getSenders().forEach((sender) => this.pc.removeTrack(sender));
    this.localStream = null;
    this.remoteStream = null;
    this.screenSender = null;
  }

  sendContact(secret: string) {
    this.sendControl({ marker: CONTROL_MARKER, kind: "contact", secret });
  }

  /** Files are queued: the protocol carries one transfer at a time. */
  sendFile(
    file: { id: string; name: string; mime: string; voice: boolean; blob: Blob; group?: string },
    onProgress?: (fraction: number) => void,
  ): Promise<void> {
    // A later retry of the queue must not send the same file a second time.
    const already = this.inFlight.get(file.id);
    if (already) return already;
    const task = this.fileQueue.then(async () => {
      const channel = this.fileChannel;
      if (!channel) throw new Error("Not connected");
      // It can open a moment after the chat channel.
      if (channel.readyState === "connecting") {
        await new Promise((resolve) => channel.addEventListener("open", resolve, { once: true }));
      }
      return sendFileOverChannel(channel, file, onProgress);
    });
    this.inFlight.set(file.id, task);
    this.fileQueue = task.catch(() => {}).then(() => this.inFlight.delete(file.id));
    return task;
  }

  private sendControl(message: ControlMessage) {
    if (this.channel?.readyState === "open") this.channel.send(JSON.stringify(message));
  }

  private async handleControlMessage(message: ControlMessage) {
    if (message.kind === "call-end") {
      // Clean up our own media too (if any) but do NOT send another
      // call-end back — that would ping-pong the message forever.
      this.cleanupLocalMedia();
      this.remoteStream = null;
      this.remoteScreen = this.remoteScreenId = null;
      this.callEndHandlers.forEach((h) => h());
      return;
    }
    if (message.kind === "call") {
      this.calls.emit({ action: message.action, video: message.video === true });
      return;
    }
    if (message.kind === "typing") {
      this.typingHandlers.forEach((h) => h());
      return;
    }
    if (message.kind === "chat") {
      this.chats.emit({ id: String(message.id), text: String(message.text), isCode: message.isCode === true });
      return;
    }
    if (message.kind === "contact") {
      this.contacts.emit(String(message.secret));
      return;
    }
    if (message.kind === "ack") {
      this.acks.emit(String(message.id));
      return;
    }
    if (message.kind === "react") {
      this.reactions.emit({ target: String(message.target), mine: message.mine === true, emoji: String(message.emoji).slice(0, 8) });
      return;
    }
    if (message.kind === "remove") {
      this.removals.emit(String(message.target));
      return;
    }
    if (message.kind === "ping" || message.kind === "pong") {
      this.answersPing = true;
      if (message.kind === "ping") this.sendControl({ marker: CONTROL_MARKER, kind: "pong" });
      else this.lastPong++;
      return;
    }
    if (message.kind === "edit") {
      this.edits.emit({ target: String(message.target), text: String(message.text) });
      return;
    }
    if (message.kind === "read") {
      if (Array.isArray(message.ids)) this.reads.emit(message.ids.map(String));
      return;
    }
    if (message.kind === "ext") {
      if (message.body?.type === "screen") {
        this.remoteScreenId = message.body.on === true ? String(message.body.stream) : null;
        if (!this.remoteScreenId) this.setRemoteScreen(null);
        return;
      }
      // They are rebuilding the connection; let go of this one at once.
      if (message.body?.type === "renew") return this.close();
      if (message.body && typeof message.body.type === "string") this.ext.emit(message.body);
      return;
    }
    if (message.kind === "sdp") {
      if (message.sdpType === "offer") {
        // Both sides offered at once: the host keeps its offer, the other
        // side drops its own (setRemoteDescription rolls it back).
        if (this.isHost && (this.negotiating || this.pc.signalingState !== "stable")) return;
        await this.pc.setRemoteDescription(filterRoutes(message.description));
        const answer = await this.pc.createAnswer();
        await this.pc.setLocalDescription(answer);
        await this.waitForIceGatheringComplete();
        this.sendControl({ marker: CONTROL_MARKER, kind: "sdp", sdpType: "answer", description: filterRoutes(this.pc.localDescription!) });
      } else if (this.pc.signalingState === "have-local-offer") {
        await this.pc.setRemoteDescription(filterRoutes(message.description));
      }
    }
  }

  /** Fires on pc.onnegotiationneeded (e.g. after addTrack/removeTrack) once
   * the data channel is already open — renegotiates by sending a fresh
   * offer over that same channel instead of a second manual code exchange. */
  private async renegotiate() {
    if (this.negotiating || this.channel?.readyState !== "open") return;
    this.negotiating = true;
    try {
      const offer = await this.pc.createOffer();
      await this.pc.setLocalDescription(offer);
      await this.waitForIceGatheringComplete();
      if (this.pc.signalingState === "have-local-offer") {
        this.sendControl({ marker: CONTROL_MARKER, kind: "sdp", sdpType: "offer", description: filterRoutes(this.pc.localDescription!) });
      }
    } finally {
      this.negotiating = false;
    }
  }

  private waitForIceGatheringComplete(): Promise<void> {
    if (this.pc.iceGatheringState === "complete") return Promise.resolve();
    return new Promise((resolve) => {
      let early: ReturnType<typeof setTimeout> | undefined;
      const done = () => {
        clearTimeout(early);
        clearTimeout(cap);
        this.pc.removeEventListener("icegatheringstatechange", check);
        this.pc.removeEventListener("icecandidate", found);
        resolve();
      };
      const check = () => this.pc.iceGatheringState === "complete" && done();
      // An internet or relay address is what was slow to get; allow a moment
      // for its companions and go.
      const found = (e: RTCPeerConnectionIceEvent) => {
        if (!early && / typ (srflx|relay)/.test(e.candidate?.candidate ?? "")) early = setTimeout(done, SETTLE_MS);
      };
      const cap = setTimeout(done, 2500); // what has been found by now is nearly always enough
      this.pc.addEventListener("icegatheringstatechange", check);
      this.pc.addEventListener("icecandidate", found);
    });
  }

  /** Host side: create the data channel + offer, return a code to share. */
  async createOffer(): Promise<string> {
    this.isHost = true;
    this.setState("peer_found");
    this.wireChannel(this.pc.createDataChannel("telepathy"));
    this.wireFileChannel(this.pc.createDataChannel("telepathy-files"));
    this.setState("begin_connecting");
    const offer = await this.pc.createOffer();
    await this.pc.setLocalDescription(offer);
    this.setState("begin_negotiating");
    await this.waitForIceGatheringComplete();
    return encodeSignal({ type: "offer", description: filterRoutes(this.pc.localDescription!) });
  }

  /** Joiner side: accept a host's offer code, return an answer code to send back. */
  async createAnswer(offerCode: string): Promise<string> {
    const payload = decodeSignal(offerCode);
    if (payload.type !== "offer") throw new Error("That's an answer code — you need the host's offer code instead.");
    this.setState("peer_found");
    this.pc.ondatachannel = (e) => {
      if (e.channel.label === "telepathy-files") this.wireFileChannel(e.channel);
      else this.wireChannel(e.channel);
    };
    this.setState("begin_connecting");
    await this.pc.setRemoteDescription(filterRoutes(payload.description));
    const answer = await this.pc.createAnswer();
    await this.pc.setLocalDescription(answer);
    this.setState("begin_negotiating");
    await this.waitForIceGatheringComplete();
    return encodeSignal({ type: "answer", description: filterRoutes(this.pc.localDescription!) });
  }

  /** Host side: complete the handshake with the joiner's answer code. */
  async acceptAnswer(answerCode: string): Promise<void> {
    const payload = decodeSignal(answerCode);
    if (payload.type !== "answer") throw new Error("That's an offer code — you need the other person's answer code instead.");
    await this.pc.setRemoteDescription(filterRoutes(payload.description));
  }

  send(text: string) {
    if (this.channel?.readyState === "open") this.channel.send(text);
  }

  /** Adds every track in `stream` to the connection — the caller is
   * responsible for obtaining the stream (getUserMedia) behind an explicit
   * user action; this class never touches camera/mic permissions itself. */
  addMedia(stream: MediaStream) {
    this.localStream = stream;
    stream.getTracks().forEach((track) => this.pc.addTrack(track, stream));
  }

  setTrackEnabled(kind: "audio" | "video", enabled: boolean) {
    this.localStream?.getTracks().filter((t) => t.kind === kind).forEach((t) => (t.enabled = enabled));
  }

  private cleanupLocalMedia() {
    if (this.screenSender) this.pc.removeTrack(this.screenSender);
    this.screenSender = null;
    if (!this.localStream) return;
    this.localStream.getTracks().forEach((track) => track.stop());
    this.pc.getSenders().forEach((sender) => {
      if (sender.track) this.pc.removeTrack(sender);
    });
    this.localStream = null;
  }

  /** User-initiated hangup (or decline): stops and removes our own media —
   * this alone renegotiates so the peer's view of us updates — and tells
   * them explicitly the call ended, whether or not we'd added our own
   * media yet (declining an incoming call still needs to notify them). */
  endCall() {
    this.remoteStream = null;
    this.remoteScreen = this.remoteScreenId = null;
    this.cleanupLocalMedia();
    this.sendControl({ marker: CONTROL_MARKER, kind: "call-end" });
  }

  close() {
    this.localStream?.getTracks().forEach((track) => track.stop());
    this.channel?.close();
    this.pc.close();
    this.setState("close");
  }
}
