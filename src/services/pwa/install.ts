import { watchForUpdates } from "./update";

/** The browser offers installation once, early; keep the offer for Settings. */
interface InstallPrompt extends Event {
  prompt(): Promise<void>;
}

let offer: InstallPrompt | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

export function setUpApp() {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    offer = e as InstallPrompt;
    changed();
  });
  window.addEventListener("appinstalled", () => {
    offer = null;
    changed();
  });
  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    window.addEventListener("load", () => watchForUpdates().catch(() => {}));
  }
}

export const canInstall = () => offer !== null;
export function subscribeInstall(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export async function install() {
  await offer?.prompt();
  offer = null;
  changed();
}
export const isInstalled = () => window.matchMedia("(display-mode: standalone)").matches;
