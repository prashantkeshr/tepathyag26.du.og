import { ConnectionCheck } from "./ConnectionCheck";
import { ChatSettings } from "./ChatSettings";
import { isKept, keepData } from "@/services/storage/persist";
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import {
  Pencil,
  Palette,
  Database,
  Sun,
  Moon,
  Monitor,
  Trash2,
} from "lucide-react";
import { db } from "@/services/storage/db";
import { useTheme, type ThemePreference } from "@/services/theme/ThemeProvider";
import { useToast } from "@/components/ui/Toast";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { Avatar } from "@/components/ui/Avatar";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { AlertSettings } from "@/features/settings/AlertSettings";
import { BackupSettings } from "@/features/settings/BackupSettings";
import { InstallSettings } from "@/features/settings/InstallSettings";
import { LookSettings } from "@/features/settings/LookSettings";
import { RelaySettings } from "@/features/settings/RelaySettings";
import { AdvancedSettings } from "@/features/settings/AdvancedSettings";
import { syncContacts } from "@/services/contacts/contacts";

function formatBytes(bytes: number) {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
}

export function SettingsPage() {
  const navigate = useNavigate();
  const profile = useLiveQuery(() => db.profile.get("local"), []);
  const { preference, setPreference } = useTheme();
  const { show } = useToast();
  const { hash } = useLocation();
  useEffect(() => {
    // Links such as /settings#backup land on that part.
    if (!hash) return;
    const timer = setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView({ block: "center" }), 100);
    return () => clearTimeout(timer);
  }, [hash]);
  const [kept, setKept] = useState(false);
  useEffect(() => {
    isKept().then(setKept);
  }, []);
  const [usage, setUsage] = useState<{ usage: number; quota: number } | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [counts, setCounts] = useState({ savedPeople: 0, conversations: 0, ideas: 0 });

  useEffect(() => {
    if (navigator.storage?.estimate) {
      navigator.storage.estimate().then((est) => {
        setUsage({ usage: est.usage ?? 0, quota: est.quota ?? 0 });
      });
    }
    Promise.all([db.savedPeople.count(), db.conversations.count(), db.ideas.count()]).then(
      ([savedPeople, conversations, ideas]) => setCounts({ savedPeople, conversations, ideas }),
    );
  }, []);

  const clearLocalData = async () => {
    await Promise.all([
      db.savedPeople.clear(),
      db.conversations.clear(),
      db.ideas.clear(),
      db.blockedUsers.clear(),
      db.messages.clear(),
      db.contacts.clear(),
      db.statuses.clear(),
    ]);
    await syncContacts();
    setCounts({ savedPeople: 0, conversations: 0, ideas: 0 });
    setConfirmOpen(false);
    show("Local conversation data cleared", "success");
  };

  return (
    <div>
      <PageHeader title="Settings" description="Preferences are stored locally on this device." />
      <div className="mx-auto max-w-2xl space-y-6 px-5 py-6 sm:px-8">
        <Card className="flex items-center gap-3 p-4">
          <Avatar
            name={profile?.displayName || "You"}
            src={profile?.visibility.avatar ? profile.avatarDataUrl : undefined}
            size="lg"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-text-primary">
              {profile?.displayName || "No profile yet"}
            </p>
            <p className="truncate text-[13px] text-text-secondary">
              {profile ? `${profile.interests.length} interests · stored on this device` : "Create your profile to get started"}
            </p>
          </div>
          <Button size="sm" variant="outline" iconLeft={<Pencil />} onClick={() => navigate("/onboarding")}>
            Edit
          </Button>
        </Card>

        <Card className="p-4">
          <div className="mb-3 flex items-center gap-2">
            <Palette className="size-4 text-text-tertiary" />
            <h2 className="text-sm font-semibold text-text-primary">Appearance</h2>
          </div>
          <SegmentedControl<ThemePreference>
            value={preference}
            onChange={setPreference}
            options={[
              { value: "light", label: "Light" },
              { value: "dark", label: "Dark" },
              { value: "system", label: "System" },
            ]}
          />
          <p className="mt-2 flex items-center gap-1.5 text-xs text-text-tertiary">
            {preference === "light" && <Sun className="size-3.5" />}
            {preference === "dark" && <Moon className="size-3.5" />}
            {preference === "system" && <Monitor className="size-3.5" />}
            {preference === "system" ? "Follows your device setting" : `Always ${preference}`}
          </p>
          <LookSettings />
        </Card>

        <Card className="p-4">
          <div className="mb-3 flex items-center gap-2">
            <Database className="size-4 text-text-tertiary" />
            <h2 className="text-sm font-semibold text-text-primary">Storage</h2>
          </div>
          <p className="mb-1 text-sm text-text-secondary">
            {kept ? "Protected: your browser won't clear chats to free space." : "Not protected: your browser may clear chats if space runs low. Installing the app usually helps."}
          </p>
          {!kept && (
            <Button size="sm" variant="outline" className="mb-3" onClick={() => keepData().then((ok) => (ok ? setKept(true) : show("Your browser didn't allow it. Try installing the app.", "warning")))}>
              Protect my data
            </Button>
          )}
          {usage && (
            <p className="mb-3 text-sm text-text-secondary">
              {formatBytes(usage.usage)} used
              {usage.quota > 0 && ` of ${formatBytes(usage.quota)} available`}
            </p>
          )}
          <div className="mb-3 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-[var(--radius-sm)] bg-surface-2 py-2">
              <p className="text-sm font-semibold text-text-primary">{counts.savedPeople}</p>
              <p className="text-[11px] text-text-tertiary">Saved people</p>
            </div>
            <div className="rounded-[var(--radius-sm)] bg-surface-2 py-2">
              <p className="text-sm font-semibold text-text-primary">{counts.conversations}</p>
              <p className="text-[11px] text-text-tertiary">Conversations</p>
            </div>
            <div className="rounded-[var(--radius-sm)] bg-surface-2 py-2">
              <p className="text-sm font-semibold text-text-primary">{counts.ideas}</p>
              <p className="text-[11px] text-text-tertiary">Ideas</p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            iconLeft={<Trash2 />}
            onClick={() => setConfirmOpen(true)}
          >
            Clear local data
          </Button>
        </Card>

        <ChatSettings />

        <ConnectionCheck />

        <InstallSettings />

        <BackupSettings />

        <AlertSettings />

        <RelaySettings />

        <AdvancedSettings />

      </div>

      <Dialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Clear local data?"
        description="This permanently removes saved people, conversation history, and ideas from this device. Your profile and settings are kept."
      >
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirmOpen(false)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={clearLocalData}>
            Clear data
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
