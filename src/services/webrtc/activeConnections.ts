import type { WebRTCService } from "./WebRTCService";

/** Module-level registry so a live connection survives SPA navigation.
 * Deliberately not a React context: this is transport state, not render state. */
const registry = new Map<string, WebRTCService>();
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

/** Fires when a connection is added or removed (e.g. a contact reconnects). */
export function onConnectionsChange(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function registerConnection(conversationId: string, service: WebRTCService) {
  const previous = registry.get(conversationId);
  if (previous && previous !== service) previous.close();
  registry.set(conversationId, service);
  changed();
}

export function getConnection(conversationId: string): WebRTCService | undefined {
  return registry.get(conversationId);
}

export function removeConnection(conversationId: string) {
  const service = registry.get(conversationId);
  service?.close();
  registry.delete(conversationId);
  changed();
}
