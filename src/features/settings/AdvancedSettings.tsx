import { useState } from "react";
import { useLocation } from "react-router-dom";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { NetworkModePicker } from "@/features/connect/NetworkModePicker";
import { WorkDeviceToggle } from "./WorkDeviceToggle";

/** Closed unless asked for: almost nobody needs to change how they connect. */
export function AdvancedSettings() {
  const { hash } = useLocation();
  const [shown, setShown] = useState(hash === "#advanced");

  return (
    <Card className="p-4" id="advanced">
      <button type="button" aria-expanded={shown} className="flex w-full items-center gap-2 text-left" onClick={() => setShown(!shown)}>
        <SlidersHorizontal className="size-4 text-text-tertiary" />
        <h2 className="flex-1 text-sm font-semibold text-text-primary">Advanced settings</h2>
        <ChevronDown className={shown ? "size-4 rotate-180 text-text-tertiary" : "size-4 text-text-tertiary"} />
      </button>
      {shown && (
        <div className="mt-3 space-y-2">
          <p className="text-xs text-text-tertiary">
            Internet only is the normal choice. Both people should choose the same one. Other choices use your local network, so at work check that's allowed.
          </p>
          <NetworkModePicker />
          <WorkDeviceToggle />
        </div>
      )}
    </Card>
  );
}
