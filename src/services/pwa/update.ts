/** Notices when a newer version has taken over, so an open page can be told. */
let ready = false;
const listeners = new Set<() => void>();
const CHECK_MS = 30 * 60 * 1000;

export const updateReady = () => ready;
export function subscribeUpdate(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function watchForUpdates() {
  // The first worker to take control is this version, not a newer one.
  let had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (had) {
      ready = true;
      listeners.forEach((l) => l());
    }
    had = true;
  });
  const registration = await navigator.serviceWorker.register("/sw.js");
  // An app left open never reloads by itself, so ask.
  const check = () => !document.hidden && registration.update().catch(() => {});
  document.addEventListener("visibilitychange", check);
  setInterval(check, CHECK_MS);
}
