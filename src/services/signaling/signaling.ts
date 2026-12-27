import type { MqttClient } from "mqtt";
import { open, seal, type Room } from "./crypto";

export const BROKERS = [
  "wss://broker.emqx.io:8084/mqtt",
  "wss://broker.hivemq.com:8884/mqtt",
  "wss://mqtt.eclipseprojects.io:443/mqtt",
  "wss://test.mosquitto.org:8081",
];

export type SignalMessage = Record<string, unknown>;

export interface SignalingChannel {
  send(message: SignalMessage): void;
  close(): void;
}

export type SignalingFactory = (
  room: Room,
  onMessage: (m: SignalMessage) => void,
  onReady?: () => void,
) => SignalingChannel;

/** Publishes to every reachable broker and de-duplicates on receive, so one
 * dead or throttled broker doesn't break pairing. */
export const mqttSignaling: SignalingFactory = (room, onMessage, onReady) => {
  const clients: MqttClient[] = [];
  const seen = new Set<string>();
  // Messages sent before any broker is up are held and flushed on connect.
  let held: string[] = [];
  let closed = false;

  import("mqtt").then(({ default: mqtt }) => {
    if (closed) return;
    for (const url of BROKERS) {
      const client = mqtt.connect(url, {
        clientId: `tp-${crypto.randomUUID().slice(0, 18)}`,
        connectTimeout: 8000,
        reconnectPeriod: 4000,
        // Notices a socket that died while the device slept.
        keepalive: 20,
      });
      clients.push(client);
      client.on("connect", () => {
        client.subscribe(room.topic, () => {
          onReady?.();
          held.forEach((p) => client.publish(room.topic, p));
          setTimeout(() => (held = []), 3000);
        });
      });
      client.on("error", () => {});
      client.on("message", async (_topic, payload) => {
        const msg = await open(room.key, payload.toString());
        if (!msg || typeof msg.i !== "string" || seen.has(msg.i) || closed) return;
        seen.add(msg.i);
        onMessage(msg);
      });
    }
  });

  return {
    send(message) {
      const i = crypto.randomUUID();
      seen.add(i);
      seal(room.key, { ...message, i }).then((payload) => {
        if (closed) return;
        const live = clients.filter((c) => c.connected);
        if (live.length === 0) held.push(payload);
        live.forEach((c) => c.publish(room.topic, payload));
      });
    },
    close() {
      closed = true;
      clients.forEach((c) => c.end(true));
    },
  };
};
