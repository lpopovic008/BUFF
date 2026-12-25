"use client";

import Link from "next/link";
import { useId } from "react";
import { BRACKET_ICON_PATHS } from "@/components/ui/Icon";
import { NEON_STOPS } from "@/lib/neon";

/**
 * The Bracket Challenge, called out on the home page: its name big, and under it the way in to its leagues — the
 * whole of it a link to them. On its left the bracket icon in Commish Pro's neon, whoever's looking, member or not; round
 * it a line lit in the ink, glowing out from it and in, and it lit inside in the ink too. As wide as what it's put in (the back wall).
 *
 * Off the home page since the 2026–27 playoff got under way; kept, as it was, to call out the next one (or something
 * else) the same way. It went under the ticker: on a phone, `mx-1 mt-2` (`mx-1 mb-3 mt-1 shrink-0` over the graphs);
 * from tablet width up, over the back wall's map, `mb-3 mr-4 shrink-0`.
 */
export function BracketBanner({ className = "" }: { className?: string }) {
  const id = `bracket-neon-${useId().replace(/:/g, "")}`;
  return (
    <Link
      href="/bracket?view=leagues"
      className={`group flex items-center gap-3 border-2 border-ink-primary bg-[linear-gradient(180deg,color-mix(in_srgb,var(--ink-primary)_26%,var(--page)),color-mix(in_srgb,var(--ink-primary)_14%,var(--page)))] px-3 py-2.5 shadow-[0_0_14px_color-mix(in_srgb,var(--ink-primary)_55%,transparent),inset_0_0_18px_color-mix(in_srgb,var(--ink-primary)_40%,transparent)] transition-shadow hover:shadow-[0_0_22px_color-mix(in_srgb,var(--ink-primary)_75%,transparent),inset_0_0_24px_color-mix(in_srgb,var(--ink-primary)_50%,transparent)] ${className}`}
    >
      <svg viewBox="0 0 20 20" aria-hidden className="h-10 w-10 shrink-0" fill="none" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
        <defs>
          {/* In the box's own units: a line straight across or down has flat bounds, and a gradient sized to them
              wouldn't paint it. */}
          <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="3" y1="4" x2="17" y2="16">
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
        <span className="text-xs text-ink-secondary group-hover:text-ink-primary">Click here to create or join a group</span>
      </span>
    </Link>
  );
}
