import { LocalNetworkToggle } from "./LocalNetworkToggle";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useNavigate } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { QrCode as QrIcon, ScanLine, Keyboard, Copy, Share2, Check, ClipboardPaste } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Spinner } from "@/components/ui/Spinner";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/utils/cn";
import { db } from "@/services/storage/db";
import { formatCode } from "@/services/signaling/crypto";
import { pair } from "@/services/contacts/contacts";
import { getWaitingCode } from "@/services/contacts/requests";
import type { LinkPhase } from "@/services/contacts/link";
import { QrCode } from "./QrCode";
import { QrScanner } from "./QrScanner";
import { inviteLink, readInvite } from "./invite";
import { closeInvite, getInvite, openInvite, subscribeInvite } from "./openInvite";

export type ConnectMode = "show" | "scan" | "enter";

const modes = [
  { id: "show", label: "My code", icon: QrIcon },
  { id: "scan", label: "Scan", icon: ScanLine },
  { id: "enter", label: "Enter code", icon: Keyboard },
] as const;

/** How far pairing has got. */
export function Progress({ phase, role }: { phase: LinkPhase; role: "host" | "guest" }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), role === "guest" || phase === "found" ? 20000 : 90000);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [role, phase]);

  const steps = [
    { id: "reaching", text: "Reaching the network" },
    { id: "waiting", text: role === "host" ? "Waiting for them to scan or enter it" : "Looking for the other device" },
    { id: "found", text: "Found them. Connecting securely" },
  ];
  if (phase === "declined") {
    return <p role="alert" className="text-center text-sm text-danger">They didn't accept. Ask them for a new code.</p>;
  }
  if (phase === "approval") {
    const code = getWaitingCode();
    return (
      <p role="status" className="text-center text-sm text-text-primary">
        {role === "guest" ? "Waiting for them to accept…" : "Waiting for your answer…"}
        {role === "guest" && code && <span className="mt-1 block text-text-secondary">Safety code {code}</span>}
      </p>
    );
  }
  const at = steps.findIndex((s) => s.id === phase);

  return (
    <div className="space-y-2" role="status">
      <ol className="mx-auto w-fit space-y-1.5">
        {steps.map((s, i) => (
          <li key={s.id} className={cn("flex items-center gap-2 text-sm", i > at ? "text-text-tertiary" : "text-text-primary")}>
            {i < at ? <Check className="size-4 text-success" /> : i === at ? <Spinner /> : <span className="size-4" />}
            {s.text}
          </li>
        ))}
      </ol>
      {slow && (
        <p className="text-center text-xs text-text-tertiary">
          Taking longer than usual. Check that both devices are online and the code matches. Some networks block
          direct connections; you can add a relay server in Settings.
        </p>
      )}
    </div>
  );
}

/** Joining someone else's code, for as long as this is on screen. */
function Joining({ code }: { code: string }) {
  const navigate = useNavigate();
  const [phase, setPhase] = useState<LinkPhase>("reaching");
  useEffect(() => {
    const cancel = pair(code, "guest", (id) => navigate(`/chats/${id}`), setPhase);
    return () => {
      cancel.then((stop) => stop()).catch(() => {});
    };
  }, [code, navigate]);
  return <Progress phase={phase} role="guest" />;
}

/** Your own code. It keeps waiting after you leave this screen. */
function MyCode() {
  const navigate = useNavigate();
  const { show } = useToast();
  const invite = useSyncExternalStore(subscribeInvite, getInvite);
  useEffect(() => {
    openInvite();
  }, []);
  useEffect(() => {
    // Keeps the screen on while they are pointing a camera at it.
    let lock: WakeLockSentinel | undefined;
    let gone = false;
    navigator.wakeLock?.request("screen").then(
      (l) => {
        if (gone) l.release();
        else lock = l;
      },
      () => {},
    );
    return () => {
      gone = true;
      lock?.release();
    };
  }, []);
  useEffect(() => {
    if (!invite?.paired) return;
    navigate(`/chats/${invite.paired}`);
    closeInvite();
  }, [invite?.paired, navigate]);

  if (!invite) {
    return (
      <div className="space-y-3 py-6 text-center">
        <p className="text-sm text-text-secondary">That code has expired.</p>
        <Button size="sm" onClick={() => openInvite()}>
          New code
        </Button>
      </div>
    );
  }
  const link = inviteLink(invite.code);
  const copy = () =>
    navigator.clipboard.writeText(link).then(
      () => show("Invite link copied", "success"),
      () => show("Couldn't copy. Share the code instead.", "warning"),
    );

  return (
    <div className="space-y-4 text-center">
      <QrCode value={link} />
      <p className="text-[13px] text-text-secondary">They scan this with any camera, or type the code:</p>
      <p className="font-mono text-3xl tracking-widest text-text-primary">{formatCode(invite.code)}</p>
      <div className="flex justify-center gap-2">
        <Button size="sm" variant="outline" iconLeft={<Copy />} onClick={copy}>
          Copy link
        </Button>
        {"share" in navigator && (
          <Button size="sm" variant="outline" iconLeft={<Share2 />} onClick={() => navigator.share({ title: "Chat with me on Telepathy", url: link }).catch(() => {})}>
            Share
          </Button>
        )}
      </div>
      <Progress phase={invite.phase} role="host" />
      <p className="text-xs text-text-tertiary">The code stays active for 30 minutes while Telepathy is open.</p>
    </div>
  );
}

/** A name is all it takes to start; the full profile can come later. */
function NameFirst() {
  const [name, setName] = useState("");
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const now = Date.now();
        db.profile.put({
          id: "local",
          displayName: name.trim(),
          languagesSpoken: [],
          languagesLearning: [],
          preferredLanguage: "",
          interests: [],
          intents: [],
          conversationStyle: [],
          visibility: { avatar: true, interests: true, languages: true, about: true },
          createdAt: now,
          updatedAt: now,
        });
      }}
    >
      <p className="text-sm font-semibold text-text-primary">What should they call you?</p>
      <input
        autoFocus
        value={name}
        maxLength={40}
        onChange={(e) => setName(e.target.value)}
        aria-label="Your name"
        placeholder="Your name"
        className="w-full rounded-[var(--radius-md)] border border-border-strong bg-surface px-3 py-2.5 text-sm text-text-primary outline-none focus:border-accent"
      />
      <Button type="submit" className="w-full" disabled={!name.trim()}>
        Continue
      </Button>
      <p className="text-xs text-text-tertiary">Stored on this device. No account needed.</p>
    </form>
  );
}

export function ConnectPanel({ initialMode = "show", invite }: { initialMode?: ConnectMode; invite?: string }) {
  const hasProfile = useLiveQuery(async () => (await db.profile.get("local")) !== undefined, []);
  const [mode, setMode] = useState<ConnectMode>(invite ? "enter" : initialMode);
  const [input, setInput] = useState(invite ? formatCode(invite) : "");
  // An opened link waits for a tap: merely following it shouldn't connect you.
  const [joining, setJoining] = useState<string | null>(null);
  const parsed = readInvite(input);
  const { show } = useToast();
  const paste = async () => {
    const code = readInvite(await navigator.clipboard.readText().catch(() => ""));
    if (!code) return show("Nothing to paste. Copy their code or link first.", "warning");
    setInput(formatCode(code));
    setJoining(code);
  };

  if (hasProfile === undefined) return null;
  if (!hasProfile) {
    return (
      <Card className="p-5">
        <NameFirst />
      </Card>
    );
  }

  return (
    <Card className="space-y-4 p-5">
      <div role="tablist" className="grid grid-cols-3 gap-1 rounded-full bg-surface-2 p-1">
        {modes.map((m) => (
          <button
            key={m.id}
            role="tab"
            aria-selected={mode === m.id}
            onClick={() => {
              setMode(m.id);
              setJoining(null);
            }}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-full py-2 text-xs font-semibold",
              mode === m.id ? "bg-accent text-text-on-accent" : "text-text-secondary",
            )}
          >
            <m.icon className="size-4" />
            {m.label}
          </button>
        ))}
      </div>

      {joining ? (
        <div className="space-y-4">
          <p className="text-center font-mono text-2xl tracking-widest text-text-primary">{formatCode(joining)}</p>
          <Joining code={joining} />
          <div className="flex justify-center">
            <Button variant="ghost" size="sm" onClick={() => setJoining(null)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : mode === "show" ? (
        <MyCode />
      ) : mode === "scan" ? (
        <QrScanner onCode={setJoining} />
      ) : (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (parsed) setJoining(parsed);
          }}
        >
          {invite && <p className="text-center text-sm text-text-primary">You've been invited to chat.</p>}
          <input
            autoFocus
            value={input}
            onChange={(e) => setInput(e.target.value)}
            // A pasted code or link connects without another tap.
            onPaste={(e) => {
              const code = readInvite(e.clipboardData.getData("text"));
              if (!code) return;
              e.preventDefault();
              setInput(formatCode(code));
              setJoining(code);
            }}
            placeholder="Code or invite link"
            aria-label="Code or invite link"
            autoCapitalize="characters"
            className="w-full rounded-[var(--radius-md)] border border-border-strong bg-surface px-3 py-3 text-center font-mono text-lg text-text-primary outline-none placeholder:text-sm placeholder:text-text-tertiary focus:border-accent"
          />
          <Button type="submit" className="w-full" disabled={!parsed}>
            Connect
          </Button>
          {!invite && !!navigator.clipboard?.readText && (
            <Button type="button" variant="outline" className="w-full" iconLeft={<ClipboardPaste />} onClick={paste}>
              Paste and connect
            </Button>
          )}
        </form>
      )}

      <div className="rounded-xl border border-border px-3 py-1">
        <LocalNetworkToggle />
      </div>

      <p className="text-center text-xs text-text-tertiary">
        Your devices find each other through public MQTT brokers, which only see encrypted setup data. Nobody is added
        until you accept them.
      </p>
    </Card>
  );
}
