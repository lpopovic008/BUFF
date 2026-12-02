"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckIcon, ImageIcon } from "@/components/ui/Icon";
import { useProAccess } from "@/lib/billing";
import { ProBadge } from "@/components/ProBadge";

type GraphicStatus = "idle" | "copying" | "copied" | "error";
type SplitStatus = "idle" | "generating" | "copied" | "needs-parts" | "error";

interface GraphicCopyMenuProps {
  graphicStatus: GraphicStatus;
  graphicError: string | null;
  splitStatus: SplitStatus;
  splitError: string | null;
  /** How many images the last split render produced — as many as the write-up's height needs. */
  splitPartCount: number;
  /** Which of those parts the commish has already clicked "Copy" on, in the needs-parts fallback (see useRecapActions). */
  partCopied: boolean[];
  onCopyFull: () => void;
  onCopySplit: () => void;
  onCopySplitPart: (index: number) => void;
  /** Its button small, for a slim header (the League page's write-ups panel). */
  small?: boolean;
}

/**
 * "Copy graphic" now opens a small menu instead of copying straight away —
 * a single tall PNG is exactly what makes iMessage (and most chat apps)
 * collapse it behind a "tap to view" instead of showing it inline, so
 * there's a second option here that cuts the same picture into as many
 * shorter images as it needs (see recap-graphic.ts's drawRecapGraphicParts).
 * That split tries to copy every image to the clipboard in one shot first; browsers
 * that don't support a multi-item clipboard write fall back into
 * "needs-parts" here, which swaps the two top-level choices for one "Copy"
 * button per image so the commish can paste them into the chat one at a
 * time instead of the split failing outright.
 */
export function GraphicCopyMenu({
  graphicStatus,
  graphicError,
  splitStatus,
  splitError,
  splitPartCount,
  partCopied,
  onCopyFull,
  onCopySplit,
  onCopySplitPart,
  small = false,
}: GraphicCopyMenuProps) {
  const { pro } = useProAccess();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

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

  // A one-shot copy (the whole graphic, or every split image at once)
  // closes the menu right away — there's nothing left to do here. The
  // needs-parts fallback keeps it open, since walking through separate
  // copy-and-paste steps is the whole point of that state. Done during
  // render (comparing against the previous statuses, tracked in state —
  // never a ref, which isn't safe to read/write during render), not an
  // effect — React's own "adjust state when a prop changes" pattern, so it
  // can't cause the extra cascading render an effect would.
  const [prevGraphicStatus, setPrevGraphicStatus] = useState(graphicStatus);
  const [prevSplitStatus, setPrevSplitStatus] = useState(splitStatus);
  if (graphicStatus !== prevGraphicStatus) {
    setPrevGraphicStatus(graphicStatus);
    if (graphicStatus === "copied" && open) setOpen(false);
  }
  if (splitStatus !== prevSplitStatus) {
    setPrevSplitStatus(splitStatus);
    if (splitStatus === "copied" && open) setOpen(false);
  }

  const busy = graphicStatus === "copying" || splitStatus === "generating";
  const triggerCopied = graphicStatus === "copied" || splitStatus === "copied";
  const triggerLabel =
    graphicStatus === "copying"
      ? "Rendering graphic…"
      : splitStatus === "generating"
        ? "Rendering split graphic…"
        : triggerCopied
          ? "Copied graphic"
          : "Copy graphic";

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        aria-label={triggerLabel}
        title={triggerLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={busy}
        onClick={() => setOpen((v) => !v)}
        className={`flex shrink-0 items-center justify-center gap-1 border border-border text-ink-secondary transition-all duration-150 hover:bg-page hover:text-ink-primary disabled:opacity-30 disabled:hover:bg-transparent active:scale-90 ${
          small ? "h-6 w-7" : "h-9 px-2"
        }`}
      >
        {triggerCopied ? <CheckIcon className={small ? "h-3.5 w-3.5" : "h-4 w-4"} /> : <ImageIcon className={small ? "h-3.5 w-3.5" : "h-4 w-4"} />}
      </button>

      {open ? (
        <div role="menu" className="absolute right-0 top-full z-20 mt-2 w-64 border border-border bg-surface-raised shadow-lg">
          {splitStatus !== "needs-parts" ? (
            <div className="flex flex-col p-1">
              <button
                type="button"
                role="menuitem"
                disabled={busy}
                onClick={onCopyFull}
                className="flex items-center justify-between px-3 py-2 text-left text-sm text-ink-primary transition-colors hover:bg-page disabled:opacity-30"
              >
                <span>Full graphic</span>
                {graphicStatus === "copying" ? <span className="text-xs text-ink-muted">Rendering…</span> : null}
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={busy}
                // Commish Pro's (see pro.ts): without it, to where to subscribe.
                onClick={pro ? onCopySplit : () => router.push("/settings#pro")}
                className="flex items-center justify-between px-3 py-2 text-left text-sm text-ink-primary transition-colors hover:bg-page disabled:opacity-30"
              >
                <span className="flex items-center gap-1.5">
                  Split for group chats
                  {pro ? null : <ProBadge />}
                </span>
                {splitStatus === "generating" ? <span className="text-xs text-ink-muted">Rendering…</span> : null}
              </button>
            </div>
          ) : (
            <div className="flex flex-col p-1">
              <p className="px-3 pb-1 pt-2 text-xs text-ink-muted">Copy and paste one at a time.</p>
              {Array.from({ length: splitPartCount }).map((_, i) => (
                <button
                  key={i}
                  type="button"
                  role="menuitem"
                  onClick={() => onCopySplitPart(i)}
                  className="flex items-center justify-between px-3 py-2 text-left text-sm text-ink-primary transition-colors hover:bg-page"
                >
                  <span>
                    Image {i + 1} of {splitPartCount}
                  </span>
                  {partCopied[i] ? <CheckIcon className="h-4 w-4 text-status-good" /> : null}
                </button>
              ))}
            </div>
          )}
          {graphicStatus === "error" && graphicError ? (
            <p className="border-t border-border px-3 py-2 text-xs text-status-critical">{graphicError}</p>
          ) : null}
          {splitStatus === "error" && splitError ? (
            <p className="border-t border-border px-3 py-2 text-xs text-status-critical">{splitError}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
