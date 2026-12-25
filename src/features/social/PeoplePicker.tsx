import { useLiveQuery } from "dexie-react-hooks";
import { Avatar } from "@/components/ui/Avatar";
import { db, type ContactRecord } from "@/services/storage/db";
import { useOnline } from "@/hooks/useOnline";
import { chatName } from "@/utils/chatName";
import { cn } from "@/utils/cn";

/** Contacts with who is online; only they can be picked. */
export function PeoplePicker({ exclude, selected, onPick }: { exclude?: string; selected?: string[]; onPick: (contact: ContactRecord) => void }) {
  const online = useOnline();
  const people = useLiveQuery(async () => {
    const contacts = (await db.contacts.toArray()).filter((c) => c.id !== exclude);
    const chats = await db.conversations.bulkGet(contacts.map((c) => c.conversationId));
    return contacts.flatMap((contact, i) => (chats[i] && !chats[i]!.hidden ? [{ contact, chat: chats[i]! }] : []));
  }, [exclude], []);

  if (!people.length) return <p className="py-2 text-sm text-text-secondary">Connect with more people first.</p>;
  return (
    <div className="max-h-64 overflow-y-auto">
      {people.map(({ contact, chat }) => {
        const here = online.has(contact.conversationId);
        const picked = selected?.includes(contact.id);
        return (
          <button key={contact.id} disabled={!here} aria-pressed={selected ? picked : undefined} onClick={() => onPick(contact)} className={cn("flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-surface-3 disabled:opacity-40", picked && "bg-accent-muted")}>
            <Avatar name={chatName(chat)} src={chat.peerAvatarDataUrl} size="sm" />
            <span className="min-w-0 flex-1 truncate text-sm text-text-primary">{chatName(chat)}</span>
            <span className="text-xs text-text-tertiary">{picked ? "✓" : here ? "online" : "offline"}</span>
          </button>
        );
      })}
    </div>
  );
}
