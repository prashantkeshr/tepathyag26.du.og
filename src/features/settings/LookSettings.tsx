import { useState } from "react";
import { cn } from "@/utils/cn";
import { ACCENTS, applyLook, getPref, setPref, TEXT_SIZES, WALLPAPERS } from "@/utils/preferences";

const swatch = { indigo: "#7c8cf8", teal: "#2dd4bf", green: "#4ade80", rose: "#fb7185", amber: "#fbbf24" };

function useLook(key: string, fallback: string) {
  const [value, setValue] = useState(() => getPref(key, fallback));
  const change = (next: string) => {
    setPref(key, next);
    setValue(next);
    applyLook();
  };
  return [value, change] as const;
}

function Choices({ label, options, value, onPick }: { label: string; options: readonly string[]; value: string; onPick: (v: string) => void }) {
  return (
    <div>
      <p className="mb-1.5 text-xs font-medium text-text-secondary">{label}</p>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button key={o} aria-pressed={value === o} onClick={() => onPick(o)} className={cn("rounded-full border px-3 py-1 text-xs capitalize", value === o ? "border-accent bg-accent-muted text-accent" : "border-border text-text-secondary")}>
            {o}
          </button>
        ))}
      </div>
    </div>
  );
}

export function LookSettings() {
  const [accent, setAccent] = useLook("accent", "indigo");
  const [size, setSize] = useLook("text-size", "normal");
  const [wallpaper, setWallpaper] = useLook("wallpaper", "dots");

  return (
    <div className="mt-4 space-y-3 border-t border-border pt-3">
      <div>
        <p className="mb-1.5 text-xs font-medium text-text-secondary">Accent colour</p>
        <div className="flex gap-3">
          {ACCENTS.map((a) => (
            <button key={a} aria-label={a} aria-pressed={accent === a} onClick={() => setAccent(a)} className={cn("size-8 rounded-full border-2", accent === a ? "border-text-primary" : "border-transparent")} style={{ background: swatch[a] }} />
          ))}
        </div>
      </div>
      <Choices label="Text size" options={TEXT_SIZES} value={size} onPick={setSize} />
      <Choices label="Chat background" options={WALLPAPERS} value={wallpaper} onPick={setWallpaper} />
    </div>
  );
}
