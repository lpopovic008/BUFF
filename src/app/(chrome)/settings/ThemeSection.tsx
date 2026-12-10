"use client";

import { useSyncExternalStore } from "react";
import { RECAP_THEMES, RecapTheme } from "@/lib/recap-graphic";
import { DEFAULT_PALETTE, getShownPalette, setPalette, subscribeThemePreference } from "@/lib/theme";
import { useProAccess } from "@/lib/billing";

/** A theme's look in small: its background, its three accents, and its lit color. */
function Swatch({ theme }: { theme: RecapTheme }) {
  const { color, neon } = theme;
  return (
    <span
      aria-hidden
      className="flex h-10 w-full flex-col justify-between p-1.5"
      style={{ background: `linear-gradient(${color.bgTop}, ${color.bgBottom})` }}
    >
      <span className="h-1.5 w-full rounded-full" style={{ background: `linear-gradient(90deg, ${neon.pink}, ${neon.blue}, ${neon.green})` }} />
      <span className="flex items-center gap-1">
        <span className="h-2 flex-1" style={{ background: color.card }} />
        <span className="h-2 w-2 rounded-full" style={{ background: color.primary }} />
      </span>
    </span>
  );
}

/**
 * The app's look, and its exported graphics' (see RECAP_THEMES and theme.ts's PALETTES): its own (the default), the
 * original neon, and more — those past the default Commish Pro's (see pro.ts), marked so and taking you to subscribe
 * without it. Applies at once, remembered on this device and with the account.
 */
export function ThemeSection() {
  const shown = useSyncExternalStore(subscribeThemePreference, getShownPalette, () => null);
  const { pro } = useProAccess();
  const pick = (id: string) => {
    if (!pro && id !== DEFAULT_PALETTE) {
      document.getElementById("pro")?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    setPalette(id);
  };
  return (
    <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-2">
      {RECAP_THEMES.map((theme) => {
        const on = shown === theme.id;
        const locked = !pro && theme.id !== DEFAULT_PALETTE;
        return (
          <button
            key={theme.id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => pick(theme.id)}
            className="flex min-w-0 flex-col gap-1 text-left transition-transform active:scale-95"
          >
            <Swatch theme={theme} />
            <span
              className={`flex w-full items-center justify-between gap-1 px-1 py-0.5 text-xs font-semibold ${
                on ? "bg-[var(--map-tag)] text-[var(--map-tag-ink)]" : "text-ink-secondary"
              }`}
            >
              <span className="truncate">{theme.name}</span>
              {locked ? <span className="text-[0.5625rem] font-extrabold uppercase tracking-wide text-accent">Pro</span> : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}
