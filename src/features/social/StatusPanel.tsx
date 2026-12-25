import { useEffect, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { ImagePlus, Trash2, X } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { useToast } from "@/components/ui/Toast";
import { db, type StatusRecord } from "@/services/storage/db";
import { deleteStatus, postStatus, pruneStatuses } from "@/services/social/status";
import { chatName } from "@/utils/chatName";
import { clockTime } from "@/utils/chatTime";
import { cn } from "@/utils/cn";

/** Post a status and see your contacts'. Each disappears after a day. */
export function StatusPanel() {
  const { show } = useToast();
  const [text, setText] = useState("");
  const [viewing, setViewing] = useState<(StatusRecord & { who: string }) | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    pruneStatuses();
  }, []);

  const list = useLiveQuery(async () => {
    const all = await db.statuses.orderBy("createdAt").reverse().toArray();
    return Promise.all(
      all.map(async (s) => {
        const contact = s.from === "me" ? undefined : await db.contacts.get(s.from);
        const chat = contact && (await db.conversations.get(contact.conversationId));
        return { ...s, who: s.from === "me" ? "My status" : chat ? chatName(chat) : "Former contact" };
      }),
    );
  }, [], []);

  const post = async (file?: File) => {
    if (!text.trim() && !file) return;
    try {
      await postStatus(text.trim(), file);
      setText("");
    } catch {
      show("Couldn't use that picture", "warning");
    }
  };

  return (
    <div>
      <form
        className="flex items-center gap-2 px-3 py-2"
        onSubmit={(e) => {
          e.preventDefault();
          post();
        }}
      >
        <input value={text} maxLength={500} onChange={(e) => setText(e.target.value)} placeholder="Share a status" aria-label="Status text" className="min-w-0 flex-1 rounded-full bg-surface-2 px-3 py-2 text-sm text-text-primary outline-none" />
        <button type="button" aria-label="Post a picture" className="rounded-full p-2 text-text-secondary hover:bg-surface-2" onClick={() => fileRef.current?.click()}>
          <ImagePlus className="size-5" />
        </button>
        <button type="submit" disabled={!text.trim()} className="rounded-full bg-accent px-3 py-2 text-xs font-semibold text-text-on-accent disabled:opacity-40">
          Post
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            post(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </form>
      <p className="px-4 pb-2 text-xs text-text-tertiary">Visible to your contacts for 24 hours. They get it when you're both online.</p>
      {list.map((s) => (
        <button
          key={s.id}
          className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-surface-2"
          onClick={() => {
            setViewing(s);
            if (s.from !== "me") db.statuses.update(s.id, { seen: true });
          }}
        >
          <span className={cn("rounded-full p-0.5 ring-2", s.seen || s.from === "me" ? "ring-border-strong" : "ring-accent")}>
            <Avatar name={s.who} src={s.image} size="md" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-text-primary">{s.who}</span>
            <span className="block truncate text-xs text-text-tertiary">
              {clockTime(s.createdAt)}
              {s.text && ` · ${s.text}`}
            </span>
          </span>
        </button>
      ))}
      {!list.length && <p className="px-6 py-8 text-center text-sm text-text-tertiary">No statuses yet</p>}

      {viewing && (
        <div role="dialog" aria-label={`Status from ${viewing.who}`} className="fixed inset-0 z-[60] flex flex-col bg-black text-white">
          <div className="flex items-center gap-3 px-4 py-3">
            <p className="min-w-0 flex-1 truncate text-sm font-semibold">
              {viewing.who} · {clockTime(viewing.createdAt)}
            </p>
            {viewing.from === "me" && (
              <button
                aria-label="Delete status"
                className="p-2"
                onClick={() => {
                  deleteStatus(viewing.id);
                  setViewing(null);
                }}
              >
                <Trash2 className="size-5" />
              </button>
            )}
            <button autoFocus aria-label="Close" className="p-2" onClick={() => setViewing(null)}>
              <X className="size-5" />
            </button>
          </div>
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 p-4 text-center">
            {viewing.image && <img src={viewing.image} alt="" className="min-h-0 max-w-full flex-1 object-contain" />}
            {viewing.text && <p className={cn("max-w-lg break-words", viewing.image ? "text-base" : "text-2xl font-semibold")}>{viewing.text}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
