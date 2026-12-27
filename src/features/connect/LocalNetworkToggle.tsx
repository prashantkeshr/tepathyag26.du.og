import { reconnectContacts } from "@/services/contacts/contacts";
import { localNetworkOn, setLocalNetwork } from "@/services/webrtc/localNetwork";
import { Toggle } from "@/features/settings/Toggle";

export function LocalNetworkToggle() {
  return (
    <Toggle
      label="Connect over local network"
      hint="For devices on the same Wi-Fi or hotspot; turn it on on both. Leave it off on a work network that doesn't allow this."
      initial={localNetworkOn()}
      onChange={(on) => {
        setLocalNetwork(on);
        reconnectContacts(true);
      }}
    />
  );
}
