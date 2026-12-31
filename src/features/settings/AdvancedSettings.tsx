import { useState, useSyncExternalStore } from "react";
import { useLocation } from "react-router-dom";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { useToast } from "@/components/ui/Toast";
import { NetworkModePicker } from "@/features/connect/NetworkModePicker";
import { rebuildConnections } from "@/services/contacts/contacts";
import { networkBeta, setNetworkBeta, subscribeNetwork } from "@/services/webrtc/networkMode";
import { Toggle } from "./Toggle";
import { WorkDeviceToggle } from "./WorkDeviceToggle";

/** Closed unless asked for: almost nobody needs to change how they connect. */
export function AdvancedSettings() {
  const { hash } = useLocation();
  const { show } = useToast();
  const [shown, setShown] = useState(hash === "#advanced");
  const beta = useSyncExternalStore(subscribeNetwork, networkBeta);

  return (
    <Card className="p-4" id="advanced">
      <button type="button" aria-expanded={shown} className="flex w-full items-center gap-2 text-left" onClick={() => setShown(!shown)}>
        <SlidersHorizontal className="size-4 text-text-tertiary" />
        <h2 className="flex-1 text-sm font-semibold text-text-primary">Advanced settings</h2>
        <ChevronDown className={shown ? "size-4 rotate-180 text-text-tertiary" : "size-4 text-text-tertiary"} />
      </button>
      {shown && (
        <div className="mt-3 space-y-2">
          <Toggle
            label="Local network connections (beta)"
            hint="Off: Telepathy connects over the internet only. Turn on to try Auto and Local only."
            initial={beta}
            onChange={(on) => {
              setNetworkBeta(on);
              if (!rebuildConnections()) show("This applies to connections after your call ends.", "info");
            }}
          />
          {beta && (
            <>
              <p className="text-xs text-text-tertiary">Both people should choose the same mode. At work, check that using the local network is allowed.</p>
              <NetworkModePicker />
              <WorkDeviceToggle />
            </>
          )}
        </div>
      )}
    </Card>
  );
}
