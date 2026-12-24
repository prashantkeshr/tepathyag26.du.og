import { useState, type FormEvent } from "react";
import { Server } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { useToast } from "@/components/ui/Toast";
import { getTurnServer, setTurnServer } from "@/services/webrtc/ice";

const field =
  "w-full rounded-[var(--radius-md)] border border-border-strong bg-surface px-3 py-2 text-sm text-text-primary placeholder:text-text-tertiary outline-none focus:border-accent";

export function RelaySettings() {
  const { show } = useToast();
  const [urls, setUrls] = useState(() => getTurnServer()?.urls ?? "");
  const [username, setUsername] = useState(() => getTurnServer()?.username ?? "");
  const [credential, setCredential] = useState(() => getTurnServer()?.credential ?? "");

  const save = (e: FormEvent) => {
    e.preventDefault();
    const address = urls.trim();
    if (address && !/^turns?:/i.test(address)) {
      show("The address must start with turn: or turns:", "warning");
      return;
    }
    setTurnServer(address ? { urls: address, username, credential } : null);
    show(address ? "Relay saved. It applies to new connections." : "Relay removed", "success");
  };

  return (
    <Card className="p-4">
      <div className="mb-2 flex items-center gap-2">
        <Server className="size-4 text-text-tertiary" />
        <h2 className="text-sm font-semibold text-text-primary">Relay (TURN) server</h2>
      </div>
      <p className="mb-3 text-[13px] text-text-secondary">
        Some mobile and office networks block direct connections. If yours does, add a TURN server you trust.
        Leave the address empty to connect directly only.
      </p>
      <form className="space-y-2" onSubmit={save}>
        <input className={field} value={urls} onChange={(e) => setUrls(e.target.value)} placeholder="turn:turn.example.com:3478" aria-label="TURN address" />
        <input className={field} value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Username" aria-label="TURN username" autoComplete="off" />
        <input className={field} type="password" value={credential} onChange={(e) => setCredential(e.target.value)} placeholder="Password" aria-label="TURN password" autoComplete="off" />
        <Button type="submit" size="sm" variant="outline">
          Save
        </Button>
      </form>
    </Card>
  );
}
