import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { db } from "@/services/storage/db";
import type { ContactRequest } from "@/services/contacts/requests";
import { chatName } from "@/utils/chatName";

/** "Someone wants to connect". Closes only by accepting or declining. */
export function RequestScreen({ request }: { request: ContactRequest }) {
  const [replace, setReplace] = useState(request.only?.conversationId ?? "");
  const [history, setHistory] = useState(true);
  const chats = useLiveQuery(async () => {
    const contacts = await db.contacts.toArray();
    return (await db.conversations.bulkGet(contacts.map((c) => c.conversationId))).filter((c) => c !== undefined).filter((c) => !c.hidden);
  }, [], []);
  const only = request.only;

  return (
    <div className="fixed inset-0 z-[95] flex items-end justify-center bg-[var(--color-overlay)] p-3 sm:items-center">
      <div role="alertdialog" aria-label="Connection request" className="max-h-[90dvh] w-full max-w-sm space-y-4 overflow-y-auto rounded-2xl border border-border-strong bg-surface-2 p-5 text-center shadow-2xl">
        <Avatar name={request.name} src={request.avatar} size="xl" className="mx-auto" />
        <div>
          <p className="break-words text-lg font-semibold text-text-primary">{request.name}</p>
          <p className="text-sm text-text-secondary">{only?.reason === "add" ? "wants to add you as a contact" : "wants to connect with you"}</p>
        </div>
        {request.safety && (
          <p className="rounded-xl bg-surface-3 px-3 py-2 text-sm text-text-secondary">
            Safety code <span className="font-mono text-base text-text-primary">{request.safety}</span>
            <span className="block text-xs">Their screen should show the same.</span>
          </p>
        )}
        {only?.reason === "add" && <p className="text-[13px] text-text-secondary">You'll reconnect by yourselves whenever you both have Telepathy open.</p>}
        {only && only.reason !== "add" && (
          <p role="alert" className="rounded-xl bg-danger-muted px-3 py-2 text-left text-[13px] text-text-primary">
            {only.reason === "reconnect" ? `You made that code to reconnect ${only.name}, but this isn't the device you had for them.` : `This claims to be ${only.name}, but its key is different.`}{" "}
            Accept only if you're sure it's them: a new phone, or a cleared browser.
          </p>
        )}
        {!only && chats.length > 0 && (
          <label className="block text-left text-xs text-text-tertiary">
            Add as
            <select value={replace} onChange={(e) => setReplace(e.target.value)} className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-2 py-2 text-sm text-text-primary">
              <option value="">A new contact</option>
              {chats.map((c) => (
                <option key={c.id} value={c.id}>
                  {chatName(c)}, back on a new device or cleared browser
                </option>
              ))}
            </select>
          </label>
        )}
        {replace && only?.reason !== "add" && (
          <label className="flex items-center gap-2 text-left text-[13px] text-text-secondary">
            <input type="checkbox" checked={history} onChange={(e) => setHistory(e.target.checked)} />
            Send them the last 100 messages of that chat
          </label>
        )}
        <div className="flex gap-3">
          <Button variant="outline" className="flex-1" onClick={() => request.answer(null)}>
            Decline
          </Button>
          <Button className="flex-1" onClick={() => request.answer({ replace: replace || undefined, sendHistory: !!replace && only?.reason !== "add" && history })}>
            {only && only.reason !== "add" ? `It's ${only.name}` : "Accept"}
          </Button>
        </div>
      </div>
    </div>
  );
}
