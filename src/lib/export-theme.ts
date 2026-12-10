// The look of the exported graphics (the write-up's and a trade's, see recap-graphic.ts's RECAP_THEMES): picked in
// Settings, remembered on this device and with the account (see supabase-sync.ts). Only the exports take it; the app
// itself stays in its own black and white.

/** The app's own look, the default (see DEFAULT_RECAP_THEME). */
export const DEFAULT_EXPORT_THEME = "app";

const KEY = "commish:export-theme";
const CHANGE_EVENT = "commish:export-theme-change";
// Where it was kept before: briefly as the whole app's look, and before that with the home page's view.
const OLD_KEYS = ["commish:palette", "commish:home-view"];

/** The export theme picked: the app's own, unless another is. */
export function getExportTheme(): string {
  try {
    const kept = window.localStorage.getItem(KEY);
    if (kept) return kept;
    const before = window.localStorage.getItem(OLD_KEYS[0]) ?? JSON.parse(window.localStorage.getItem(OLD_KEYS[1]) ?? "{}").exportTheme;
    return typeof before === "string" && before ? before : DEFAULT_EXPORT_THEME;
  } catch {
    return DEFAULT_EXPORT_THEME;
  }
}

/** Picks export theme `id`, for the next graphic made. */
export function setExportTheme(id: string): void {
  try {
    window.localStorage.setItem(KEY, id);
  } catch {
    // Storage blocked: nothing to remember it in.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** useSyncExternalStore subscriber: fires on a pick in this tab or another one. */
export function subscribeExportTheme(onChange: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) onChange();
  };
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}
