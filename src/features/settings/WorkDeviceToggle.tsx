import { Toggle } from "./Toggle";
import { useToast } from "@/components/ui/Toast";
import { rebuildConnections } from "@/services/contacts/contacts";
import { setWorkDevice, workDevice } from "@/services/webrtc/networkMode";

export function WorkDeviceToggle() {
  const { show } = useToast();
  return (
    <Toggle
      label="This is a work device"
      hint="Keeps local connections off, even on other networks, until you turn this off."
      initial={workDevice()}
      onChange={async (on) => {
        setWorkDevice(on);
        if (!(await rebuildConnections())) show("This applies to connections after your call ends.", "info");
      }}
    />
  );
}
