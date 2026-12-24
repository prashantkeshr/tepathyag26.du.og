import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { restoreBackup, type RestoreSummary } from "@/services/backup/backup";

export function RestoreForm() {
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<RestoreSummary | null>(null);

  const restore = async (e: FormEvent) => {
    e.preventDefault();
    if (!file || !password) return;
    setBusy(true);
    setError(null);
    try {
      setDone(await restoreBackup(file, password));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div role="status" className="space-y-2 text-[13px] text-text-secondary">
        <p className="text-text-primary">
          Restored. Chats added: {done.added.conversations ?? 0}. Messages: {done.added.messages ?? 0}. Contacts:{" "}
          {done.added.contacts ?? 0}.
        </p>
        {!!done.added.contacts && (
          <p>
            {done.contactsWillReconnect
              ? "Contacts will see that your device identity changed. They need to tap “Trust new identity” once."
              : "This device already had contacts, so the restored ones need pairing again with a new code."}
          </p>
        )}
        <p>Use one device at a time: don't keep the old one running with the same contacts.</p>
        {/* A full load, so connections restart with the restored data. */}
        <Button size="sm" onClick={() => window.location.assign("/chats")}>
          Open my chats
        </Button>
      </div>
    );
  }

  return (
    <form className="space-y-2" onSubmit={restore}>
      <input
        type="file"
        accept=".tpbackup"
        aria-label="Backup file"
        onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        className="block w-full text-[13px] text-text-secondary"
      />
      <input
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        placeholder="Backup password"
        aria-label="Password for the backup file"
        className="w-full rounded-[var(--radius-md)] border border-border-strong bg-surface px-3 py-2 text-sm text-text-primary outline-none focus:border-accent"
      />
      {error && <p role="alert" className="text-xs text-danger">{error}</p>}
      <Button type="submit" size="sm" variant="outline" disabled={!file || !password} loading={busy}>
        Restore backup
      </Button>
    </form>
  );
}
