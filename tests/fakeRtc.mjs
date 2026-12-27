/** Enough of a browser connection to drive WebRTCService by hand. */
export class FakeChannel {
  readyState = "open";
  sent = [];
  label = "telepathy";
  send(data) {
    this.sent.push(JSON.parse(data));
  }
  close() {
    this.readyState = "closed";
    this.onclose?.();
  }
  /** As if the other side had sent this. */
  receive(message) {
    this.onmessage?.({ data: JSON.stringify({ marker: "__telepathy_control__", ...message }) });
  }
}

export class FakePeer extends EventTarget {
  static last;
  connectionState = "new";
  iceGatheringState = "complete";
  signalingState = "stable";
  channels = [];
  constructor() {
    super();
    FakePeer.last = this;
  }
  createDataChannel() {
    const channel = new FakeChannel();
    this.channels.push(channel);
    return channel;
  }
  async createOffer() {
    return { type: "offer", sdp: "v=0\r\n" };
  }
  async setLocalDescription(d) {
    this.localDescription = d;
  }
  async setRemoteDescription(d) {
    this.remoteDescription = d;
  }
  getSenders() {
    return [];
  }
  close() {}
  becomes(state) {
    this.connectionState = state;
    this.onconnectionstatechange?.();
  }
}
