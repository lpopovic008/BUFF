"use client";

import { useState } from "react";
import { FloatingList, FloatingOption } from "@/components/ui/Dropdown";

/** "Week 4", or "Preseason" for week 0. */
export function weekLabel(week: number): string {
  return week === 0 ? "Preseason" : `Week ${week}`;
}

/**
 * The header's week, underlined, as a button that drops the season's weeks down to pick from (see FloatingList) —
 * the current one marked, playoff weeks labeled. Opens scrolled to put the week shown in its middle, the weeks
 * either side of it in view. Closes on a pick, a click elsewhere, or Escape.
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
  const [root, setRoot] = useState<HTMLDivElement | null>(null);

  const last = Math.max(lastWeek, currentWeek, week);
  const weeks = Array.from({ length: last - firstWeek + 1 }, (_, i) => firstWeek + i);

  return (
    <div className="relative" ref={setRoot}>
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
      <FloatingList anchor={root} open={open} onClose={() => setOpen(false)} align="center" label="Week" maxHeight={288}>
        {weeks.map((w) => {
          const selected = w === week;
          const playoffs = regularSeasonWeeks != null && w > regularSeasonWeeks;
          return (
            <FloatingOption
              key={w}
              selected={selected}
              onSelect={() => {
                onChange(w);
                setOpen(false);
              }}
              note={
                w === currentWeek || playoffs ? (
                  <span className={`text-[0.625rem] uppercase tracking-wide ${selected ? "" : "text-ink-muted"}`}>{w === currentWeek ? "Now" : "Playoffs"}</span>
                ) : null
              }
              className="min-w-40 tabular-nums"
            >
              {weekLabel(w)}
            </FloatingOption>
          );
        })}
      </FloatingList>
    </div>
  );
}
