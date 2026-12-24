import { useState } from "react";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";

export function AlertSettings() {
  const supported = "Notification" in window;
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
    </Card>
  );
}
