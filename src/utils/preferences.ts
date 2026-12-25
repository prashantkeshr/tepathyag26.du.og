/** Small on/off and choice settings, kept in this browser. */
export const getPref = (key: string, fallback: string) => localStorage.getItem(`telepathy:${key}`) ?? fallback;
export const setPref = (key: string, value: string) => localStorage.setItem(`telepathy:${key}`, value);

export const ACCENTS = ["indigo", "teal", "green", "rose", "amber"] as const;
export const TEXT_SIZES = ["small", "normal", "large"] as const;
export const WALLPAPERS = ["dots", "plain", "tint", "lines"] as const;

export function applyLook() {
  const root = document.documentElement;
  root.dataset.accent = getPref("accent", "indigo");
  root.dataset.textSize = getPref("text-size", "normal");
  root.dataset.wallpaper = getPref("wallpaper", "dots");
}
