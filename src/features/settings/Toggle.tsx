import { useState, type ReactNode } from "react";

export function Toggle({ label, hint, initial, onChange }: { label: string; hint?: ReactNode; initial: boolean; onChange: (on: boolean) => void }) {
  const [on, setOn] = useState(initial);
  return (
    <label className="flex cursor-pointer items-start justify-between gap-3 py-1.5 text-left">
      <span className="min-w-0">
        <span className="block text-sm text-text-primary">{label}</span>
        {hint && <span className="block text-xs text-text-tertiary">{hint}</span>}
      </span>
      <input
        type="checkbox"
        role="switch"
        className="mt-1 size-4 shrink-0 accent-[var(--color-accent)]"
        checked={on}
        onChange={(e) => {
          setOn(e.target.checked);
          onChange(e.target.checked);
        }}
      />
    </label>
  );
}
