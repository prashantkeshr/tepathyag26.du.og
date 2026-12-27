import { useState, type FormEvent } from "react";
import { Archive } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { noteBackup } from "@/services/backup/reminder";
import { createBackup, MIN_PASSWORD } from "@/services/backup/backup";
import { RestoreForm } from "./RestoreForm";

const field =
  "w-full rounded-[var(--radius-md)] border border-border-strong bg-surface px-3 py-2 text-sm text-text-primary placeholder:text-text-tertiary outline-none focus:border-accent";

export function BackupSettings() {
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [includeFiles, setIncludeFiles] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const ready = password.length >= MIN_PASSWORD && password === repeat;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    setMessage(null);
    try {
      const url = URL.createObjectURL(await createBackup(password, includeFiles));
      const a = document.createElement("a");
      a.href = url;
      a.download = `telepathy-backup-${new Date().toISOString().slice(0, 10)}.tpbackup`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      noteBackup();
      setPassword("");
      setRepeat("");
      setMessage("Backup created. Check your downloads, and keep the password: it can't be recovered.");
    } catch {
      setMessage("Couldn't create the backup. If you have many large files, try leaving them out.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="space-y-4 p-4">
      <div id="backup" className="flex items-center gap-2">
        <Archive className="size-4 text-text-tertiary" />
        <h2 className="text-sm font-semibold text-text-primary">Backup and restore</h2>
      </div>
      <p className="text-[13px] text-text-secondary">
        Your chats and contacts exist only in this browser. Clearing its data deletes them, unless you have a backup.
      </p>

      <form className="space-y-2" onSubmit={save}>
        <input className={field} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={`Password (at least ${MIN_PASSWORD} characters)`} aria-label="Backup password" />
        <input className={field} type="password" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} placeholder="Repeat password" aria-label="Repeat backup password" />
        {repeat && password !== repeat && <p className="text-xs text-danger">The passwords don't match.</p>}
        <label className="flex items-center gap-2 text-[13px] text-text-secondary">
          <input type="checkbox" checked={includeFiles} onChange={(e) => setIncludeFiles(e.target.checked)} />
          Include photos, voice messages and files
        </label>
        <Button type="submit" size="sm" disabled={!ready} loading={busy}>
          Download backup
        </Button>
        {message && <p role="status" className="text-xs text-text-secondary">{message}</p>}
      </form>

      <div className="border-t border-border pt-3">
        <h3 className="mb-2 text-[13px] font-semibold text-text-primary">Restore</h3>
        <RestoreForm />
      </div>
    </Card>
  );
}
