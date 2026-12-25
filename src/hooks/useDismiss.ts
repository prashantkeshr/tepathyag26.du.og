import { useEffect, useRef } from "react";

/** Closes a menu on an outside press or Escape. Put the ref around the menu and
 * the button that opens it. */
export function useDismiss<T extends HTMLElement>(open: boolean, close: () => void) {
  const ref = useRef<T>(null);
  const latest = useRef(close);
  useEffect(() => {
    latest.current = close;
  });
  useEffect(() => {
    if (!open) return;
    const press = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && latest.current();
    const key = (e: KeyboardEvent) => e.key === "Escape" && latest.current();
    document.addEventListener("pointerdown", press);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", press);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  return ref;
}
