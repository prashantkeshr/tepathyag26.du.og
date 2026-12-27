import { getPref } from "@/utils/preferences";
import { db } from "@/services/storage/db";
/** Tells the user about something in a chat they aren't looking at: a system
 * notification if the app is in the background, otherwise an in-app card. */
export interface Alert {
  conversationId: string;
  text: string;
  /** Skip the in-app card, e.g. because a ringing screen is already shown. */
  systemOnly?: boolean;
}

const listeners = new Set<(a: Alert) => void>();

export function onAlert(listener: (a: Alert) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const isViewing = (conversationId: string) =>
  location.pathname === `/chats/${conversationId}` && !document.hidden;

/** Muted chats stay quiet: no pop-up and no notification. */
export async function raiseAlert(alert: Alert) {
  if ((await db.conversations.get(alert.conversationId).catch(() => undefined))?.muted) return;
  if (document.hidden && "Notification" in window && Notification.permission === "granted") {
    const body = getPref("preview", "on") === "on" ? alert.text.slice(0, 80) : "Something new arrived";
    // Phones only allow notifications through the service worker.
    const worker = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
    try {
      if (worker) await worker.showNotification("Telepathy", { body, tag: alert.conversationId, icon: "/icon-192.png" });
      else {
        const n = new Notification("Telepathy", { body, tag: alert.conversationId });
        n.onclick = () => {
          window.focus();
          listeners.forEach((l) => l({ ...alert, systemOnly: false }));
        };
      }
    } catch {
      // Not supported here; the in-app card below still shows.
    }
  }
  if (!alert.systemOnly && !isViewing(alert.conversationId)) listeners.forEach((l) => l(alert));
}
