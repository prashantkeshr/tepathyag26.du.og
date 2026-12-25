import { useEffect, useSyncExternalStore } from "react";
import { Copy, Share2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { useToast } from "@/components/ui/Toast";
import { formatCode } from "@/services/signaling/crypto";
import { QrCode } from "./QrCode";
import { Progress } from "./ConnectPanel";
import { inviteLink } from "./invite";
import { closeInvite, getInvite, openInvite, subscribeInvite } from "./openInvite";

/** A QR and link that bring someone into this chat, rather than a new one. */
export function ChatInviteDialog({ open, conversationId, name, onClose }: { open: boolean; conversationId: string; name: string; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title={`Connect ${name} to this chat`}>
      {open && <Body conversationId={conversationId} name={name} onClose={onClose} />}
    </Dialog>
  );
}

function Body({ conversationId, name, onClose }: { conversationId: string; name: string; onClose: () => void }) {
  const { show } = useToast();
  const invite = useSyncExternalStore(subscribeInvite, getInvite);
  useEffect(() => {
    openInvite(conversationId);
  }, [conversationId]);
  const mine = invite?.target === conversationId ? invite : null;
  useEffect(() => {
    if (!mine?.paired) return;
    show("Connected to this chat", "success");
    closeInvite();
    onClose();
  }, [mine?.paired, onClose, show]);

  if (!mine) return <p className="py-6 text-center text-sm text-text-secondary">That code has expired. Close and open this again.</p>;
  const link = inviteLink(mine.code);

  return (
    <div className="max-h-[70dvh] space-y-4 overflow-y-auto text-center">
      <QrCode value={link} />
      <p className="font-mono text-2xl tracking-widest text-text-primary">{formatCode(mine.code)}</p>
      <div className="flex justify-center gap-2">
        <Button
          size="sm"
          variant="outline"
          iconLeft={<Copy />}
          onClick={() =>
            navigator.clipboard.writeText(link).then(
              () => show("Link copied", "success"),
              () => show("Couldn't copy. Share the code instead.", "warning"),
            )
          }
        >
          Copy link
        </Button>
        {"share" in navigator && (
          <Button size="sm" variant="outline" iconLeft={<Share2 />} onClick={() => navigator.share({ title: "Chat with me on Telepathy", url: link }).catch(() => {})}>
            Share
          </Button>
        )}
      </div>
      <Progress phase={mine.phase} role="host" />
      <p className="text-xs text-text-tertiary">
        Send this only to {name}. Whoever opens it takes this chat's place on their side: a new phone or browser of theirs
        replaces the old link. Earlier messages stay on your device and aren't sent to it.
      </p>
    </div>
  );
}
