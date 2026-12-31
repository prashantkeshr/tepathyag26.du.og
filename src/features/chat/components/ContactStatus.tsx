import { useLiveQuery } from "dexie-react-hooks";
import { Unreachable } from "./Unreachable";
import { Button } from "@/components/ui/Button";
import { getPref } from "@/utils/preferences";
import { db } from "@/services/storage/db";
import { profileKey } from "@/utils/chatName";
import { safetyCode } from "@/services/contacts/certificate";
import { trustNewIdentity } from "@/services/contacts/contacts";

/** Under a contact's header: why messages are waiting, or the safety code. */
export function ContactStatus({ conversationId, connected }: { conversationId: string; connected: boolean }) {
  const contact = useLiveQuery(() => db.contacts.where("conversationId").equals(conversationId).first(), [conversationId]);
  const code = useLiveQuery(async () => {
    const mine = (await db.settings.get("fingerprint"))?.value as string | undefined;
    return mine && contact?.fingerprint ? safetyCode(mine, contact.fingerprint) : undefined;
  }, [contact?.fingerprint]);

  const offered = useLiveQuery(async () => (await db.conversations.get(conversationId))?.offered, [conversationId]);

  if (!contact) return null;

  if (offered && !contact.pendingFingerprint) {
    return (
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2 text-[13px] text-text-primary">
        <p className="min-w-0 flex-1">They now use the name "{offered.name}" and may have a new photo.</p>
        <Button size="sm" onClick={() => db.conversations.update(conversationId, { peerNickname: offered.name, peerAvatarDataUrl: offered.avatar, offered: undefined, keptProfile: undefined })}>
          Update
        </Button>
        <Button size="sm" variant="outline" onClick={() => db.conversations.update(conversationId, { offered: undefined, keptProfile: profileKey(offered.name, offered.avatar) })}>
          Keep mine
        </Button>
      </div>
    );
  }

  if (contact.pendingFingerprint) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 border-b border-border bg-danger-muted px-4 py-3">
        <p className="min-w-0 flex-1 text-[13px] text-text-primary">
          This contact's device identity has changed. It may be a reinstall or cleared browser data, or someone
          else using their key. Nothing is sent until you confirm with them.
        </p>
        <Button size="sm" variant="danger" onClick={() => trustNewIdentity(contact.id)}>
          Trust new identity
        </Button>
      </div>
    );
  }

  if (connected) {
    if (!code || getPref("safety", "on") !== "on") return null;
    return (
      <p className="border-b border-border px-4 py-1.5 text-center text-[11px] text-text-tertiary">
        Safety code {code}. It should match on their screen.
      </p>
    );
  }

  return <Unreachable contactId={contact.id} />;
}
