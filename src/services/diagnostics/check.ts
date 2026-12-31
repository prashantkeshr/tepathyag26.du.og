/** Finds which part of connecting fails. Nothing about your addresses is kept
 * or shown, only whether each kind was found. */
import { BROKERS } from "@/services/signaling/signaling";
import { iceServers, getTurnServer } from "@/services/webrtc/ice";
import { networkMode, workDevice } from "@/services/webrtc/networkMode";
import { isKept } from "@/services/storage/persist";

export interface CheckResult {
  label: string;
  state: "good" | "warn" | "bad";
  detail: string;
}

async function signalling(): Promise<CheckResult> {
  const { default: mqtt } = await import("mqtt");
  const reached = await Promise.all(
    BROKERS.map(
      (url) =>
        new Promise<boolean>((resolve) => {
          const client = mqtt.connect(url, { connectTimeout: 8000, reconnectPeriod: 0 });
          const done = (ok: boolean) => {
            clearTimeout(timer);
            client.end(true);
            resolve(ok);
          };
          const timer = setTimeout(() => done(false), 9000);
          client.on("connect", () => done(true));
          client.on("error", () => done(false));
        }),
    ),
  );
  const count = reached.filter(Boolean).length;
  return {
    label: "Finding each other",
    state: count > 1 ? "good" : count ? "warn" : "bad",
    detail: count ? `${count} of ${BROKERS.length} public servers reached.` : "No public server reached. Check your internet, or try another network.",
  };
}

async function addresses(): Promise<Set<string>> {
  const pc = new RTCPeerConnection({ iceServers: iceServers() });
  const found = new Set<string>();
  try {
    pc.onicecandidate = (e) => {
      const type = / typ (\w+)/.exec(e.candidate?.candidate ?? "")?.[1];
      if (type) found.add(type);
    };
    pc.createDataChannel("check");
    await pc.setLocalDescription(await pc.createOffer());
    await new Promise<void>((resolve) => {
      pc.onicegatheringstatechange = () => pc.iceGatheringState === "complete" && resolve();
      setTimeout(resolve, 6000);
    });
  } finally {
    pc.close();
  }
  return found;
}

async function route(): Promise<CheckResult[]> {
  if (!("RTCPeerConnection" in window)) {
    return [{ label: "Direct connection", state: "bad", detail: "This browser can't make direct connections. Try Chrome, Edge, Firefox or Safari." }];
  }
  const mode = networkMode();
  const found = await addresses();
  if (mode === "local") {
    return [
      found.has("host")
        ? { label: "Local network", state: "good", detail: "Local only is on. The other device must be on the same Wi-Fi, set to Local only or Auto." }
        : { label: "Local network", state: "bad", detail: "No local address found. Join a Wi-Fi or hotspot, or choose Auto." },
    ];
  }
  const results: CheckResult[] = [
    found.has("srflx")
      ? { label: "Connecting over the internet", state: "good", detail: "Your network gave this device an internet address." }
      : {
          label: "Connecting over the internet",
          state: "bad",
          detail: "No internet address found. A firewall or VPN may be blocking it. Try another network, or Local only on the same Wi-Fi.",
        },
    mode === "auto"
      ? { label: "Local network", state: "good", detail: "Auto is on, so it is used when both devices share it." }
      : workDevice()
        ? { label: "Local network", state: "good", detail: "Off and locked: this is marked as a work device." }
        : { label: "Local network", state: "warn", detail: "Internet only is on. Two devices on the same Wi-Fi may need Auto, under Advanced settings." },
  ];
  if (getTurnServer()) {
    results.push(
      found.has("relay")
        ? { label: "Your relay server", state: "good", detail: "It answered." }
        : { label: "Your relay server", state: "bad", detail: "It didn't answer. Check the address and password." },
    );
  }
  return results;
}

async function permission(name: "camera" | "microphone", label: string): Promise<CheckResult> {
  try {
    const { state } = await navigator.permissions.query({ name: name as PermissionName });
    if (state === "denied") return { label, state: "bad", detail: "Blocked. Allow it in your browser's site settings." };
    return { label, state: "good", detail: state === "granted" ? "Allowed." : "You'll be asked when you first use it." };
  } catch {
    return { label, state: "good", detail: "Your browser asks when you first use it." };
  }
}

export async function runChecks(): Promise<CheckResult[]> {
  if (!navigator.onLine) return [{ label: "Internet", state: "bad", detail: "This device is offline." }];
  const [found, routes, mic, camera, kept] = await Promise.all([
    signalling(),
    route(),
    permission("microphone", "Microphone"),
    permission("camera", "Camera"),
    isKept(),
  ]);
  return [
    found,
    ...routes,
    mic,
    camera,
    { label: "Your data", state: kept ? "good" : "warn", detail: kept ? "Protected from automatic clearing." : "The browser may clear it if space runs low. Keep a backup." },
  ];
}
