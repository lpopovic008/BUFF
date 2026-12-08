"use client";

import { useEffect, useRef, useState } from "react";
import { floorDepth, floorScale } from "@/lib/grid-room";
import { playSound } from "@/lib/sound";

/** A tab on the floor (see FloorFolders): what it's for, and its name, written on it while it's picked. */
export interface FloorFolder {
  key: string;
  label: string;
  emoji?: string;
  /** Held and dragged, which tabs it can go among (it moves only among the tabs of its own group) — none, it stays. */
  group?: string;
}

/** How far a finger goes before it's a drag, not a tap (px); and how far it goes for each next file. */
const DRAG_PX = 6;
const STEP_PX = 22;
/** How much of the floor is left clear behind the files and in front of them (shares of its height). */
const BACK_SHARE = 0.22;
const FRONT_SHARE = 0.1;
/** The nearest file's width in from the screen's edges (px); its tab's height and widest; its title's line (px). */
const EDGE_PX = 16;
const TAB_PX = 22;
const TAB_W_PX = 40;
const LINE_PX = 20;
/** The least gap between one tab and the next along the row (px, at the front). */
const TAB_GAP_PX = 3;
/** How long a tab's held before it comes up out of the floor to be carried (ms). */
const HOLD_MS = 380;
/** The bin a tab's carried to, to throw it out: its size, in from the screen's left edge and up from the floor's front (px). */
const BIN_PX = 48;
/** A carried tab's drawn width and how far over the finger it's carried, so it shows (px). */
const CARRY_W_PX = 150;
const CARRY_LIFT_PX = 64;

/** Told on the window as a held tab comes up to be carried: the finger's gesture is the tab's now, not a swipe. */
export const CARRY_EVENT = "commish:floor-carry";

/** What a name starts with, whole: its first emoji (however many code points it's made of), or its first letter. */
function firstMark(name: string): string {
  const first = new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(name.trim())[Symbol.iterator]().next().value;
  return (first?.segment ?? "").toUpperCase();
}

/**
 * Files sunk into the room's floor, facing you, one just behind the other like the files in a drawer — the first at
 * the back, each next a little nearer — only each one's tab poking up out of the floor, its emoji on it, the tabs in one
 * row along the files' top edge, left to right, so each shows. The one picked rises out of the floor, just far enough to show the
 * line under its tab, its name written there, behind the tabs in front of it. A finger dragged down the floor brings each
 * next file up in turn (and up, each last one), the one before it sinking back; a tap brings up the one tapped.
 * Held, a tab (one with a `group`) comes up out of the floor to be carried: along the row, the others making way, to
 * put it there among its group (`onMove`); to the bin that comes up at the floor's bottom left, to throw it out
 * (`onRemove`).
 * `room`: the screen it's on, its horizon `share` of the way down, the floor's front edge at screen y `bottom`.
 */
export function FloorFolders({
  folders,
  picked,
  onPick,
  room,
  label,
  onMove,
  onRemove,
}: {
  folders: FloorFolder[];
  picked: number;
  onPick: (i: number) => void;
  /** A held tab put down at another's place in the row (`to`, where it's now to go). */
  onMove?: (from: number, to: number) => void;
  /** A held tab thrown in the bin. */
  onRemove?: (i: number) => void;
  room: { width: number; height: number; share: number; bottom: number };
  /** What the tabs are, read out. */
  label: string;
}) {
  const { width, height, share, bottom } = room;
  const n = Math.max(1, folders.length);
  const horizon = height * share;
  const floor = Math.max(0, bottom - horizon);
  // Where each tab stands (its foot, down the screen), the first at the back; and how big it's drawn there.
  const backY = horizon + floor * BACK_SHARE;
  const frontY = bottom - floor * FRONT_SHARE;
  const nearest = floorScale(floorDepth(frontY, height, share));
  const tabs = folders.map((_, i) => {
    // Where its file goes into the floor (screen y), and how big it's drawn there.
    const y = n === 1 ? frontY : backY + ((frontY - backY) * i) / (n - 1);
    const s = floorScale(floorDepth(y, height, share)) / nearest;
    const w = (width - 2 * EDGE_PX) * s;
    const x = (width - w) / 2;
    const h = TAB_PX * s;
    // Its tab: as narrow as lets every one of them fit along the top edge side by side, at its own place there, the
    // first at the left and the last at the right.
    const tw = Math.min(TAB_W_PX * s, w / n - TAB_GAP_PX * s);
    const tx = n === 1 ? (w - tw) / 2 : (i * (w - tw)) / (n - 1);
    return { y, s, w, x, h, tw, tx, line: LINE_PX * s };
  });
  // How far the picked file rises: its title's line out of the floor, under its tab.
  const rise = (i: number) => tabs[i].line;

  // Dragged down the floor, the next tabs come up one by one as the finger goes; tapped, the one under it; held, the
  // one under it carried (see carry).
  const drag = useRef<{ id: number; y0: number; from: number; moved: boolean; hold: number } | null>(null);
  // A tab being carried: which, where the finger is, the place in the row it'd go to now, and whether it's over the bin.
  const [carry, setCarry] = useState<{ i: number; x: number; y: number; to: number; binned: boolean } | null>(null);
  const bin = { x: EDGE_PX, y: bottom - BIN_PX - 8 };
  const overBin = (x: number, y: number) => x <= bin.x + BIN_PX + 20 && y >= bin.y - 28;
  // The place along the row a tab carried to x would go: the nearest of its own group's tabs' places.
  const placeAt = (from: number, x: number) => {
    const group = folders[from]?.group;
    let best = from;
    let gap = Infinity;
    tabs.forEach((t, k) => {
      if (folders[k]?.group !== group) return;
      const d = Math.abs(t.x + t.tx + t.tw / 2 - x);
      if (d < gap) [best, gap] = [k, d];
    });
    return best;
  };
  useEffect(() => () => clearTimeout(drag.current?.hold), []);
  // The files in the order they're drawn: carried, the one carried at the place it'd go, the others making way.
  const order = folders.map((_, i) => i);
  if (carry && !carry.binned && carry.to !== carry.i) order.splice(carry.to, 0, ...order.splice(carry.i, 1));
  const tappedAt = (x: number, y: number) => {
    // The nearest tab the tap's on (the picked one's where it's risen to), then the picked file's title line (behind
    // the tabs in front of it) — else the nearest whose row it's in.
    for (let i = n - 1; i >= 0; i--) {
      const t = tabs[i];
      const foot = t.y - (i === picked ? rise(i) : 0);
      if (y >= foot - t.h && y <= foot && x >= t.x + t.tx && x <= t.x + t.tx + t.tw) return i;
    }
    const p = tabs[picked];
    if (p && y >= p.y - p.line && y <= p.y && x >= p.x && x <= p.x + p.w) return picked;
    for (let i = n - 1; i >= 0; i--) if (y >= tabs[i].y - tabs[i].h && y <= tabs[i].y) return i;
    return y < tabs[0].y ? 0 : n - 1;
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-[6]">
      <div
        role="listbox"
        aria-label={label}
        aria-activedescendant={folders[picked] ? `folder-${folders[picked].key}` : undefined}
        tabIndex={0}
        className="pointer-events-auto absolute inset-x-0 touch-none select-none outline-none [-webkit-touch-callout:none]"
        style={{ top: horizon, height: floor }}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowRight") onPick(Math.min(n - 1, picked + 1));
          if (e.key === "ArrowUp" || e.key === "ArrowLeft") onPick(Math.max(0, picked - 1));
        }}
        onPointerDown={(e) => {
          clearTimeout(drag.current?.hold);
          const [x, y] = [e.clientX, e.clientY];
          const held = tappedAt(x, y);
          // Held still on a tab that can be moved, it comes up to be carried.
          const hold =
            folders[held]?.group && (onMove || onRemove)
              ? window.setTimeout(() => {
                  const d = drag.current;
                  if (!d || d.moved) return;
                  d.moved = true;
                  setCarry({ i: held, x, y, to: held, binned: false });
                  window.dispatchEvent(new Event(CARRY_EVENT));
                  playSound("rise");
                  navigator.vibrate?.(10);
                }, HOLD_MS)
              : 0;
          drag.current = { id: e.pointerId, y0: y, from: picked, moved: false, hold };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          if (carry) {
            const [x, y] = [e.clientX, e.clientY];
            const binned = !!onRemove && overBin(x, y);
            const to = binned ? carry.i : placeAt(carry.i, x);
            if (to !== carry.to || binned !== carry.binned) playSound("tick");
            setCarry({ ...carry, x, y, to, binned });
            return;
          }
          const dy = e.clientY - d.y0;
          if (!d.moved && Math.abs(dy) < DRAG_PX) return;
          d.moved = true;
          clearTimeout(d.hold);
          const next = Math.max(0, Math.min(n - 1, d.from + Math.round(dy / STEP_PX)));
          if (next !== picked) onPick(next);
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          clearTimeout(d?.hold);
          if (!d || d.id !== e.pointerId) return;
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
          if (!d.moved) onPick(tappedAt(e.clientX, e.clientY));
        }}
        onPointerCancel={() => {
          clearTimeout(drag.current?.hold);
          drag.current = null;
          setCarry(null);
        }}
      >
        {folders.map((f, i) => (
          <span key={f.key} id={`folder-${f.key}`} role="option" aria-selected={i === picked} className="sr-only">
            {f.label}
          </span>
        ))}
      </div>
      {order.map((i, k) => {
        const f = folders[i];
        // Drawn at its place in the row (carried, the one it'd go to), and behind the files in front of it, risen or not.
        const t = tabs[k];
        const up = i === picked && !carry;
        const carried = carry?.i === i;
        const edge = up ? "border-ink-primary" : "border-border";
        // Its file, cut off where it goes into the floor: above it, room for its tab and, risen, its title's line.
        const room = t.h + t.line;
        return (
          <div
            key={f.key}
            aria-hidden
            className={`absolute overflow-hidden transition-[left,top,width,height,opacity] duration-150 ease-out motion-reduce:transition-none ${carried ? "opacity-0" : ""}`}
            style={{ left: t.x, top: t.y - room, width: t.w, height: room, zIndex: k }}
          >
            <div
              className="absolute inset-x-0 transition-transform duration-200 ease-out motion-reduce:transition-none"
              style={{ top: room - t.h, transform: `translateY(${up ? -rise(i) : 0}px)` }}
            >
              {/* The tab: its section's emoji (or what its name starts with: its own emoji, or its first letter). */}
              <div
                // (A pixel taller, over the file's top edge under it: risen, the tab and the file one piece.)
                className={`absolute top-0 z-[1] flex items-center justify-center rounded-t-[0.3rem] border border-b-0 bg-page leading-none transition-[left,width] duration-150 ease-out motion-reduce:transition-none ${edge}`}
                style={{ left: t.tx, width: t.tw, height: t.h + 1, fontSize: Math.max(8, Math.min(t.h * 0.62, t.tw * 0.62)) }}
              >
                {f.emoji || <span className="font-bold text-ink-primary">{firstMark(f.label)}</span>}
              </div>
              {/* The file under it, all of it out of sight in the floor — risen, its first line its section's name. */}
              <div className={`absolute inset-x-0 flex items-center justify-center border bg-page px-2 ${edge}`} style={{ top: t.h, height: t.line + 4 }}>
                <span
                  className="truncate whitespace-nowrap font-extrabold uppercase tracking-wide text-ink-primary"
                  style={{ fontSize: Math.max(9, Math.min(12, 12 * t.s)) }}
                >
                  {f.label}
                </span>
              </div>
            </div>
          </div>
        );
      })}
      {carry && onRemove ? (
        // The bin, at the floor's bottom left, opening up as the tab's carried over it.
        <div
          aria-hidden
          className={`absolute flex items-center justify-center rounded-full border bg-page/70 backdrop-blur-md transition-transform duration-150 ease-out ${
            carry.binned ? "scale-125 border-status-critical text-status-critical" : "border-border text-ink-secondary"
          }`}
          style={{ left: bin.x, top: bin.y, width: BIN_PX, height: BIN_PX, zIndex: n + 1 }}
        >
          <svg viewBox="0 0 24 24" width={22} height={22} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
            <path d={carry.binned ? "M3 6.5 20 3M9 4.6 9.4 3.3a1 1 0 0 1 1.2-.7l2.5.5a1 1 0 0 1 .8 1" : "M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"} />
            <path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M10 11v6M14 11v6" />
          </svg>
        </div>
      ) : null}
      {carry && folders[carry.i] ? (
        // The tab carried, out of the floor, its file's title line under it, just over the finger.
        <div
          aria-hidden
          className={`absolute transition-opacity duration-100 ${carry.binned ? "opacity-50" : ""}`}
          style={{
            left: Math.max(4, Math.min(width - CARRY_W_PX - 4, carry.x - CARRY_W_PX / 2)),
            top: carry.y - CARRY_LIFT_PX - TAB_PX - LINE_PX,
            width: CARRY_W_PX,
            zIndex: n + 2,
          }}
        >
          <div
            className="mx-auto flex items-center justify-center rounded-t-[0.3rem] border border-b-0 border-ink-primary bg-page leading-none"
            style={{ width: TAB_W_PX, height: TAB_PX + 1, fontSize: TAB_PX * 0.62 }}
          >
            {folders[carry.i].emoji || <span className="font-bold text-ink-primary">{firstMark(folders[carry.i].label)}</span>}
          </div>
          <div className="-mt-px flex items-center justify-center rounded-b-[0.3rem] border border-ink-primary bg-page px-2 shadow-lg" style={{ height: LINE_PX + 4 }}>
            <span className="truncate whitespace-nowrap text-[12px] font-extrabold uppercase tracking-wide text-ink-primary">{folders[carry.i].label}</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
