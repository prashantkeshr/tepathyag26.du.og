import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { X } from "lucide-react";
import { db } from "@/services/storage/db";
import { getPref, setPref } from "@/utils/preferences";

const steps = [
  ["Show or scan", "One of you opens My QR. The other scans it, or types the code."],
  ["Chat and call", "Messages, files, voice and video go straight between your devices."],
  ["Stay in touch", "You're saved as contacts and reconnect whenever both apps are open."],
];

/** A short guide for someone who hasn't chatted yet. */
export function FirstSteps() {
  const [hidden, setHidden] = useState(() => getPref("guide", "show") !== "show");
  const chats = useLiveQuery(() => db.conversations.count(), []);
  if (hidden || chats !== 0) return null;
  return (
    <section aria-label="How it works" className="relative mb-4 rounded-2xl border border-accent/30 bg-accent-muted p-4">
      <button
        aria-label="Dismiss guide"
        className="absolute right-2 top-2 rounded-full p-1.5 text-text-secondary hover:bg-surface-2"
        onClick={() => {
          setPref("guide", "done");
          setHidden(true);
        }}
      >
        <X className="size-4" />
      </button>
      <ol className="grid gap-3 pr-6 sm:grid-cols-3">
        {steps.map(([title, text], i) => (
          <li key={title} className="flex gap-3">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-bold text-text-on-accent">{i + 1}</span>
            <span>
              <span className="block text-sm font-semibold text-text-primary">{title}</span>
              <span className="block text-[13px] text-text-secondary">{text}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
