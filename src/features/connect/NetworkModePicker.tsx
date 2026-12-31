import { useState } from "react";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { useToast } from "@/components/ui/Toast";
import { rebuildConnections } from "@/services/contacts/contacts";
import { networkMode, setNetworkMode, type NetworkMode } from "@/services/webrtc/networkMode";

const options: { value: NetworkMode; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "internet", label: "Internet only" },
  { value: "local", label: "Local only" },
];

const meaning: Record<NetworkMode, string> = {
  auto: "Uses your local network or the internet, whichever works.",
  internet: "Never uses local addresses. Suits work networks; devices on the same Wi-Fi may need Auto.",
  local: "Calls, messages and files stay on your Wi-Fi or hotspot. Both devices must be on it. Internet is still used to find each other.",
};

export function NetworkModePicker({ className }: { className?: string }) {
  const { show } = useToast();
  const [mode, setMode] = useState(networkMode);

  const change = async (next: NetworkMode) => {
    if (next === mode) return;
    setNetworkMode(next);
    setMode(next);
    if (!(await rebuildConnections())) show("This applies to connections after your call ends.", "info");
  };

  return (
    <div className={className}>
      <p className="mb-1.5 text-xs font-medium text-text-secondary">Connect using</p>
      <SegmentedControl options={options} value={mode} onChange={change} />
      <p className="mt-1.5 text-xs text-text-tertiary">{meaning[mode]}</p>
    </div>
  );
}
