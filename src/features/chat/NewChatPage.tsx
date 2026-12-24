import { useNavigate } from "react-router-dom";
import { ArrowLeft, DoorOpen, LogIn } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { QuickConnect } from "@/features/rooms/components/QuickConnect";

const manual = [
  { to: "/rooms/host", icon: DoorOpen, title: "Create a room with a long code", text: "No brokers: you pass the codes yourselves." },
  { to: "/rooms/join", icon: LogIn, title: "Join with a long code", text: "Have a long code from someone? Enter it here." },
];

export function NewChatPage() {
  const navigate = useNavigate();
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
      <div className="mx-auto max-w-xl space-y-3 px-5 py-6 sm:px-8">
        <QuickConnect />
        <p className="pt-2 text-xs font-medium uppercase tracking-wide text-text-tertiary">Connect without brokers</p>
        {manual.map((m) => (
          <Card key={m.to} className="hover-lift flex cursor-pointer items-center gap-4 p-4" onClick={() => navigate(m.to)}>
            <m.icon className="size-5 text-accent" />
            <div>
              <p className="text-sm font-semibold text-text-primary">{m.title}</p>
              <p className="text-[13px] text-text-secondary">{m.text}</p>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
