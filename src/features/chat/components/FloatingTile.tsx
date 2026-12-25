import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { cn } from "@/utils/cn";
import { getPref, setPref } from "@/utils/preferences";

const EDGE = 12;
const MIN_HEIGHT = 110;
const clamp = (n: number, min: number, max: number) => Math.min(Math.max(n, min), Math.max(min, max));

interface Place {
  x: "left" | "right";
  y: "top" | "bottom";
  /** Height as a share of the screen, so it suits phones and laptops alike. */
  size: number;
}

/** A video that either fills its parent or floats over it, where it can be
 * dragged to a corner and resized. It stays the same element both ways, so
 * playback never restarts. */
export function FloatingTile({
  floating,
  ratio,
  storeKey,
  initial,
  bottomInset = EDGE,
  onTap,
  tapLabel,
  hidden,
  children,
}: {
  floating: boolean;
  ratio: number;
  storeKey: string;
  initial: Place;
  bottomInset?: number;
  onTap?: () => void;
  tapLabel?: string;
  /** Keeps playing (for its sound) without being shown. */
  hidden?: boolean;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [bounds, setBounds] = useState({ w: 0, h: 0 });
  const [place, setPlace] = useState<Place>(() => {
    try {
      return { ...initial, ...JSON.parse(getPref(storeKey, "{}")) };
    } catch {
      return initial;
    }
  });
  const [drag, setDrag] = useState<{ left: number; top: number } | null>(null);
  const dragged = useRef(false);

  // Measured straight away too: the observer only reports once a frame is drawn.
  useLayoutEffect(() => {
    const parent = ref.current!.parentElement!;
    const measure = () => setBounds({ w: parent.clientWidth, h: parent.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(parent);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [floating, hidden]);

  const change = (patch: Partial<Place>) => {
    const next = { ...place, ...patch };
    setPlace(next);
    setPref(storeKey, JSON.stringify(next));
  };

  const maxHeight = Math.min(bounds.h * 0.7, (bounds.w * 0.75) / ratio);
  const height = clamp(place.size * bounds.h, Math.min(MIN_HEIGHT, maxHeight), maxHeight);
  const width = height * ratio;
  const left = drag?.left ?? (place.x === "left" ? EDGE : bounds.w - width - EDGE);
  const top = drag?.top ?? (place.y === "top" ? 64 : bounds.h - height - bottomInset);

  /** Follows the pointer anywhere in the window: a quick drag leaves the tile
   * behind before the first movement arrives. */
  const track = (move: (e: PointerEvent) => void, end?: (e: PointerEvent) => void) => {
    const stop = (e: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      end?.(e);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  };

  const down = (e: ReactPointerEvent) => {
    dragged.current = false;
    const from = { x: e.clientX, y: e.clientY };
    const at = (p: PointerEvent) => ({
      left: clamp(left + p.clientX - from.x, 0, bounds.w - width),
      top: clamp(top + p.clientY - from.y, 0, bounds.h - height),
    });
    track(
      (p) => {
        if (!dragged.current && Math.hypot(p.clientX - from.x, p.clientY - from.y) < 6) return;
        dragged.current = true;
        setDrag(at(p));
      },
      (p) => {
        setDrag(null);
        if (!dragged.current) return;
        // Let go anywhere and it settles into the nearest corner.
        const end = at(p);
        change({
          x: end.left + width / 2 < bounds.w / 2 ? "left" : "right",
          y: end.top + height / 2 < bounds.h / 2 ? "top" : "bottom",
        });
      },
    );
  };

  const resize = (e: ReactPointerEvent) => {
    e.stopPropagation();
    dragged.current = true;
    const from = e.clientY;
    const size = height / bounds.h;
    track((p) => {
      const inward = place.y === "bottom" ? from - p.clientY : p.clientY - from;
      change({ size: clamp(size + inward / bounds.h, 0.15, 0.7) });
    });
  };

  const keys = (e: KeyboardEvent) => {
    const patch: Record<string, Partial<Place>> = {
      ArrowLeft: { x: "left" },
      ArrowRight: { x: "right" },
      ArrowUp: { y: "top" },
      ArrowDown: { y: "bottom" },
      "+": { size: clamp(place.size + 0.05, 0.15, 0.7) },
      "-": { size: clamp(place.size - 0.05, 0.15, 0.7) },
    };
    if (patch[e.key]) {
      e.preventDefault();
      change(patch[e.key]);
    } else if (e.key === "Enter" && e.target === e.currentTarget) onTap?.();
  };

  return (
    <div
      ref={ref}
      className={cn(
        "absolute overflow-hidden bg-black",
        floating
          ? cn("pointer-events-auto z-20 touch-none cursor-grab select-none rounded-2xl shadow-2xl ring-1 ring-white/30 active:cursor-grabbing", !drag && "transition-all duration-200")
          : "inset-0 z-0",
        hidden && "hidden",
      )}
      style={floating ? { left, top, width, height } : undefined}
      {...(floating && {
        tabIndex: 0,
        role: "group",
        "aria-label": `${tapLabel ?? "Video window"}. Arrow keys move it, plus and minus resize it.`,
        onPointerDown: down,
        onKeyDown: keys,
        onClickCapture: (e: React.MouseEvent) => dragged.current && e.stopPropagation(),
        onClick: () => !dragged.current && onTap?.(),
      })}
    >
      {children}
      {floating && (
        <span
          aria-hidden="true"
          title="Drag to resize"
          // Sits on the corner that faces the middle of the screen.
          className={cn(
            "absolute z-10 size-7 touch-none p-1.5",
            place.y === "bottom" ? "top-0" : "bottom-0",
            place.x === "right" ? "left-0" : "right-0",
            (place.x === "right") === (place.y === "bottom") ? "cursor-nwse-resize" : "cursor-nesw-resize",
          )}
          onClick={(e) => e.stopPropagation()}
          onPointerDown={resize}
        >
          <span
            className={cn(
              "block size-full border-white drop-shadow",
              place.y === "bottom" ? "border-t-2" : "border-b-2",
              place.x === "right" ? "border-l-2" : "border-r-2",
            )}
          />
        </span>
      )}
    </div>
  );
}
