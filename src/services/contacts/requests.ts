/** People waiting for your approval. Nobody becomes a contact, or takes over a
 * chat, without an answer from here. */
export interface Decision {
  /** Put them into this existing chat: it's the same person on a new device. */
  replace?: string;
  sendHistory?: boolean;
}

export interface ContactRequest {
  id: string;
  name: string;
  avatar?: string;
  /** Six digits that should match what their screen shows. */
  safety?: string;
  /** Why it can only be this chat: a reconnect code, or a familiar id. */
  only?: { conversationId: string; name: string; reason: "reconnect" | "changed" | "add" };
  answer: (decision: Decision | null) => void;
}

const LIFETIME_MS = 2 * 60 * 1000;

let requests: ContactRequest[] = [];
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

export const getRequests = () => requests;
export function subscribeRequests(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Resolves with null if declined, ignored for two minutes, or withdrawn. */
export function askApproval(request: Omit<ContactRequest, "id" | "answer">, withdrawn: (cancel: () => void) => void): Promise<Decision | null> {
  return new Promise((resolve) => {
    const id = crypto.randomUUID();
    const answer = (decision: Decision | null) => {
      if (!requests.some((r) => r.id === id)) return;
      clearTimeout(timer);
      requests = requests.filter((r) => r.id !== id);
      changed();
      resolve(decision);
    };
    const timer = setTimeout(() => answer(null), LIFETIME_MS);
    requests = [...requests, { ...request, id, answer }];
    changed();
    withdrawn(() => answer(null));
  });
}

/** Shown to the person who is waiting to be accepted. */
let waitingCode: string | undefined;
export const getWaitingCode = () => waitingCode;
export const setWaitingCode = (code: string | undefined) => (waitingCode = code);
