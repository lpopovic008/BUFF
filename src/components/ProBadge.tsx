"use client";

import Link from "next/link";

/**
 * A small "Pro" tag beside something only Commish Pro unlocks (see pro.ts), taking you to where to subscribe — shown
 * only to those without it, and only once there's a way to pay (see useProAccess).
 */
export function ProBadge({ className = "" }: { className?: string }) {
  return (
    <Link
      href="/settings#pro"
      title="Commish Pro — $5 a month"
      className={`inline-flex shrink-0 items-center border border-current px-1 text-[0.5625rem] font-extrabold uppercase leading-[1.4] tracking-wide text-accent hover:bg-[var(--map-tag)] hover:text-[var(--map-tag-ink)] ${className}`}
    >
      Pro
    </Link>
  );
}
