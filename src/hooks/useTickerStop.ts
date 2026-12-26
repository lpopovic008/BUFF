"use client";

import { useEffect } from "react";

/** How long a list has to have been still before a new scroll up may go on past the stop (ms). */
const STILL_MS = 180;

/**
 * A list whose contents open with something kept out of sight above the rest (the phone's league ticker, `top`, on
 * the home page's back wall): opened scrolled just past it. Scrolled back up, the list stops at the rest's top — a
 * glide or a drag that gets there is held there — and only a fresh scroll up, once it's come to rest there, goes on
 * up to show what's above. From there (or anywhere above the stop) it scrolls freely.
 */
export function useTickerStop(list: HTMLElement | null, top: HTMLElement | null) {
  useEffect(() => {
    if (!list || !top) return;
    const stopAt = () => top.offsetHeight;
    // Opened just past it — and kept just past it as it fills in, till it's first scrolled.
    let touched = false;
    list.scrollTo({ top: stopAt() });
    const grown = new ResizeObserver(() => {
      if (!touched) list.scrollTo({ top: stopAt() });
    });
    grown.observe(top);
    // Whether the scroll going on may pass the stop: it started at it (or above it) with the list at rest.
    let free = false;
    let lastMove = 0;
    const atRest = () => performance.now() - lastMove > STILL_MS;
    const start = () => {
      touched = true;
      free = list.scrollTop <= stopAt() + 1 && atRest();
    };
    let wheelBurst = 0;
    const wheel = () => {
      // A wheel or trackpad's scroll starts afresh after a pause.
      if (performance.now() - wheelBurst > STILL_MS) start();
      wheelBurst = performance.now();
    };
    const scrolled = () => {
      lastMove = performance.now();
      const stop = stopAt();
      if (free || list.scrollTop >= stop - 0.5) return;
      // Held at the stop: the glide (or drag) cut off there — its momentum dropped with the list's scrolling switched
      // off for a frame.
      list.style.overflowY = "hidden";
      list.scrollTop = stop;
      requestAnimationFrame(() => list.style.removeProperty("overflow-y"));
    };
    list.addEventListener("touchstart", start, { passive: true });
    list.addEventListener("pointerdown", start, { passive: true });
    list.addEventListener("wheel", wheel, { passive: true });
    list.addEventListener("scroll", scrolled, { passive: true });
    return () => {
      grown.disconnect();
      list.removeEventListener("touchstart", start);
      list.removeEventListener("pointerdown", start);
      list.removeEventListener("wheel", wheel);
      list.removeEventListener("scroll", scrolled);
    };
  }, [list, top]);
}
