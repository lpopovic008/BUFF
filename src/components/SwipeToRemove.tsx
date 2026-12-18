"use client";

import { useRef, useState } from "react";

/** How far a row slides over to show the × that takes it out (px); and, let go further than this share of its width,
 * it's taken out there and then. */
const SWIPE_SHOW_PX = 56;
const SWIPE_TAKE_SHARE = 0.5;

/**
 * A row swiped left — by touch or a mouse drag — sliding over to show a red × at its right that takes it out (a team
 * from the trade calculator's trade, a group you're in from the Bracket Challenge's), as a list row does on iOS (and as
 * a game's box does in Starters by Game); swiped all the way (past half its width), it's taken out at once. Swiped back,
 * or tapped anywhere but the ×, it slides home.
 */
export function SwipeToRemove({ children, onRemove, label }: { children: React.ReactNode; onRemove: () => void; label: string }) {
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ x: number; y: number; start: number; sideways: boolean | null; width: number } | null>(null);
  const swallowClick = useRef(false);
  const action = useRef<HTMLButtonElement>(null);
  const letGo = (at: number, width: number) => {
    setDragging(false);
    if (-at > width * SWIPE_TAKE_SHARE) {
      setOffset(0);
      onRemove();
    } else setOffset(at < -SWIPE_SHOW_PX / 2 ? -SWIPE_SHOW_PX : 0);
  };
  return (
    <div
      // (Cut off at its sides only, as it slides — not over its top, where its circle's crown stands.)
      className="relative touch-pan-y overflow-x-clip"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        // A text box keeps its own drags (selecting its text).
        if ((e.target as Element).closest("input")) return;
        swallowClick.current = false;
        drag.current = { x: e.clientX, y: e.clientY, start: offset, sideways: null, width: e.currentTarget.offsetWidth };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const dx = e.clientX - d.x;
        const dy = e.clientY - d.y;
        if (d.sideways === null) {
          if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
          // Sideways, and leftward (or back from open): its own; else the wall's to scroll.
          d.sideways = Math.abs(dx) > Math.abs(dy) * 1.2 && (dx < 0 || d.start < 0);
          if (!d.sideways) {
            drag.current = null;
            return;
          }
          e.currentTarget.setPointerCapture(e.pointerId);
          setDragging(true);
        }
        setOffset(Math.min(0, Math.max(-d.width, d.start + dx)));
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        drag.current = null;
        if (!d?.sideways) return;
        swallowClick.current = true;
        letGo(Math.min(0, d.start + e.clientX - d.x), d.width);
      }}
      onPointerCancel={() => {
        const d = drag.current;
        drag.current = null;
        if (d?.sideways) letGo(d.start, d.width);
      }}
      onClickCapture={(e) => {
        // A swipe's release isn't a tap; nor, while it's open, is a tap anywhere but the ×.
        if (swallowClick.current) {
          swallowClick.current = false;
          e.stopPropagation();
          e.preventDefault();
        } else if (offset !== 0 && !action.current?.contains(e.target as Node)) {
          e.stopPropagation();
          e.preventDefault();
          setOffset(0);
        }
      }}
    >
      {/* The × opens from the right edge as the block slides off it. */}
      <div
        className={`absolute inset-y-0 right-0 flex justify-end overflow-hidden ${dragging ? "" : "transition-[width] duration-200 ease-out"}`}
        style={{ width: Math.max(0, -offset) }}
      >
        <button
          ref={action}
          type="button"
          onClick={onRemove}
          aria-label={label}
          className="flex h-full shrink-0 items-center justify-center bg-status-critical text-page"
          style={{ width: Math.max(SWIPE_SHOW_PX, -offset) }}
        >
          <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden>
            <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <div
        className={`relative ${dragging ? "select-none" : "transition-transform duration-200 ease-out"}`}
        style={{ transform: offset ? `translateX(${offset}px)` : undefined }}
      >
        {children}
      </div>
    </div>
  );
}
