import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/services/storage/db";

export function UnreadBadge({ className }: { className?: string }) {
  const count = useLiveQuery(() => db.messages.filter((m) => m.unread === true).count(), [], 0);
  if (!count) return null;
  return (
    <span aria-label={`${count} unread`} className={`rounded-full bg-accent px-1.5 text-[10px] font-semibold text-text-on-accent ${className ?? ""}`}>
      {count > 9 ? "9+" : count}
    </span>
  );
}
