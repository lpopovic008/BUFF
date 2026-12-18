"use client";

import Link from "next/link";
import { useId } from "react";
import { BRACKET_ICON_PATHS } from "@/components/ui/Icon";
import { NEON_STOPS } from "@/lib/neon";

/**
 * The Bracket Challenge, called out on the home page: its name big, and under it the way in to its leagues — the
 * whole of it a link to them. On its left the bracket icon in Commish Pro's neon, whoever's looking, member or not.
 */
export function BracketBanner({ className = "" }: { className?: string }) {
  const id = `bracket-neon-${useId().replace(/:/g, "")}`;
  return (
    <Link
      href="/bracket?view=leagues"
      className={`group flex items-center gap-3 border border-ink-muted/50 bg-[color-mix(in_srgb,var(--page)_70%,transparent)] px-3 py-2.5 transition-colors hover:border-ink-primary ${className}`}
    >
      <svg viewBox="0 0 20 20" aria-hidden className="h-10 w-10 shrink-0" fill="none" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
        <defs>
          {/* In the box's own units: its lines are straight, across or down, and a gradient sized to each line's
              (flat) bounds wouldn't paint them. */}
          <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="2" y1="3" x2="18" y2="17">
            {NEON_STOPS.map((stop) => (
              <stop key={stop.offset} offset={stop.offset} stopColor={stop.color} />
            ))}
          </linearGradient>
        </defs>
        <g stroke={`url(#${id})`}>
          {BRACKET_ICON_PATHS.map((d) => (
            <path key={d} d={d} />
          ))}
        </g>
      </svg>
      <span className="flex min-w-0 flex-col">
        <span className="text-lg font-extrabold uppercase leading-tight tracking-wide text-ink-primary sm:text-xl">CFP Bracket Challenge!</span>
        <span className="text-xs text-ink-secondary group-hover:text-ink-primary">Click here to create or join a league</span>
      </span>
    </Link>
  );
}
