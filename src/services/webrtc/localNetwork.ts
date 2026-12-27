import { getPref, setPref } from "@/utils/preferences";

/** Off unless the user turns it on: some workplaces don't allow web pages to
 * connect to other machines on the office network. */
export const localNetworkOn = () => getPref("local-network", "off") === "on";
export const setLocalNetwork = (on: boolean) => setPref("local-network", on ? "on" : "off");

/** While off, this device neither offers its own local addresses nor tries the
 * other side's. Internet addresses and relays are left alone. */
export function filterLocal(description: RTCSessionDescriptionInit): RTCSessionDescriptionInit {
  if (localNetworkOn() || !description.sdp) return { type: description.type, sdp: description.sdp };
  return { type: description.type, sdp: description.sdp.replace(/^a=candidate:.* typ host.*(\r?\n)/gm, "") };
}
