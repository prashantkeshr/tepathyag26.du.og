import { useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { ConnectPanel, type ConnectMode } from "@/features/connect/ConnectPanel";

export function NewChatPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as { mode?: ConnectMode; invite?: string } | null;
  return (
    <div>
      <PageHeader
        title="New chat"
        actions={
          <Button variant="ghost" size="sm" iconLeft={<ArrowLeft />} onClick={() => navigate("/chats")}>
            Back
          </Button>
        }
      />
      <div className="mx-auto max-w-md space-y-3 px-4 py-5">
        {/* Keyed so following a second link or shortcut starts fresh. */}
        <ConnectPanel key={location.key} initialMode={state?.mode} invite={state?.invite} />
        <p className="text-center text-xs text-text-tertiary">
          Prefer no brokers?{" "}
          <button className="text-accent underline" onClick={() => navigate("/rooms/host")}>
            Create
          </button>{" "}
          or{" "}
          <button className="text-accent underline" onClick={() => navigate("/rooms/join")}>
            join
          </button>{" "}
          with long codes.
        </p>
      </div>
    </div>
  );
}
