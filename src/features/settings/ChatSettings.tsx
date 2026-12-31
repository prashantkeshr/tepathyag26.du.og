import { MessageSquare, Network } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { getPref, setPref } from "@/utils/preferences";
import { NetworkModePicker } from "@/features/connect/NetworkModePicker";
import { Toggle } from "./Toggle";
import { WorkDeviceToggle } from "./WorkDeviceToggle";

const choices = [
  { key: "enter-sends", label: "Press Enter to send", hint: "When off, Enter starts a new line." },
  { key: "typing", label: "Show when I'm typing" },
  { key: "preview", label: "Show message text in notifications", hint: "When off, notifications only say something arrived." },
  { key: "safety", label: "Show the safety code in chats" },
];

export function ChatSettings() {
  return (
    <>
      <Card className="p-4">
        <div className="mb-2 flex items-center gap-2">
          <MessageSquare className="size-4 text-text-tertiary" />
          <h2 className="text-sm font-semibold text-text-primary">Chats and privacy</h2>
        </div>
        {choices.map((c) => (
          <Toggle key={c.key} label={c.label} hint={c.hint} initial={getPref(c.key, "on") === "on"} onChange={(on) => setPref(c.key, on ? "on" : "off")} />
        ))}
      </Card>
      <Card className="p-4">
        <div className="mb-2 flex items-center gap-2">
          <Network className="size-4 text-text-tertiary" />
          <h2 className="text-sm font-semibold text-text-primary">Connection</h2>
        </div>
        <NetworkModePicker className="mb-2" />
        <WorkDeviceToggle />
      </Card>
    </>
  );
}
