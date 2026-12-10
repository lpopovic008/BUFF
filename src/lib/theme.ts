// Light/dark theme preference. "system" follows the OS; "light"/"dark" pin
// it. It lives in its own localStorage key (read before first paint, see
// THEME_INIT_SCRIPT), and goes with a signed-in account like the rest of
// Settings (see supabase-sync.ts).
//
// The resolved theme is a `data-theme` attribute on <html> that globals.css
// keys its dark palette off. THEME_INIT_SCRIPT runs inline in <head>, before
// first paint, so a pinned theme never flashes the other one; it also keeps
// "system" live as the OS setting changes.

export type ThemePreference = "system" | "light" | "dark";

export const THEME_KEY = "commish:theme";
/** The app's look past light and dark (see PALETTES): one of the export's themes, the whole app in its colors. */
export const PALETTE_KEY = "commish:palette";
/** The app's own look: black and white, light or dark as the preference above has it. */
export const DEFAULT_PALETTE = "app";
// Where the export's theme was kept before it was the whole app's (still read, till one's picked again).
const OLD_PALETTE_KEY = "commish:home-view";

/**
 * The looks the app can take past its own (see recap-graphic.ts's RECAP_THEMES, whose ids these are; their colors are
 * globals.css's, under data-palette): whether each is dark or light, and its page's background, for the status bar.
 */
export const PALETTES: Record<string, { dark: boolean; page: string }> = {
  neon: { dark: true, page: "#0e0c09" },
  gridiron: { dark: true, page: "#0a1d10" },
  midnight: { dark: true, page: "#080d1c" },
  sunset: { dark: true, page: "#150918" },
  paper: { dark: false, page: "#f7f3e8" },
};
const CHANGE_EVENT = "commish:theme-change";

export function getThemePreference(): ThemePreference {
  try {
    const value = window.localStorage.getItem(THEME_KEY);
    return value === "light" || value === "dark" ? value : "system";
  } catch {
    return "system";
  }
}

/** The look picked (see PALETTES): the app's own, unless another is. */
export function getPalette(): string {
  try {
    const value = window.localStorage.getItem(PALETTE_KEY) ?? JSON.parse(window.localStorage.getItem(OLD_PALETTE_KEY) ?? "{}").exportTheme;
    return typeof value === "string" && value in PALETTES ? value : DEFAULT_PALETTE;
  } catch {
    return DEFAULT_PALETTE;
  }
}

// Whether a look past the app's own may be shown (a Commish Pro one: see ThemeGate) — till it's known not to be.
let palettesAllowed = true;

/** Lets the looks past the app's own show, or keeps the app in its own (without forgetting the one picked). */
export function allowPalettes(allowed: boolean): void {
  if (palettesAllowed === allowed) return;
  palettesAllowed = allowed;
  // (Marked on the page too, for the head's script, which applies the theme again as the OS's changes.)
  if (allowed) delete document.documentElement.dataset.paletteOff;
  else document.documentElement.dataset.paletteOff = "";
  applyTheme();
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** The look in use: the one picked, if it may be shown. */
export function getShownPalette(): string {
  return palettesAllowed ? getPalette() : DEFAULT_PALETTE;
}

/** Puts the app in look `id` (see PALETTES), remembered on this device (and with the account). */
export function setPalette(id: string): void {
  try {
    window.localStorage.setItem(PALETTE_KEY, id in PALETTES ? id : DEFAULT_PALETTE);
  } catch {
    // Storage blocked: it still applies for this page view.
  }
  applyTheme();
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

// The page's own background in each theme (--page in globals.css) — what the browser paints its status bar
// with, around a phone's camera, so it runs on seamlessly into the header.
const PAGE_LIGHT = "#ffffff";
const PAGE_DARK = "#0d0d0d";

/** Points the browser's theme color — its status bar, around the camera — at the page's background in `dark` or light. */
function setThemeColor(color: string): void {
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.name = "theme-color";
    document.head.appendChild(meta);
  }
  meta.content = color;
}

/** Puts the theme on the page: the look in use (see getShownPalette), and for the app's own, light or dark. */
export function applyTheme(preference: ThemePreference = getThemePreference()): void {
  const palette = PALETTES[getShownPalette()];
  const dark = palette
    ? palette.dark
    : preference === "dark" || (preference === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  const root = document.documentElement;
  if (palette) root.dataset.palette = getShownPalette();
  else delete root.dataset.palette;
  root.dataset.theme = dark ? "dark" : "light";
  setThemeColor(palette ? palette.page : dark ? PAGE_DARK : PAGE_LIGHT);
}

export function setThemePreference(preference: ThemePreference): void {
  try {
    if (preference === "system") window.localStorage.removeItem(THEME_KEY);
    else window.localStorage.setItem(THEME_KEY, preference);
  } catch {
    // Storage blocked: the choice still applies for this page view.
  }
  applyTheme(preference);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** useSyncExternalStore subscriber: fires on a change from this tab or another one. */
export function subscribeThemePreference(onChange: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === THEME_KEY || e.key === PALETTE_KEY) onChange();
  };
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

/** Inline <head> script — the same logic as applyTheme (look and theme color too), plus listeners for OS changes and
 * other tabs. (A look past the app's own shows from the start; ThemeGate takes it off for one who can't have it.) */
export const THEME_INIT_SCRIPT = `(function(){
var m=window.matchMedia("(prefers-color-scheme: dark)"),P=${JSON.stringify(PALETTES)};
function apply(){var p,k,r=document.documentElement;try{p=localStorage.getItem(${JSON.stringify(THEME_KEY)});k=localStorage.getItem(${JSON.stringify(PALETTE_KEY)});if(k===null)k=JSON.parse(localStorage.getItem(${JSON.stringify(OLD_PALETTE_KEY)})||"{}").exportTheme}catch(e){}
var l=P.hasOwnProperty(k)&&r.dataset.paletteOff===undefined?P[k]:null,d=l?l.dark:p==="dark"||(p!=="light"&&m.matches);
if(l)r.dataset.palette=k;else delete r.dataset.palette;
r.dataset.theme=d?"dark":"light";
var t=document.querySelector('meta[name="theme-color"]');
if(!t){t=document.createElement("meta");t.name="theme-color";document.head.appendChild(t)}
t.content=l?l.page:d?${JSON.stringify(PAGE_DARK)}:${JSON.stringify(PAGE_LIGHT)}}
apply();m.addEventListener("change",apply);
addEventListener("storage",function(e){if(e.key===${JSON.stringify(THEME_KEY)}||e.key===${JSON.stringify(PALETTE_KEY)})apply()});
})();`;
