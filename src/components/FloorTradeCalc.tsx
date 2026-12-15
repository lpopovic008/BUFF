"use client";

import { PickFigure } from "@/components/ui/Icon";
import { createContext, useEffect, useState } from "react";
import { FACE_PX, PHOTO_FADE, REFLECTION_FADE } from "@/components/FloorTradeMove";
import { playerHeadshotUrl, playerPhotoUrl } from "@/lib/sleeper";

/** A piece in the trade calculator, as the floor stands it up: a player (his photo), a pick — or a side's added value
 * (KTC's adjustment for fewer, better pieces), its number stood up as if it were one. */
export interface CalcPiece {
  id: string;
  /** The player's own id (a pick has none). */
  playerId?: string;
  label: string;
  /** A player's position, "PICK" — or "ADJ", a side's added value (`label` its number). */
  position: string;
  value: number | null;
  /** A player's projected points for the rest of the season (none for a pick, or till they're in). */
  ros?: number | null;
}

/** What the trade calculator has in it (see TradeCalculator): what each side gives, and how it comes out. */
export interface CalcFloor {
  /** Each side: its name, what it gives — and, among three or more, what it gets — and the points it's projected to
   * gain for the rest of the season with the players it gets (less those it gives up; none till they're in). */
  sides: { title: string; pieces: CalcPiece[]; gets?: CalcPiece[]; points?: number | null }[];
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
/** The least a photo's drawn, however many there are to fit (px). */
const FACE_LEAST_PX = 48;
/** Two sides: room between each piece's head and the foot of the one behind it (px). */
const BEHIND_GAP_PX = 6;
/** Room kept between a photo and the screen's side, and for the points under the front pieces (px). */
const EDGE_PX = 8;
const UNDER_PX = 50;
/** Three or more: how far apart across a row's pieces stand (a share of their width). */
const ROW_STEP = 0.78;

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
 * A piece standing on the floor as a player stands on his card: his photo, no frame round it, its edges faded away (a
 * pick, a figure in its place; a side's added value, its number stood up) — his projected points for the rest of the
 * season at the top of its inside (toward the middle: `inside`), and reflected in the floor under it.
 */
function CalcFace({ piece, width, inside }: { piece: CalcPiece; width: number; inside: "left" | "right" }) {
  // The full-size photo, then the thumbnail, then none.
  const [tries, setTries] = useState(0);
  const height = width * FACE_TALL;
  const pick = piece.position === "PICK";
  const adjust = piece.position === "ADJ";
  const photo = (reflected: boolean) => (
    <div className="relative" style={{ width, height }} aria-hidden={reflected || undefined}>
      {adjust ? (
        // The added value, standing up as a piece would: its number, as tall as fits the box's width.
        <span
          className="absolute inset-x-0 bottom-0 flex items-end justify-center font-extrabold leading-none tabular-nums text-status-good"
          style={{ fontSize: Math.min(height * 0.6, width / Math.max(2, piece.label.length * 0.62)) }}
        >
          {piece.label}
        </span>
      ) : pick || !piece.playerId || tries >= 2 ? (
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
      {/* His projected points for the rest of the season, at the top of the photo's inside. */}
      {!reflected && piece.ros != null ? (
        <span
          className={`absolute top-0 flex flex-col font-extrabold leading-none tabular-nums text-ink-primary [filter:drop-shadow(0_0_2px_var(--page))] ${
            inside === "right" ? "right-0 items-end" : "left-0 items-start"
          }`}
          style={{ fontSize: Math.max(10, Math.min(18, width / 11)) }}
        >
          {piece.ros.toFixed(1)}
          <span className="mt-0.5 text-[0.5em] font-bold uppercase tracking-wide text-ink-muted">ROS</span>
        </span>
      ) : null}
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

/** A piece placed: which (a piece's on two rows, giving and getting, among three or more), where its foot is on the
 * screen, how wide its photo's drawn there, and which way its middle is. */
interface Placed {
  key: string;
  piece: CalcPiece;
  x: number;
  y: number;
  width: number;
  inside: "left" | "right";
}

/** Points gained (or lost) in words: "+23.4 pts", "−5.1 pts". */
const pointsText = (points: number) => `${points >= 0 ? "+" : "−"}${Math.abs(points).toFixed(1)} pts`;

/**
 * The trade calculator's sides standing up off the room's floor, each piece risen up out of it as it's added — each a
 * player's photo, every one the same size, reflected in the floor, his projected points for the rest of the season at
 * its top — and behind them, a side's added value (KTC's), its number stood up as if it were another piece. Two: what
 * the first gives on the left, the second's on the right, each in a line straight back up the floor from the screen's
 * side, its most valuable at the front, each far enough behind the one in front that none hides another — and under
 * each, the points it's projected to gain for the rest of the season. Three or more: a row for each side, as the
 * calculator lists them — the first at the back, the last nearest you — each named at its left, with its points: what
 * it gives on the left of its row, most valuable first from its name; what it gets on the right, the most valuable out
 * by the screen's side. `room`: the screen it's on, its horizon `share` of the way down, the floor's front edge at
 * screen y `bottom`.
 */
export function FloorTradeCalc({ calc, room }: { calc: CalcFloor; room: { width: number; height: number; share: number; bottom: number } }) {
  const { width, height, share, bottom } = room;
  const horizon = height * share;
  const front = bottom - UNDER_PX;
  const full = FACE_PX * Math.min(1, Math.max(FACE_LEAST_SHARE, width / FACE_FULL_WIDTH_PX));
  const count = calc.sides.length;
  // (A side's added value always last: behind its pieces.)
  const byValue = (pieces: CalcPiece[]) =>
    [...pieces].sort((a, b) => Number(a.position === "ADJ") - Number(b.position === "ADJ") || (b.value ?? -1) - (a.value ?? -1));

  // Every piece the same size: as big as lets `n` of them stand one behind another up the floor, each clear of the one
  // behind it, the furthest back's head no higher than the horizon — and how far apart they stand.
  const fit = (n: number) => {
    const depth = Math.max(0, front - horizon);
    const w = Math.max(FACE_LEAST_PX, Math.min(full, (depth - (n - 1) * BEHIND_GAP_PX) / n / FACE_TALL));
    const h = w * FACE_TALL;
    return { w, step: n > 1 ? Math.min(h + BEHIND_GAP_PX, Math.max(0, depth - h) / (n - 1)) : 0 };
  };
  const placed: Placed[] = [];
  const titles: { key: string; title: string; points: number | null; x: number; y: number; align: "left" | "right" }[] = [];
  if (count <= 2) {
    // As big as lets the longest line of them stand up the floor.
    const { w, step } = fit(Math.max(1, ...calc.sides.map((s) => s.pieces.length)));
    calc.sides.forEach((side, i) => {
      const x = i === 0 ? EDGE_PX + w / 2 : width - EDGE_PX - w / 2;
      byValue(side.pieces).forEach((piece, k) => placed.push({ key: piece.id, piece, x, y: front - k * step, width: w, inside: i === 0 ? "right" : "left" }));
      if (side.pieces.length)
        titles.push({ key: String(i), title: "", points: side.points ?? null, x: i === 0 ? EDGE_PX : width - EDGE_PX, y: bottom - 2, align: i === 0 ? "left" : "right" });
    });
  } else {
    // A row for each side, the first at the back — every photo in every row the same size, each row clear of the one
    // behind it.
    const { w, step } = fit(count);
    calc.sides.forEach((side, i) => {
      const y = front - (count - 1 - i) * step;
      // What it gives on the left of its row, from its name in, the most valuable first (its added value after);
      // what it gets on the right, the most valuable out by the screen's side — each half as far apart as fits.
      const gives = byValue(side.pieces);
      const gets = byValue(side.gets ?? []);
      // (Room at the left for the row's name: less on a phone.)
      const left = EDGE_PX + (width < 600 ? 60 : 92);
      const right = width - EDGE_PX;
      const middle = (left + right) / 2;
      const stepIn = (n: number, room: number) => (n > 1 ? Math.min(w * ROW_STEP, Math.max(0, room - w) / (n - 1)) : 0);
      const giveStep = stepIn(gives.length, middle - left - 6);
      const getStep = stepIn(gets.length, right - middle - 6);
      gives.forEach((piece, k) => placed.push({ key: `give-${piece.id}`, piece, x: left + w / 2 + k * giveStep, y, width: w, inside: "right" }));
      gets.forEach((piece, k) => placed.push({ key: `get-${piece.id}`, piece, x: right - w / 2 - k * getStep, y, width: w, inside: "left" }));
      if (gives.length || gets.length) titles.push({ key: String(i), title: side.title, points: side.points ?? null, x: EDGE_PX, y: y - 6, align: "left" });
    });
  }

  return (
    // Over the horizon's line (see FloorGrid), as all that stands up out of the floor is.
    <div className="pointer-events-none fixed inset-0 z-[6]" aria-hidden>
      {placed
        // The furthest up the floor drawn first: nearer ones stand in front of them.
        .sort((a, b) => a.y - b.y)
        .map(({ key, piece, x, y, width: w, inside }) => (
          <div key={key} className="absolute left-0 top-0 transition-transform duration-500 ease-out motion-reduce:transition-none" style={{ transform: `translate(${x}px, ${y}px)` }}>
            <CalcFace piece={piece} width={w} inside={inside} />
          </div>
        ))}
      {titles.map((t) => (
        <span
          key={t.key}
          className="absolute top-0 flex max-w-[45%] flex-col whitespace-nowrap text-[0.6875rem] font-extrabold uppercase tracking-wide text-ink-secondary [filter:drop-shadow(0_0_2px_var(--page))]"
          style={{ left: t.x, top: t.y, transform: `translateY(-100%) ${t.align === "right" ? "translateX(-100%)" : ""}`, alignItems: t.align === "right" ? "flex-end" : "flex-start" }}
        >
          {t.title ? <span className="max-w-full truncate">{t.title}</span> : null}
          {/* The points it's projected to gain for the rest of the season. */}
          {t.points != null ? (
            <span className={`text-sm tabular-nums ${t.points > 0 ? "text-status-good" : t.points < 0 ? "text-status-critical" : "text-ink-primary"}`}>{pointsText(t.points)}</span>
          ) : null}
        </span>
      ))}
    </div>
  );
}
