"use client";

import { useRef } from "react";
import { floorDepth, floorScale } from "@/lib/grid-room";

/** A tab on the floor (see FloorFolders): what it's for, and its name, written on it while it's picked. */
export interface FloorFolder {
  key: string;
  label: string;
  emoji?: string;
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

/** What a name starts with, whole: its first emoji (however many code points it's made of), or its first letter. */
function firstMark(name: string): string {
  const first = new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(name.trim())[Symbol.iterator]().next().value;
  return (first?.segment ?? "").toUpperCase();
}

/**
 * Files sunk into the room's floor, facing you, one just behind the other like the files in a drawer — the first at
 * the back, each next a little nearer — only each one's tab poking up out of the floor, its emoji on it, the tabs in one
 * row along the files' top edge, left to right, so each shows. The one picked rises out of the floor, just far enough to show the
 * line under its tab, its name written there, over the tabs in front of it. A finger dragged down the floor brings each
 * next file up in turn (and up, each last one), the one before it sinking back; a tap brings up the one tapped.
 * `room`: the screen it's on, its horizon `share` of the way down, the floor's front edge at screen y `bottom`.
 */
export function FloorFolders({
  folders,
  picked,
  onPick,
  room,
  label,
}: {
  folders: FloorFolder[];
  picked: number;
  onPick: (i: number) => void;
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

  // Dragged down the floor, the next tabs come up one by one as the finger goes; tapped, the one under it.
  const drag = useRef<{ id: number; y0: number; from: number; moved: boolean } | null>(null);
  const tappedAt = (x: number, y: number) => {
    // The picked file's title line, then the nearest tab the tap's on (the picked one's where it's risen to) — else the
    // nearest whose row it's in.
    const p = tabs[picked];
    if (p && y >= p.y - p.line && y <= p.y && x >= p.x && x <= p.x + p.w) return picked;
    for (let i = n - 1; i >= 0; i--) {
      const t = tabs[i];
      const foot = t.y - (i === picked ? rise(i) : 0);
      if (y >= foot - t.h && y <= foot && x >= t.x + t.tx && x <= t.x + t.tx + t.tw) return i;
    }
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
        className="pointer-events-auto absolute inset-x-0 touch-none select-none outline-none"
        style={{ top: horizon, height: floor }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowRight") onPick(Math.min(n - 1, picked + 1));
          if (e.key === "ArrowUp" || e.key === "ArrowLeft") onPick(Math.max(0, picked - 1));
        }}
        onPointerDown={(e) => {
          drag.current = { id: e.pointerId, y0: e.clientY, from: picked, moved: false };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          const dy = e.clientY - d.y0;
          if (!d.moved && Math.abs(dy) < DRAG_PX) return;
          d.moved = true;
          const next = Math.max(0, Math.min(n - 1, d.from + Math.round(dy / STEP_PX)));
          if (next !== picked) onPick(next);
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          if (d && d.id === e.pointerId && !d.moved) onPick(tappedAt(e.clientX, e.clientY));
        }}
        onPointerCancel={() => (drag.current = null)}
      >
        {folders.map((f, i) => (
          <span key={f.key} id={`folder-${f.key}`} role="option" aria-selected={i === picked} className="sr-only">
            {f.label}
          </span>
        ))}
      </div>
      {folders.map((f, i) => {
        const t = tabs[i];
        const up = i === picked;
        const edge = up ? "border-ink-primary" : "border-border";
        // Its file, cut off where it goes into the floor: above it, room for its tab and, risen, its title's line.
        const room = t.h + t.line;
        return (
          <div key={f.key} aria-hidden className="absolute overflow-hidden" style={{ left: t.x, top: t.y - room, width: t.w, height: room, zIndex: up ? n + 1 : i }}>
            <div
              className="absolute inset-x-0 transition-transform duration-200 ease-out motion-reduce:transition-none"
              style={{ top: room - t.h, transform: `translateY(${up ? -rise(i) : 0}px)` }}
            >
              {/* The tab: its section's emoji (or what its name starts with: its own emoji, or its first letter). */}
              <div
                // (A pixel taller, over the file's top edge under it: risen, the tab and the file one piece.)
                className={`absolute top-0 z-[1] flex items-center justify-center rounded-t-[0.3rem] border border-b-0 bg-page leading-none ${edge}`}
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
    </div>
  );
}
