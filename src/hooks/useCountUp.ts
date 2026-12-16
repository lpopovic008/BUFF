"use client";

import { useEffect, useRef, useState } from "react";

/** How long a count takes (ms). */
const COUNT_MS = 900;

/**
 * A number counting to `target`: from `from` when it's first shown, then from wherever it's got to each time `target`
 * changes — quick at first, easing in to it. Held where it is while `hold` (the keyboard's up, say), then carried on
 * once it's not. Straight to it for anyone who's asked for reduced motion.
 */
export function useCountUp(target: number, { from = 0, hold = false }: { from?: number; hold?: boolean } = {}): number {
  const [shown, setShown] = useState(from);
  const at = useRef(from);
  useEffect(() => {
    if (hold || at.current === target) return;
    const start = at.current;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let began = 0;
    let frame = 0;
    const tick = (now: number) => {
      if (!began) began = now;
      const k = still ? 1 : Math.min(1, (now - began) / COUNT_MS);
      const eased = 1 - Math.pow(1 - k, 3);
      at.current = k >= 1 ? target : start + (target - start) * eased;
      setShown(at.current);
      if (k < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, hold]);
  return shown;
}
