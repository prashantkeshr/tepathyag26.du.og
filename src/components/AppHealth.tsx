import { Component, useSyncExternalStore, type ReactNode } from "react";
import { subscribeUpdate, updateReady } from "@/services/pwa/update";

const button = "rounded-full bg-accent px-4 py-2 text-sm font-semibold text-text-on-accent";

/** Shown instead of a blank page. Chats are stored separately and are safe. */
export function Recovery() {
  return (
    <div role="alert" className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-bg px-6 text-center">
      <p className="text-lg font-semibold text-text-primary">Something went wrong</p>
      <p className="max-w-sm text-sm text-text-secondary">Your chats and contacts are still on this device. Reloading usually fixes it.</p>
      <div className="flex gap-3">
        <button className={button} onClick={() => location.reload()}>
          Reload
        </button>
        <a className="rounded-full border border-border-strong px-4 py-2 text-sm text-text-primary" href="/">
          Go home
        </a>
      </div>
    </div>
  );
}

/** For failures outside any page; the router handles the rest. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <Recovery /> : this.props.children;
  }
}

/** Never reloads by itself: that would cut off a call or a transfer. */
export function UpdateNotice() {
  const ready = useSyncExternalStore(subscribeUpdate, updateReady);
  if (!ready) return null;
  return (
    <div role="status" className="fixed left-1/2 top-3 z-[45] flex w-max max-w-[94vw] -translate-x-1/2 items-center gap-3 rounded-full border border-border-strong bg-surface-2 py-1.5 pl-4 pr-1.5 shadow-2xl">
      <p className="text-sm text-text-primary">A new version is ready</p>
      <button className={button} onClick={() => location.reload()}>
        Update
      </button>
    </div>
  );
}
