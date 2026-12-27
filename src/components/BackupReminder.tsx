import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { Button } from "@/components/ui/Button";
import { db } from "@/services/storage/db";
import { backupDue, snoozeBackup } from "@/services/backup/reminder";

export function BackupReminder({ className }: { className?: string }) {
  const navigate = useNavigate();
  const [dismissed, setDismissed] = useState(false);
  const due = useLiveQuery(async () => {
    const added = (await db.contacts.toArray()).map((c) => c.addedAt);
    return backupDue(added.length ? Math.min(...added) : undefined);
  }, []);

  if (!due || dismissed) return null;
  return (
    <div role="status" className={`flex flex-wrap items-center gap-2 rounded-2xl border border-border-strong bg-surface-2 px-4 py-3 text-[13px] text-text-primary ${className ?? ""}`}>
      <p className="min-w-0 flex-1 basis-48">Back up your chats and contacts. A lost or cleared phone can't get them back without one.</p>
      <Button size="sm" onClick={() => navigate("/settings#backup")}>
        Back up
      </Button>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          snoozeBackup();
          setDismissed(true);
        }}
      >
        Later
      </Button>
    </div>
  );
}
