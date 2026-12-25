import { useState } from "react";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { getPref, setPref } from "@/utils/preferences";
import { Card } from "@/components/ui/Card";

export function AlertSettings() {
  const supported = "Notification" in window;
  const [sounds, setSounds] = useState(() => getPref("sounds", "on") === "on");
  const [receipts, setReceipts] = useState(() => getPref("receipts", "on") === "on");
  const toggle = (key: string, on: boolean, apply: (v: boolean) => void) => {
    setPref(key, on ? "on" : "off");
    apply(on);
  };
  const [permission, setPermission] = useState(supported ? Notification.permission : "denied");

  return (
    <Card className="p-4">
      <div className="mb-2 flex items-center gap-2">
        <Bell className="size-4 text-text-tertiary" />
        <h2 className="text-sm font-semibold text-text-primary">Notifications</h2>
      </div>
      <p className="mb-3 text-[13px] text-text-secondary">
        Get a system notification for messages and calls while Telepathy is open in the background. Nothing can
        arrive once it is closed. Some mobile browsers don't support this.
      </p>
      {permission === "granted" ? (
        <p className="text-sm text-text-primary">Notifications are on.</p>
      ) : permission === "denied" ? (
        <p className="text-sm text-text-secondary">
          {supported ? "Blocked. Allow them in your browser's site settings." : "This browser doesn't support them."}
        </p>
      ) : (
        <Button size="sm" variant="outline" onClick={() => Notification.requestPermission().then(setPermission)}>
          Turn on notifications
        </Button>
      )}
      <div className="mt-4 space-y-2 border-t border-border pt-3 text-[13px] text-text-secondary">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={sounds} onChange={(e) => toggle("sounds", e.target.checked, setSounds)} />
          Ring and vibrate for calls
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={receipts} onChange={(e) => toggle("receipts", e.target.checked, setReceipts)} />
          Send read receipts
        </label>
      </div>
    </Card>
  );
}
