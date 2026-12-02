"use client";

import Link from "next/link";
import { PRO_PRICE } from "@/lib/pro";

/**
 * In place of something only Commish Pro unlocks (see pro.ts): what it is, that it's Pro's, and where to subscribe —
 * and, where it was opened from somewhere, a way to put it away.
 */
export function ProLocked({ what, onClose, className = "" }: { what: string; onClose?: () => void; className?: string }) {
  return (
    <div className={`flex flex-col gap-2 border border-ink-primary bg-page p-4 text-sm ${className}`}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-ink-primary">
          <span className="font-bold">{what}</span> {what.endsWith("s") ? "are" : "is"} part of <span className="font-bold">Commish Pro</span> · $
          {PRO_PRICE} a month, cancel any time.
        </p>
        {onClose ? (
          <button type="button" onClick={onClose} aria-label="Close" className="shrink-0 text-base leading-none text-ink-muted hover:text-ink-primary">
            ×
          </button>
        ) : null}
      </div>
      <Link href="/settings#pro" className="self-start border border-ink-primary px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-ink-primary hover:bg-[var(--map-tag)] hover:text-[var(--map-tag-ink)]">
        See Commish Pro
      </Link>
    </div>
  );
}
