import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Spinner } from "@/components/ui/Spinner";
import { db } from "@/services/storage/db";
import { formatCode, generateCode, parseCode } from "@/services/signaling/crypto";
import { pair } from "@/services/contacts/contacts";

export function QuickConnect() {
  const navigate = useNavigate();
  const hasProfile = useLiveQuery(async () => (await db.profile.get("local")) !== undefined, []);
  const [input, setInput] = useState("");
  const [active, setActive] = useState<{ code: string; role: "host" | "guest" } | null>(null);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => setSlow(true), active.role === "guest" ? 20000 : 90000);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [active]);
  const cancel = useRef<Promise<() => void> | null>(null);

  const stop = () => {
    cancel.current?.then((s) => s());
    cancel.current = null;
  };
  useEffect(() => stop, []);

  const begin = (code: string, role: "host" | "guest") => {
    if (!hasProfile) {
      navigate("/onboarding");
      return;
    }
    stop();
    setActive({ code, role });
    cancel.current = pair(code, role, (id) => navigate(`/chats/${id}`));
  };

  const parsed = parseCode(input);

  return (
    <Card className="space-y-4 p-5">
      <div>
        <p className="text-sm font-semibold text-text-primary">Connect with a short code</p>
        <p className="text-[13px] text-text-secondary">
          You'll both be saved as contacts and reconnect automatically whenever you both have Telepathy open.
        </p>
      </div>

      {active ? (
        <div className="space-y-3 text-center">
          <p className="font-mono text-3xl tracking-widest text-text-primary">{formatCode(active.code)}</p>
          <p className="flex items-center justify-center gap-2 text-sm text-text-secondary">
            <Spinner /> {active.role === "host" ? "Waiting for them to enter this code…" : "Looking for the other device…"}
          </p>
          {slow && (
            <p className="text-xs text-text-tertiary">
              Still trying. Check that the code matches and both devices are online. Some networks block direct
              connections; a relay server can be added in Settings.
            </p>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              stop();
              setActive(null);
            }}
          >
            Cancel
          </Button>
        </div>
      ) : (
        <>
          <Button className="w-full" onClick={() => begin(generateCode(), "host")}>
            Get a code
          </Button>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (parsed) begin(parsed, "guest");
            }}
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Enter their code"
              aria-label="Enter their code"
              autoCapitalize="characters"
              className="min-w-0 flex-1 rounded-[var(--radius-md)] border border-border-strong bg-surface px-3 py-2 font-mono text-sm uppercase text-text-primary placeholder:text-text-tertiary outline-none focus:border-accent"
            />
            <Button type="submit" variant="outline" disabled={!parsed}>
              Join
            </Button>
          </form>
        </>
      )}

      <p className="text-xs text-text-tertiary">
        To find each other, your devices exchange encrypted setup data through public MQTT brokers. Messages,
        files and calls don't go through them. Anyone who has the code can join, so share it privately.
      </p>
    </Card>
  );
}
