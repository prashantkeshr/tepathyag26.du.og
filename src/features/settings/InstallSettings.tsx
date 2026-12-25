import { useSyncExternalStore } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { canInstall, install, isInstalled, subscribeInstall } from "@/services/pwa/install";

export function InstallSettings() {
  const offered = useSyncExternalStore(subscribeInstall, canInstall);
  return (
    <Card className="p-4">
      <div className="mb-2 flex items-center gap-2">
        <Download className="size-4 text-text-tertiary" />
        <h2 className="text-sm font-semibold text-text-primary">Install app</h2>
      </div>
      <p className="mb-3 text-[13px] text-text-secondary">
        Telepathy can sit on your home screen and open without a network. Connecting and messaging still need one.
      </p>
      {isInstalled() ? (
        <p className="text-sm text-text-primary">You're using the installed app.</p>
      ) : offered ? (
        <Button size="sm" onClick={install}>
          Install Telepathy
        </Button>
      ) : (
        <p className="text-[13px] text-text-tertiary">
          In your browser's menu, choose "Install app" or "Add to Home screen".
        </p>
      )}
    </Card>
  );
}
