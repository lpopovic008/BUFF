"use client";

import { NEON_GRADIENT } from "@/lib/neon";

/** The neon's glow, out from the button's line and in from it. */
const GLOW = "0 0 10px color-mix(in srgb, var(--pro-cyan) 50%, transparent), inset 0 0 10px color-mix(in srgb, var(--pro-cyan) 30%, transparent)";
/** The neon dimmed, for the line once there's nothing to submit. */
const NEON_DIM =
  "linear-gradient(90deg, color-mix(in srgb, var(--pro-pink) 45%, var(--page)), color-mix(in srgb, var(--pro-cyan) 45%, var(--page)), color-mix(in srgb, var(--pro-green) 45%, var(--page)))";
const GLOW_HOT = "0 0 16px color-mix(in srgb, var(--pro-pink) 55%, transparent), inset 0 0 12px color-mix(in srgb, var(--pro-cyan) 45%, transparent)";

/**
 * Submitting your bracket: a button lined in Commish Pro's neon, glowing, its word in the neon too — lit while you've
 * picks not yet submitted ("Submit bracket", or "Submit changes" once you have before), dimmed once they all are (or
 * with none picked yet). What the leagues score is what you submit (see entryToSubmit); `left`, the games still open
 * with no pick, is said over it. Fixed in the screen's bottom-right corner (on a phone, over the tab bar), on the floor:
 * never over the bracket.
 */
export function BracketSubmit({ submitted, unsubmitted, left, onSubmit }: { submitted: boolean; unsubmitted: boolean; left: number; onSubmit: () => void }) {
  const lit = unsubmitted;
  return (
    <div className="pointer-events-none fixed bottom-[calc(var(--tabbar-h,0px)+0.75rem)] right-3 z-20 flex flex-col items-end gap-1 md:right-4 md:bottom-4">
      {lit && left > 0 ? (
        <span className="bg-page/75 px-1 text-[0.625rem] tabular-nums text-ink-secondary">
          {left} {left === 1 ? "game" : "games"} still to pick
        </span>
      ) : null}
      <button
        type="button"
        disabled={!lit}
        onClick={onSubmit}
        aria-label={lit ? (submitted ? "Submit your changes to your bracket" : "Submit your bracket") : submitted ? "Your bracket's submitted" : "Pick a game to submit your bracket"}
        className={`group pointer-events-auto border-[1.5px] border-transparent px-3 py-1.5 text-[0.6875rem] font-extrabold uppercase tracking-[0.14em] transition-shadow ${lit ? "[box-shadow:var(--glow)] hover:[box-shadow:var(--glow-hot)]" : ""}`}
        style={{
          background: `linear-gradient(180deg, color-mix(in srgb, var(--pro-cyan) ${lit ? 16 : 6}%, var(--page)), var(--page)) padding-box, ${lit ? NEON_GRADIENT : NEON_DIM} border-box`,
          ["--glow" as string]: GLOW,
          ["--glow-hot" as string]: GLOW_HOT,
        }}
      >
        {lit ? (
          <span className="pro-ink">{submitted ? "Submit changes" : "Submit bracket"}</span>
        ) : (
          // (Nothing picked yet, nothing to submit.)
          <span className="text-ink-muted">{submitted ? "Submitted ✓" : "Submit bracket"}</span>
        )}
      </button>
    </div>
  );
}
