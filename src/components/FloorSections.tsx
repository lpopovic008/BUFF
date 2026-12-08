"use client";

import { useEffect, useRef, useState } from "react";
import { floorDepth, floorScale, floorY } from "@/lib/grid-room";
import { playSound } from "@/lib/sound";
import { useTypewriter } from "@/hooks/useTypewriter";

/** A section on the floor (see FloorSections): what it's for, its name (written out once it's picked), its emoji. */
export interface FloorSection {
  key: string;
  label: string;
  emoji?: string;
  /** Held and dragged, which sections it can go among (it moves only among its own group's) — none, it stays. */
  group?: string;
}

/** Told on the window as a held section comes up to be carried: the finger's gesture is the section's now, not a swipe. */
export const CARRY_EVENT = "commish:floor-carry";

/** How long a section's held before it comes up off the floor to be carried (ms). */
const HOLD_MS = 380;
/** How far a finger goes before it's not a tap (px). */
const TAP_PX = 8;
/** A ring's widest, nearest you (px across, or that share of a deep floor's depth), and how far its emoji floats over it (px). */
const MOST_RING_PX = 22;
const MOST_RING_SHARE = 0.08;
const FLOAT_PX = 3;
/** Closer together than this (px between rings' middles), they stand in two staggered rows, not one. */
const ONE_ROW_PX = 46;
/** How tall the picked one's stem stands over its emoji (px at the front, or that share of a deep floor's depth), and its tag's text (rem). */
const STEM_PX = 30;
const STEM_SHARE = 0.12;
const TAG_REM = 0.6875;
/** The bin a section's carried to, to throw it out: its size, in from the screen's left edge and up from the floor's front (px). */
const BIN_PX = 48;

/** What a name starts with, whole: its first emoji (however many code points it's made of), or its first letter. */
function firstMark(name: string): string {
  const first = new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(name.trim())[Symbol.iterator]().next().value;
  return (first?.segment ?? "").toUpperCase();
}

/** The picked section's name, hung off the top of its stem as the map's games' tags were — typing itself out as it opens. */
function Tag({ label, side, size }: { label: string; side: "left" | "right"; size: number }) {
  const typed = useTypewriter(label.length, 18);
  return (
    <span
      className={`absolute top-0 whitespace-nowrap bg-[var(--map-tag)] px-[0.35em] py-[0.12em] font-bold leading-[1.3] text-[var(--map-tag-ink)] ${
        side === "left" ? "right-0 mr-[0.35em]" : "left-0 ml-[0.35em]"
      }`}
      style={{ fontSize: `${size}rem` }}
    >
      {label.slice(0, typed)}
      {typed < label.length ? <span aria-hidden className="ml-px inline-block w-[0.5em] bg-current">&nbsp;</span> : null}
    </span>
  );
}

/**
 * A write-up's sections out on the room's floor, left to right in its order: each a ring lying on the floor, its emoji
 * floating just over it (too many for one row across, two rows, every other one a step back). The one picked — the
 * section on the back wall — has its ring lit and a stem standing up from its emoji, its name hung off the top of it
 * as the map's games' tags were, typing itself out. A tap picks the one tapped. Held, a section (one with a `group`)
 * comes up off the floor to be carried: along the row, the others making way, to put it there among its group
 * (`onMove`); to the bin that comes up at the floor's bottom left, to throw it out (`onRemove`).
 * `room`: the screen it's on, its horizon `share` of the way down, the floor's front edge at screen y `bottom`; `inset`
 * how far in from the screen's sides they keep (px).
 */
export function FloorSections({
  sections,
  picked,
  onPick,
  room,
  inset = 16,
  label,
  onMove,
  onRemove,
}: {
  sections: FloorSection[];
  picked: number;
  onPick: (i: number) => void;
  room: { width: number; height: number; share: number; bottom: number };
  inset?: number;
  /** What they are, read out. */
  label: string;
  /** A held section put down at another's place along the row (`to`, where it's now to go). */
  onMove?: (from: number, to: number) => void;
  /** A held section thrown in the bin. */
  onRemove?: (i: number) => void;
}) {
  const { width, height, share, bottom } = room;
  const n = Math.max(1, sections.length);
  const horizon = height * share;
  const floor = Math.max(0, bottom - horizon);
  const across = Math.max(0, width - 2 * inset);
  const apart = across / n;
  const staggered = apart < ONE_ROW_PX;
  // The rows' feet (screen y): one, or a back and a front; and how big a ring is drawn at the front.
  const [backY, frontY] = staggered ? [horizon + floor * 0.5, horizon + floor * 0.84] : [horizon + floor * 0.72, horizon + floor * 0.72];
  const nearest = floorScale(floorDepth(frontY, height, share));
  const ringFront = Math.min(Math.max(MOST_RING_PX, floor * MOST_RING_SHARE), (staggered ? apart * 2 : apart) * 0.36);
  const stem = Math.max(STEM_PX, floor * STEM_SHARE);
  // Each place along the row: where its ring lies (its middle), how wide and how flat it's drawn there, and how big.
  const places = sections.map((_, k) => {
    const y = staggered && k % 2 === 0 ? backY : frontY;
    const d = floorDepth(y, height, share);
    const s = floorScale(d) / nearest;
    const rx = ringFront * s;
    // As flat as a circle that size lying on the floor there looks.
    const r = rx / floorScale(d);
    const ry = Math.max(1.5, (floorY(d + r, height, share) - floorY(Math.max(0, d - r), height, share)) / 2);
    return { x: inset + apart * (k + 0.5), y, s, rx, ry };
  });

  // A tap picks the one tapped; held, it's carried (see carry).
  const press = useRef<{ id: number; x0: number; y0: number; moved: boolean; hold: number } | null>(null);
  // A section being carried: which, where the finger is, the place along the row it'd go to now, and whether it's over the bin.
  const [carry, setCarry] = useState<{ i: number; x: number; y: number; to: number; binned: boolean } | null>(null);
  const bin = { x: 16, y: bottom - BIN_PX - 8 };
  const overBin = (x: number, y: number) => x <= bin.x + BIN_PX + 20 && y >= bin.y - 28;
  useEffect(() => () => clearTimeout(press.current?.hold), []);
  // The one nearest a point (its emoji or its ring).
  const nearestTo = (x: number, y: number) => {
    let best = 0;
    let gap = Infinity;
    places.forEach((p, k) => {
      const d = Math.hypot(p.x - x, Math.min(Math.abs(p.y - y), Math.abs(p.y - p.rx * 1.6 - y)));
      if (d < gap) [best, gap] = [k, d];
    });
    return best;
  };
  // The place along the row a section carried to x would go: the nearest of its own group's places.
  const placeAt = (from: number, x: number) => {
    const group = sections[from]?.group;
    let best = from;
    let gap = Infinity;
    places.forEach((p, k) => {
      if (sections[k]?.group !== group) return;
      const d = Math.abs(p.x - x);
      if (d < gap) [best, gap] = [k, d];
    });
    return best;
  };
  // The sections in the places they're drawn at: carried, the one carried at the place it'd go, the others making way.
  const order = sections.map((_, i) => i);
  if (carry && !carry.binned && carry.to !== carry.i) order.splice(carry.to, 0, ...order.splice(carry.i, 1));
  // Drawn back to front, the picked one last (its name over the rest).
  const drawn = order.map((i, k) => ({ i, k })).sort((a, b) => (a.i === picked) !== (b.i === picked) ? (a.i === picked ? 1 : -1) : places[a.k].y - places[b.k].y);
  const mark = (s: FloorSection) => s.emoji || <span className="font-bold text-ink-primary">{firstMark(s.label)}</span>;

  return (
    <div className="pointer-events-none fixed inset-0 z-[6]">
      <div
        role="listbox"
        aria-label={label}
        aria-activedescendant={sections[picked] ? `floor-section-${sections[picked].key}` : undefined}
        tabIndex={0}
        className="pointer-events-auto absolute touch-none select-none outline-none [-webkit-touch-callout:none]"
        style={{ top: horizon, height: floor, left: inset / 2, right: inset / 2 }}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight" || e.key === "ArrowDown") onPick(Math.min(n - 1, picked + 1));
          if (e.key === "ArrowLeft" || e.key === "ArrowUp") onPick(Math.max(0, picked - 1));
        }}
        onPointerDown={(e) => {
          if (e.button > 0) return;
          clearTimeout(press.current?.hold);
          const [x, y] = [e.clientX, e.clientY];
          const held = nearestTo(x, y);
          // Held still on one that can be moved, it comes up to be carried.
          const hold =
            sections[held]?.group && (onMove || onRemove)
              ? window.setTimeout(() => {
                  const p = press.current;
                  if (!p || p.moved) return;
                  p.moved = true;
                  setCarry({ i: held, x, y, to: held, binned: false });
                  window.dispatchEvent(new Event(CARRY_EVENT));
                  playSound("rise");
                  navigator.vibrate?.(10);
                }, HOLD_MS)
              : 0;
          press.current = { id: e.pointerId, x0: x, y0: y, moved: false, hold };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const p = press.current;
          if (!p || p.id !== e.pointerId) return;
          if (carry) {
            const [x, y] = [e.clientX, e.clientY];
            const binned = !!onRemove && overBin(x, y);
            const to = binned ? carry.i : placeAt(carry.i, x);
            if (to !== carry.to || binned !== carry.binned) playSound("tick");
            setCarry({ ...carry, x, y, to, binned });
            return;
          }
          if (!p.moved && Math.hypot(e.clientX - p.x0, e.clientY - p.y0) > TAP_PX) {
            p.moved = true;
            clearTimeout(p.hold);
          }
        }}
        onPointerUp={(e) => {
          const p = press.current;
          press.current = null;
          clearTimeout(p?.hold);
          if (!p || p.id !== e.pointerId) return;
          if (carry) {
            setCarry(null);
            if (carry.binned) {
              playSound("toggleOff");
              onRemove?.(carry.i);
            } else {
              playSound("sink");
              if (carry.to !== carry.i) onMove?.(carry.i, carry.to);
            }
            return;
          }
          if (!p.moved) onPick(nearestTo(e.clientX, e.clientY));
        }}
        onPointerCancel={() => {
          clearTimeout(press.current?.hold);
          press.current = null;
          setCarry(null);
        }}
      >
        {sections.map((s, i) => (
          <span key={s.key} id={`floor-section-${s.key}`} role="option" aria-selected={i === picked} className="sr-only">
            {s.label}
          </span>
        ))}
      </div>

      {drawn.map(({ i, k }) => {
        const s = sections[i];
        const p = places[k];
        const up = i === picked && !carry;
        const carried = carry?.i === i;
        const emoji = Math.max(11, p.rx * 1.15);
        // Its name hung toward the middle of the screen, so it never runs off it.
        const side = p.x > width / 2 ? "left" : "right";
        return (
          <div
            key={s.key}
            aria-hidden
            className={`absolute left-0 top-0 transition-[transform,opacity] duration-200 ease-out motion-reduce:transition-none ${carried ? "opacity-0" : ""}`}
            style={{ transform: `translate(${p.x}px, ${p.y}px)` }}
          >
            {/* The ring, lying on the floor. */}
            <svg className="absolute overflow-visible" style={{ left: 0, top: 0 }} width={1} height={1}>
              <ellipse
                rx={p.rx}
                ry={p.ry}
                fill={up ? "var(--ink-primary)" : "none"}
                fillOpacity={0.12}
                stroke="var(--ink-primary)"
                strokeOpacity={up ? 0.95 : 0.45}
                strokeWidth={up ? 1.5 : 1}
              />
            </svg>
            {/* Its emoji, floating over it; picked, a stem up from it and the section's name off its top. */}
            <div className="absolute left-0 flex -translate-x-1/2 flex-col items-center" style={{ bottom: p.ry + FLOAT_PX * p.s }}>
              {up ? (
                <div className="relative w-px bg-[var(--map-edge)] animate-[fade-in_0.2s_ease-out]" style={{ height: stem * Math.max(0.8, p.s) }}>
                  <Tag key={s.key} label={s.label} side={side} size={TAG_REM} />
                </div>
              ) : null}
              <span className="leading-none drop-shadow-[0_1px_1px_rgba(0,0,0,0.35)]" style={{ fontSize: emoji }}>
                {mark(s)}
              </span>
            </div>
          </div>
        );
      })}

      {carry && onRemove ? (
        // The bin, at the floor's bottom left, opening up as a section's carried over it.
        <div
          aria-hidden
          className={`absolute flex items-center justify-center rounded-full border bg-page/70 backdrop-blur-md transition-transform duration-150 ease-out ${
            carry.binned ? "scale-125 border-status-critical text-status-critical" : "border-border text-ink-secondary"
          }`}
          style={{ left: bin.x, top: bin.y, width: BIN_PX, height: BIN_PX, zIndex: 1 }}
        >
          <svg viewBox="0 0 24 24" width={22} height={22} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
            <path d={carry.binned ? "M3 6.5 20 3M9 4.6 9.4 3.3a1 1 0 0 1 1.2-.7l2.5.5a1 1 0 0 1 .8 1" : "M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"} />
            <path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M10 11v6M14 11v6" />
          </svg>
        </div>
      ) : null}
      {carry && sections[carry.i] ? (
        // The section carried, up off the floor over the finger: its emoji on its stem, its name off the top.
        <div
          aria-hidden
          className={`absolute left-0 top-0 transition-opacity duration-100 ${carry.binned ? "opacity-50" : ""}`}
          style={{ transform: `translate(${carry.x}px, ${carry.y - 28}px)`, zIndex: 2 }}
        >
          <div className="absolute bottom-0 left-0 flex -translate-x-1/2 flex-col items-center">
            <div className="relative w-px bg-[var(--map-edge)]" style={{ height: STEM_PX }}>
              <span
                className={`absolute top-0 whitespace-nowrap bg-[var(--map-tag)] px-[0.35em] py-[0.12em] font-bold leading-[1.3] text-[var(--map-tag-ink)] ${
                  carry.x > width / 2 ? "right-0 mr-[0.35em]" : "left-0 ml-[0.35em]"
                }`}
                style={{ fontSize: `${TAG_REM}rem` }}
              >
                {sections[carry.i].label}
              </span>
            </div>
            <span className="text-[1.75rem] leading-none drop-shadow-[0_2px_3px_rgba(0,0,0,0.4)]">{mark(sections[carry.i])}</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
