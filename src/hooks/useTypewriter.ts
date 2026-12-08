"use client";

import { useEffect, useState } from "react";

/** How fast a tag's text types itself out (ms a character). */
const TYPE_MS_PER_CHAR = 6;

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** How many of `total` characters have been "typed" so far — one more every TYPE_MS_PER_CHAR (`msPerChar`), from mount. */
export function useTypewriter(total: number, msPerChar = TYPE_MS_PER_CHAR): number {
  const [count, setCount] = useState(() => (prefersReducedMotion() ? total : 0));
  useEffect(() => {
    if (prefersReducedMotion()) return;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const n = Math.min(total, Math.floor((now - start) / msPerChar));
      setCount(n);
      if (n < total) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [total, msPerChar]);
  return count;
}
