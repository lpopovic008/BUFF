"use client";

import { PickFigure } from "@/components/ui/Icon";
import { createContext, useEffect, useState } from "react";
import { FACE_PX, PHOTO_FADE, REFLECTION_FADE } from "@/components/FloorTradeMove";
import { floorDepth, floorScale } from "@/lib/grid-room";
import { shownGrade, valueGrade } from "@/lib/player-values";
import { playerHeadshotUrl, playerPhotoUrl } from "@/lib/sleeper";

/** A piece in the trade calculator, as the floor stands it up: a player (his photo), or a pick. */
export interface CalcPiece {
  id: string;
  /** The player's own id (a pick has none). */
  playerId?: string;
  label: string;
  /** A player's position, or "PICK". */
  position: string;
  value: number | null;
  /** Whose side it goes to, in a trade among three or more ("?" till it's picked) — or, on the side getting it, whose
   * it comes from. */
  to?: string;
  from?: string;
}

/** What the trade calculator has in it (see TradeCalculator): what each side gives, each named at its front. */
export interface CalcFloor {
  /** Each side: its name, what it gives — and, among three or more, what it gets. */
  sides: { title: string; pieces: CalcPiece[]; gets?: CalcPiece[] }[];
}

/**
 * Where the trade calculator puts what's in it, for the room it stands in to stand on its floor (see FloorTradeCalc)
 * — none, where there's no floor for it.
 */
export const TradeCalcFloorContext = createContext<((calc: CalcFloor | null) => void) | null>(null);

/** How long a piece takes to rise up out of the floor (ms). */
const RISE_MS = 600;
/** How wide a screen has to be for the photos to be drawn full size, as big as on a player's card (px); narrower, that
 * much smaller, down to so much of it. */
const FACE_FULL_WIDTH_PX = 1000;
const FACE_LEAST_SHARE = 0.5;
/** A photo's box: as tall as so much of its width. */
const FACE_TALL = 1.15;
/** Two sides: how far each next piece stands up the floor from the one in front of it (a share of that one's height,
 * so its head shows over it) and in toward the middle (a share of its own width). */
const STEP_UP = 0.24;
const STEP_IN = 0.55;
/** Room kept between a photo and the screen's side, and for the names under the front pieces (px). */
const EDGE_PX = 8;
const UNDER_PX = 50;
/** Three or more: how far apart across a row's pieces stand (a share of their width); closer than TAG_ROOM_PX, every
 * other one's tag put a tag lower (TAG_DROP_PX), so they don't run into each other. */
const ROW_STEP = 0.78;
const TAG_ROOM_PX = 74;
const TAG_DROP_PX = 26;

/** Something standing up off the floor, its foot on it, risen up out of it as it comes. */
function Rising({ children }: { children: React.ReactNode }) {
  const [up, setUp] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setUp(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <div className="overflow-hidden">
      <div
        className="transition-transform motion-reduce:transition-none"
        style={{ transform: up ? "translateY(0)" : "translateY(105%)", transitionDuration: `${RISE_MS}ms`, transitionTimingFunction: "cubic-bezier(0.2, 0.8, 0.2, 1)" }}
      >
        {children}
      </div>
    </div>
  );
}

/**
 * A piece standing on the floor as a player stands on his card, as big: his photo, no frame round it, its edges faded
 * away (a pick, a figure in its place) — reflected in the floor under it.
 */
function CalcFace({ piece, width }: { piece: CalcPiece; width: number }) {
  // The full-size photo, then the thumbnail, then none.
  const [tries, setTries] = useState(0);
  const height = width * FACE_TALL;
  const pick = piece.position === "PICK";
  const photo = (reflected: boolean) => (
    <div className="relative" style={{ width, height }} aria-hidden={reflected || undefined}>
      {pick || !piece.playerId || tries >= 2 ? (
        <PickFigure className={`absolute inset-x-[12%] bottom-0 h-[86%] w-[76%] ${pick ? "" : "opacity-40"}`} />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- a remote Sleeper photo on a static export
        <img
          src={tries === 0 ? playerPhotoUrl(piece.playerId) : playerHeadshotUrl(piece.playerId)}
          alt=""
          onError={() => setTries((n) => n + 1)}
          className="absolute inset-x-0 bottom-0 h-[96%] w-full object-contain object-bottom"
          style={{ maskImage: PHOTO_FADE, WebkitMaskImage: PHOTO_FADE }}
        />
      )}
    </div>
  );
  return (
    <>
      {/* Standing on the floor: its foot at the point, everything above it. */}
      <div className="absolute bottom-0 left-0 -translate-x-1/2">
        <Rising>{photo(false)}</Rising>
      </div>
      {/* Its reflection: the same turned over about its foot, fading away from it. */}
      <div className="absolute bottom-0 left-0 -translate-x-1/2 scale-y-[-1]" style={{ transformOrigin: "bottom center" }}>
        <div style={{ maskImage: REFLECTION_FADE, WebkitMaskImage: REFLECTION_FADE }}>{photo(true)}</div>
      </div>
    </>
  );
}

/** A piece's name and value (and, among three or more, whose side it goes to), just under its foot — over every photo,
 * so none's hidden behind one nearer. `crowded`: one line, a pick's year cut short ('27), whose side it's going to or
 * coming from left to the row's half it stands in. */
function CalcTag({ piece, width, crowded = false }: { piece: CalcPiece; width: number; crowded?: boolean }) {
  const pick = piece.position === "PICK";
  if (crowded) {
    return (
      <span className="absolute left-0 top-1 -translate-x-1/2 whitespace-nowrap bg-[var(--map-tag)] px-1 text-[0.5rem] font-bold leading-[1.35] text-[var(--map-tag-ink)]">
        {pick ? piece.label.replace(/^\d\d(\d\d) /, "'$1 ") : piece.label.split(" ").slice(1).join(" ") || piece.label}
        {piece.value != null ? <span className="ml-1 tabular-nums opacity-70">{shownGrade(valueGrade(piece.value))}</span> : null}
      </span>
    );
  }
  return (
    <span
      className="absolute left-0 top-1 flex -translate-x-1/2 flex-col items-center whitespace-nowrap bg-[var(--map-tag)] px-1 font-bold leading-[1.35] text-[var(--map-tag-ink)]"
      style={{ fontSize: `${Math.max(0.5, Math.min(0.75, width / 260))}rem` }}
    >
      <span>
        {pick ? piece.label : piece.label.split(" ").slice(1).join(" ") || piece.label}
        {piece.value != null ? <span className="ml-1 tabular-nums opacity-70">{shownGrade(valueGrade(piece.value))}</span> : null}
      </span>
      {piece.to ? <span className="max-w-[9rem] truncate font-semibold uppercase opacity-70">→ {piece.to}</span> : null}
      {piece.from ? <span className="max-w-[9rem] truncate font-semibold uppercase opacity-70">← {piece.from}</span> : null}
    </span>
  );
}

/** A piece placed: which (a piece's on two rows, giving and getting, among three or more), where its foot is on the
 * screen, and how wide its photo's drawn there. */
interface Placed {
  key: string;
  piece: CalcPiece;
  x: number;
  y: number;
  width: number;
  /** How far down from its foot its tag's put (px): every other one a tag lower, where they stand too close to fit side by
   * side — and then each tag cut short (see CalcTag). */
  tagDrop?: number;
  crowded?: boolean;
}

/**
 * The trade calculator's sides standing up off the room's floor, each piece risen up out of it as it's added — each a
 * player's photo, as big as on his card, reflected in the floor. Two: what the first gives on the left, the second's on
 * the right — each its most valuable piece at the front, out by the screen's side, and each next one a step further
 * back up the floor and in toward the middle, smaller with the floor's perspective, its head over the one in front.
 * Three or more: a row for each side, as the calculator lists them — the first at the back, the last nearest you —
 * each named at its left: what it gives on the left of its row, most valuable first from its name, each saying whose
 * side it goes to; what it gets on the right, the most valuable out by the screen's side, each saying whose it was.
 * `room`: the screen it's on, its horizon `share` of the way down, the floor's front edge at screen y `bottom`.
 */
export function FloorTradeCalc({ calc, room }: { calc: CalcFloor; room: { width: number; height: number; share: number; bottom: number } }) {
  const { width, height, share, bottom } = room;
  const horizon = height * share;
  const front = bottom - UNDER_PX;
  // How big the floor draws a thing standing at screen y `y`, against its front.
  const nearest = floorScale(Math.max(0, floorDepth(front, height, share)));
  const scaleAt = (y: number) => floorScale(Math.max(0, floorDepth(Math.max(horizon + 1, y), height, share))) / nearest;
  const full = FACE_PX * Math.min(1, Math.max(FACE_LEAST_SHARE, width / FACE_FULL_WIDTH_PX));
  const count = calc.sides.length;
  const byValue = (pieces: CalcPiece[]) => [...pieces].sort((a, b) => (b.value ?? -1) - (a.value ?? -1));

  const placed: Placed[] = [];
  const titles: { key: string; title: string; x: number; y: number; align: "left" | "right" }[] = [];
  if (count <= 2) {
    calc.sides.forEach((side, i) => {
      const toward = i === 0 ? 1 : -1;
      const pieces = byValue(side.pieces);
      // Up the floor: each next one a step up from the one in front — squeezed together where they'd go past the horizon.
      const rises: number[] = [];
      let w = full;
      for (let k = 1; k < pieces.length; k++) {
        rises.push(w * FACE_TALL * STEP_UP);
        w = full * scaleAt(front - rises.reduce((a, b) => a + b, 0));
      }
      const totalRise = rises.reduce((a, b) => a + b, 0);
      const upRoom = Math.max(0, front - horizon - full * 0.2);
      const squeezeUp = totalRise > upRoom ? upRoom / totalRise : 1;
      const ys = [front];
      rises.forEach((r) => ys.push(ys[ys.length - 1] - r * squeezeUp));
      const widths = ys.map((y) => full * scaleAt(y));
      // In toward the middle: each next one a step in — squeezed together where they'd go past it.
      const outer = i === 0 ? EDGE_PX + widths[0] / 2 : width - EDGE_PX - widths[0] / 2;
      const steps = widths.slice(1).map((wk) => wk * STEP_IN);
      const inRoom = Math.max(0, Math.abs(width / 2 - outer) - (widths[widths.length - 1] ?? 0) * 0.35);
      const totalIn = steps.reduce((a, b) => a + b, 0);
      const squeezeIn = totalIn > inRoom ? inRoom / totalIn : 1;
      let x = outer;
      pieces.forEach((piece, k) => {
        if (k > 0) x += toward * steps[k - 1] * squeezeIn;
        placed.push({ key: piece.id, piece, x, y: ys[k], width: widths[k] });
      });
      if (pieces.length) titles.push({ key: String(i), title: side.title, x: i === 0 ? EDGE_PX : width - EDGE_PX, y: bottom - 2, align: i === 0 ? "left" : "right" });
    });
  } else {
    // A row for each side, the first at the back: evenly up the floor from its front, as far back as leaves the back
    // row's photos standing on it.
    const back = horizon + (front - horizon) * 0.3;
    calc.sides.forEach((side, i) => {
      const y = count > 1 ? back + ((front - back) * i) / (count - 1) : front;
      const gap = (front - back) / Math.max(1, count - 1);
      // Each row's photos no taller than leaves the row behind's faces showing.
      const w = Math.min(full * scaleAt(y), (gap * 1.35) / FACE_TALL);
      // What it gives on the left of its row, from its name in, the most valuable first; what it gets on the right,
      // the most valuable out by the screen's side — each half as far apart as fits.
      const gives = byValue(side.pieces);
      const gets = byValue(side.gets ?? []);
      // (Room at the left for the row's name: less on a phone.)
      const left = EDGE_PX + (width < 600 ? 60 : 92);
      const right = width - EDGE_PX;
      const middle = (left + right) / 2;
      const stepIn = (n: number, room: number) => (n > 1 ? Math.min(w * ROW_STEP, Math.max(0, room - w) / (n - 1)) : 0);
      const giveStep = stepIn(gives.length, middle - left - 6);
      const getStep = stepIn(gets.length, right - middle - 6);
      const crowded = (step: number) => step > 0 && step < TAG_ROOM_PX;
      const drop = (step: number, k: number) => (crowded(step) && k % 2 ? TAG_DROP_PX * 0.6 : 0);
      gives.forEach((piece, k) =>
        placed.push({ key: `give-${piece.id}`, piece, x: left + w / 2 + k * giveStep, y, width: w, tagDrop: drop(giveStep, k), crowded: crowded(giveStep) })
      );
      gets.forEach((piece, k) =>
        placed.push({ key: `get-${piece.id}`, piece, x: right - w / 2 - k * getStep, y, width: w, tagDrop: drop(getStep, k), crowded: crowded(getStep) })
      );
      if (gives.length || gets.length) titles.push({ key: String(i), title: side.title, x: EDGE_PX, y: y - 6, align: "left" });
    });
  }

  return (
    // Over the horizon's line (see FloorGrid), as all that stands up out of the floor is.
    <div className="pointer-events-none fixed inset-0 z-[6]" aria-hidden>
      {placed
        // The furthest up the floor drawn first: nearer ones stand in front of them.
        .sort((a, b) => a.y - b.y)
        .map(({ key, piece, x, y, width: w }) => (
          <div key={key} className="absolute left-0 top-0 transition-transform duration-500 ease-out motion-reduce:transition-none" style={{ transform: `translate(${x}px, ${y}px)` }}>
            <CalcFace piece={piece} width={w} />
          </div>
        ))}
      {/* Their names over them all. */}
      {placed.map(({ key, piece, x, y, width: w, tagDrop = 0, crowded }) => (
        <div key={`tag-${key}`} className="absolute left-0 top-0 transition-transform duration-500 ease-out motion-reduce:transition-none" style={{ transform: `translate(${x}px, ${y + tagDrop}px)` }}>
          <CalcTag piece={piece} width={w} crowded={crowded} />
        </div>
      ))}
      {titles.map((t) => (
        <span
          key={t.key}
          className="absolute top-0 max-w-[45%] truncate whitespace-nowrap text-[0.6875rem] font-extrabold uppercase tracking-wide text-ink-secondary [filter:drop-shadow(0_0_2px_var(--page))]"
          style={{ left: t.x, top: t.y, transform: `translateY(-100%) ${t.align === "right" ? "translateX(-100%)" : ""}` }}
        >
          {t.title}
        </span>
      ))}
    </div>
  );
}
