"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

/** "Week 4", or "Preseason" for week 0. */
export function weekLabel(week: number): string {
  return week === 0 ? "Preseason" : `Week ${week}`;
}

/**
 * The header's week, underlined, as a button that opens the season's weeks to pick from —
 * the current one marked, playoff weeks labeled. Opens scrolled to put the week
 * shown in its middle, the weeks either side of it in view. Closes on a pick, a
 * click elsewhere, or Escape.
 */
export function WeekPicker({
  label,
  week,
  currentWeek,
  lastWeek,
  regularSeasonWeeks,
  firstWeek = 1,
  onChange,
  neon = false,
  compact = false,
}: {
  /** What the button reads, e.g. "Week 5". */
  label: string;
  week: number;
  currentWeek: number;
  /** The season's final week (the championship). */
  lastWeek: number;
  /** Weeks after this are the playoffs; null when unknown. */
  regularSeasonWeeks: number | null;
  /** The first week offered: 1, or 0 to offer the preseason too. */
  firstWeek?: number;
  onChange: (week: number) => void;
  /** Its label in the neon's pink, cyan and green (a Commish Pro member's header, see useProMember). */
  neon?: boolean;
  /** Set as your record beside it is (the header's right, its middle taken by a page's leagues). */
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  // Opened with the week shown in the list's middle (before it's drawn, so it doesn't jump there).
  useLayoutEffect(() => {
    const list = listRef.current;
    const picked = list?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!open || !list || !picked) return;
    list.scrollTop = picked.offsetTop - (list.clientHeight - picked.offsetHeight) / 2;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const last = Math.max(lastWeek, currentWeek, week);
  const weeks = Array.from({ length: last - firstWeek + 1 }, (_, i) => firstWeek + i);

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        // Underlined, rather than an arrow, to say it opens.
        className={`font-extrabold uppercase tracking-wide underline decoration-2 underline-offset-[0.2em] ${compact ? "text-sm sm:text-lg" : "text-lg sm:text-3xl sm:decoration-[3px]"} ${neon ? "pro-ink" : "text-ink-primary"}`}
      >
        {label}
      </button>
      {open ? (
        <ul
          ref={listRef}
          role="listbox"
          aria-label="Week"
          className="absolute left-1/2 top-full z-20 mt-2 max-h-72 w-40 -translate-x-1/2 animate-[dropdown_0.12s_ease-out] overflow-y-auto border border-border bg-surface-raised py-1 shadow-lg"
        >
          {weeks.map((w) => {
            const selected = w === week;
            const playoffs = regularSeasonWeeks != null && w > regularSeasonWeeks;
            return (
              <li key={w} role="option" aria-selected={selected}>
                <button
                  type="button"
                  onClick={() => {
                    onChange(w);
                    setOpen(false);
                  }}
                  className={`flex w-full items-baseline justify-between gap-2 px-3 py-1.5 text-left text-xs tabular-nums transition-colors ${
                    selected ? "bg-[var(--map-tag)] font-bold text-[var(--map-tag-ink)]" : "text-ink-primary hover:bg-page"
                  }`}
                >
                  <span>{weekLabel(w)}</span>
                  <span className={`text-[0.625rem] uppercase tracking-wide ${selected ? "" : "text-ink-muted"}`}>
                    {w === currentWeek ? "Now" : playoffs ? "Playoffs" : ""}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
