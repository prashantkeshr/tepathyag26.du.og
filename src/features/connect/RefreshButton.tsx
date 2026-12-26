import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { refreshContacts } from "@/services/contacts/contacts";
import { cn } from "@/utils/cn";

/** Connects again to one chat, or to everyone who isn't reachable. */
export function RefreshButton({ conversationId, className }: { conversationId?: string; className?: string }) {
  const { show } = useToast();
  const [busy, setBusy] = useState(false);
  const label = conversationId ? "Refresh connection" : "Refresh connections";

  const refresh = async () => {
    setBusy(true);
    const { online, total } = await refreshContacts(conversationId);
    setBusy(false);
    if (!total) return show("No contacts to reach yet. Connect with someone first.", "info");
    if (conversationId) show(online ? "Connected" : "Still offline. They need Telepathy open.", online ? "success" : "warning");
    else show(`${online} of ${total} online`, online ? "success" : "warning");
  };

  return (
    <button aria-label={label} title={label} disabled={busy} onClick={refresh} className={cn("flex shrink-0 items-center justify-center rounded-full p-2 text-text-secondary hover:bg-surface-3 hover:text-text-primary", className)}>
      <RefreshCw className={cn("size-5", busy && "animate-spin text-accent")} />
    </button>
  );
}
