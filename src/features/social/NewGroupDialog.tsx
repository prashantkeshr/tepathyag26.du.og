import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { useToast } from "@/components/ui/Toast";
import type { ContactRecord } from "@/services/storage/db";
import { createGroup } from "@/services/social/groups";
import { PeoplePicker } from "./PeoplePicker";

export function NewGroupDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="New group" description="Everyone you add needs to be online now.">
      {open && <Body onClose={onClose} />}
    </Dialog>
  );
}

function Body({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const { show } = useToast();
  const [name, setName] = useState("");
  const [members, setMembers] = useState<ContactRecord[]>([]);

  const create = async () => {
    const result = await createGroup(name, members);
    if ("error" in result) return show(result.error, "warning");
    onClose();
    navigate(`/chats/${result.id}`);
  };

  return (
    <div className="space-y-3">
      <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Group name" aria-label="Group name" className="w-full rounded-[var(--radius-md)] border border-border-strong bg-surface px-3 py-2 text-sm text-text-primary outline-none focus:border-accent" />
      <PeoplePicker
        selected={members.map((m) => m.id)}
        onPick={(c) => setMembers((list) => (list.some((m) => m.id === c.id) ? list.filter((m) => m.id !== c.id) : [...list, c]))}
      />
      <p className="text-xs text-text-tertiary">
        Members connect to each other directly. Those who don't know each other yet will, once they accept.
      </p>
      <div className="flex justify-end">
        <Button size="sm" disabled={!members.length} onClick={create}>
          Create group
        </Button>
      </div>
    </div>
  );
}
