"use client";

import { useSyncExternalStore } from "react";
import { DEFAULT_RECAP_THEME, RECAP_THEMES, RecapTheme } from "@/lib/recap-graphic";
import { getExportTheme, setExportTheme, subscribeExportTheme } from "@/lib/export-theme";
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
 * How the exported graphics look (see RECAP_THEMES) — only they: the app's own (the default), the original neon, and
 * more — those past the default Commish Pro's (see pro.ts), marked so and taking you to subscribe without it. Applies
 * to the next graphic made, and is remembered on this device and with the account.
 */
export function ThemeSection() {
  const picked = useSyncExternalStore(subscribeExportTheme, getExportTheme, () => null);
  const { pro } = useProAccess();
  // Without Pro, the default's the one in use, whatever was picked before.
  const shown = pro ? picked : DEFAULT_RECAP_THEME;
  const pick = (id: string) => {
    if (!pro && id !== DEFAULT_RECAP_THEME) {
      document.getElementById("pro")?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    setExportTheme(id);
  };
  return (
    <div role="radiogroup" aria-label="Export theme" className="grid grid-cols-3 gap-2">
      {RECAP_THEMES.map((theme) => {
        const on = shown === theme.id;
        const locked = !pro && theme.id !== DEFAULT_RECAP_THEME;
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
