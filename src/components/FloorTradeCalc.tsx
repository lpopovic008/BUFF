"use client";

import { PickFigure } from "@/components/ui/Icon";
import { BlurredReflection } from "@/components/ReflectionBlur";
import { createContext, useEffect, useState } from "react";
import { FACE_PX, PHOTO_FADE } from "@/components/FloorTradeMove";
import { REFLECTION_REACH_PX, reflectionFade } from "@/lib/reflection";
import { floorAt, floorDepth, floorPoint, floorScale } from "@/lib/grid-room";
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
  /** A player's projected points for the rest of the season, and a week of the weeks left (none for a pick, or till
   * they're in). */
  ros?: number | null;
  rosWeek?: number | null;
}

/** What the trade calculator has in it (see TradeCalculator): what each side gives, and how it comes out. */
export interface CalcFloor {
  /** Each side: its name, what it gives — and, among three or more, what it gets — and its players' projected points
   * for the rest of the season together, and a week (none till they're in). */
  sides: { title: string; pieces: CalcPiece[]; gets?: CalcPiece[]; points?: number | null; pointsWeek?: number | null }[];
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
/** Two sides: how far back up the floor each next piece stands from the one in front — so far that its foot shows
 * this share of the front one's height above that one's (further back, the floor's perspective draws it closer). */
const STEP_UP = 0.5;
/** A player's projected points stand this far into his photo's box from its inside edge (a share of its half-width:
 * the photo's narrower than its box), then this far out from it (px, at the front); drawn this big against the photo's
 * width, within these sizes (px, at the front); a side's total that much bigger again. */
const NUMBER_IN = 0.15;
const NUMBER_GAP_PX = 4;
const NUMBER_SHARE = 1 / 9;
const NUMBER_LEAST_PX = 10;
const NUMBER_MOST_PX = 22;
const TOTAL_TIMES = 1.5;
/** Three or more: the back row's foot, this share of the way from the horizon to the front. */
const BACK_ROW = 0.3;
/** A player's projected points' size, for his photo `w` wide (px). */
const numberPx = (w: number) => Math.min(NUMBER_MOST_PX, Math.max(NUMBER_LEAST_PX, w * NUMBER_SHARE));
/** Room kept between a photo and the screen's side (px); and under the front pieces, for the totals standing in front
 * of them — as tall as one stands (its number and its week under it, these many times its size), and this much more. */
const EDGE_PX = 8;
const TOTAL_TALL = 1.75;
const UNDER_GAP_PX = 12;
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
 * pick, a figure in its place) — reflected in the floor under it, as far down as every reflection (see reflection.ts),
 * at its size.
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
        <div style={{ maskImage: reflectionFade(reachAt(width)), WebkitMaskImage: reflectionFade(reachAt(width)) }}>
          <BlurredReflection reach={reachAt(width)}>{photo(true)}</BlurredReflection>
        </div>
      </div>
    </>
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
}

/** How far down a reflection reaches under a photo `w` wide: the floor's reach at a photo's full size (see
 * reflection.ts), that much shorter for a smaller one — farther back, or on a narrower screen. */
const reachAt = (w: number) => REFLECTION_REACH_PX * (w / FACE_PX);

/** A number standing on the floor: its foot's screen point (`x` its left end, or with `align` "right", its right),
 * how big it's drawn there and how far down its reflection reaches, its text (a line under it: `sub`) and its look. */
interface Standing {
  key: string;
  x: number;
  y: number;
  size: number;
  reach: number;
  align: "left" | "right";
  text: string;
  sub?: string;
  className: string;
}

/** Points to two places: "68.25". */
const pointsText = (points: number) => points.toFixed(2);
/** Points a week, to two places: "17.06/wk". */
const weekText = (points: number | null | undefined) => (points != null ? `${points.toFixed(2)}/wk` : undefined);

/** A number standing up on the floor, as a piece does: its foot on it, risen up out of it, reflected under it. */
function FloorNumber({ n }: { n: Standing }) {
  const side = n.align === "left" ? "left-0" : "right-0";
  const text = (
    <span className={`flex flex-col whitespace-nowrap font-extrabold leading-none tabular-nums ${n.align === "left" ? "items-start" : "items-end"} ${n.className}`} style={{ fontSize: n.size }}>
      {n.text}
      {/* A week of it, under it. */}
      {n.sub ? <span className="mt-[0.15em] text-[0.55em] font-bold text-ink-secondary">{n.sub}</span> : null}
    </span>
  );
  return (
    <div className="absolute left-0 top-0 transition-transform duration-500 ease-out motion-reduce:transition-none" style={{ transform: `translate(${n.x}px, ${n.y}px)` }}>
      <div className={`absolute bottom-0 ${side}`}>
        <Rising>{text}</Rising>
      </div>
      <div className={`absolute bottom-0 ${side} scale-y-[-1]`} style={{ transformOrigin: "bottom center" }}>
        <div style={{ maskImage: reflectionFade(n.reach), WebkitMaskImage: reflectionFade(n.reach) }}>
          <BlurredReflection reach={n.reach}>{text}</BlurredReflection>
        </div>
      </div>
    </div>
  );
}

/**
 * The trade calculator's sides standing up off the room's floor, each piece risen up out of it as it's added — each a
 * player's photo, as big as the floor's perspective draws it where it stands, reflected in the floor, and beside it on
 * its inside, standing on the floor in line with it, his projected points for the rest of the season and a week of
 * them under it. Two: what the first gives on
 * the left, the second's on the right, each stacked back up the floor from the screen's side along its grid line, its
 * most valuable at the front, each next one a step further back, its head over the one in front — its players' points
 * along their own grid line just inside, and the side's total (its players' points together, and a week of them)
 * standing at the front of that line. Three or more: a row for each side, as the calculator lists them — the
 * first at the back, the last nearest you — each named at its left, with its total: what it gives on the left of its
 * row, most valuable first from its name; what it gets on the right, the most valuable out
 * by the screen's side. `room`: the screen it's on, its horizon `share` of the way down, the floor's front edge at
 * screen y `bottom`.
 */
export function FloorTradeCalc({ calc, room }: { calc: CalcFloor; room: { width: number; height: number; share: number; bottom: number } }) {
  const { width, height, share, bottom } = room;
  const horizon = height * share;
  const full = FACE_PX * Math.min(1, Math.max(FACE_LEAST_SHARE, width / FACE_FULL_WIDTH_PX));
  const front = bottom - numberPx(full) * TOTAL_TIMES * TOTAL_TALL - UNDER_GAP_PX;
  const count = calc.sides.length;
  const byValue = (pieces: CalcPiece[]) =>
    [...pieces].sort((a, b) => (b.value ?? -1) - (a.value ?? -1));

  // The floor's perspective: how far back a screen y is on it, where a floor point shows, and how big a piece is drawn
  // standing there, against one at the front.
  const depthAt = (y: number) => floorDepth(y, height, share);
  const frontD = depthAt(front);
  const sizeAt = (d: number) => full * (floorScale(Math.max(0, d)) / floorScale(frontD));
  // As far back as a piece's foot goes: just short of the horizon.
  const backmost = depthAt(horizon + 4);
  const placed: Placed[] = [];
  const numbers: Standing[] = [];
  const titles: { key: string; title: string; points: number | null; pointsWeek?: number | null; x: number; y: number; align: "left" | "right" }[] = [];
  if (count <= 2) {
    // Each side in a line straight back up the floor from the screen's side, along its grid line toward the horizon's
    // middle: each piece a step further back than the one in front, smaller with the floor's perspective, its head over
    // it — the steps closer together where there'd be too many to fit on the floor.
    const rise = full * FACE_TALL * STEP_UP;
    const most = Math.max(1, ...calc.sides.map((s) => s.pieces.length));
    const step = Math.min(frontD - depthAt(front - rise), most > 1 ? (frontD - backmost) / (most - 1) : Infinity);
    // Beside each player, on his inside (toward the middle), his projected points stand on the floor in line with him —
    // all of them along their own grid line, just inside his — and at the front of it, the side's total.
    const scaleFront = floorScale(frontD);
    calc.sides.forEach((side, i) => {
      const inward = i === 0 ? 1 : -1;
      const [across] = floorAt(i === 0 ? EDGE_PX + full / 2 : width - EDGE_PX - full / 2, front, width, height, share);
      const numbersAcross = across + (inward * (full / 2) * (1 - NUMBER_IN) + inward * NUMBER_GAP_PX) / scaleFront;
      const align = i === 0 ? "left" : "right";
      byValue(side.pieces).forEach((piece, k) => {
        const d = frontD - k * step;
        const [x, y] = floorPoint(across, d, width, height, share);
        const w = sizeAt(d);
        placed.push({ key: piece.id, piece, x, y, width: w });
        if (piece.ros != null) {
          const [nx] = floorPoint(numbersAcross, d, width, height, share);
          numbers.push({ key: `ros-${piece.id}`, x: nx, y, size: numberPx(w), reach: reachAt(w), align, text: pointsText(piece.ros), sub: weekText(piece.rosWeek), className: "text-ink-primary" });
        }
      });
      // The total, standing at the front of the same line.
      if (side.pieces.length && side.points != null) {
        const d = depthAt(bottom - 4);
        const [x, y] = floorPoint(numbersAcross, d, width, height, share);
        numbers.push({
          key: `total-${i}`,
          x,
          y,
          size: numberPx(sizeAt(d)) * TOTAL_TIMES,
          reach: reachAt(sizeAt(d)),
          align,
          text: pointsText(side.points),
          sub: weekText(side.pointsWeek),
          className: "text-ink-primary",
        });
      }
    });
  } else {
    // A row for each side, the first at the back: evenly back up the floor from its front, each row's pieces drawn as
    // big as the floor's perspective draws them there — no taller than leaves the row behind's faces showing.
    const backD = depthAt(horizon + (front - horizon) * BACK_ROW);
    calc.sides.forEach((side, i) => {
      const d = backD + ((frontD - backD) * i) / Math.max(1, count - 1);
      const y = floorPoint(0, d, width, height, share)[1];
      const gap = i > 0 ? y - floorPoint(0, backD + ((frontD - backD) * (i - 1)) / Math.max(1, count - 1), width, height, share)[1] : Infinity;
      const w = Math.min(sizeAt(d), (gap * 1.35) / FACE_TALL);
      // What it gives on the left of its row, from its name in, the most valuable first;
      // what it gets on the right, the most valuable out by the screen's side — each half as far apart as fits.
      const gives = byValue(side.pieces);
      const gets = byValue(side.gets ?? []);
      // (Room at the left for the row's name: less on a phone.)
      const left = EDGE_PX + (width < 600 ? 60 : 92);
      const right = width - EDGE_PX;
      const middle = (left + right) / 2;
      // (Each piece's projected points stand beside it, on its inside: room kept for them where there's room.)
      const size = numberPx(w);
      const numberRoom = size * 3.6;
      const stepIn = (n: number, room: number) => (n > 1 ? Math.min(w * ROW_STEP + numberRoom, Math.max(0, room - w) / (n - 1)) : 0);
      const giveStep = stepIn(gives.length, middle - left - 6);
      const getStep = stepIn(gets.length, right - middle - 6);
      const beside = (piece: CalcPiece, x: number, inward: 1 | -1, key: string) => {
        if (piece.ros == null) return;
        const nx = x + inward * ((w / 2) * (1 - NUMBER_IN) + NUMBER_GAP_PX);
        numbers.push({ key, x: nx, y, size, reach: reachAt(w), align: inward > 0 ? "left" : "right", text: pointsText(piece.ros), sub: weekText(piece.rosWeek), className: "text-ink-primary" });
      };
      gives.forEach((piece, k) => {
        const x = left + w / 2 + k * giveStep;
        placed.push({ key: `give-${piece.id}`, piece, x, y, width: w });
        beside(piece, x, 1, `ros-give-${piece.id}`);
      });
      gets.forEach((piece, k) => {
        const x = right - w / 2 - k * getStep;
        placed.push({ key: `get-${piece.id}`, piece, x, y, width: w });
        beside(piece, x, -1, `ros-get-${piece.id}`);
      });
      if (gives.length || gets.length) titles.push({ key: String(i), title: side.title, points: side.points ?? null, pointsWeek: side.pointsWeek, x: EDGE_PX, y: y - 6, align: "left" });
    });
  }

  return (
    // Over the horizon's line (see FloorGrid), as all that stands up out of the floor is.
    <div className="pointer-events-none fixed inset-0 z-[6]" aria-hidden>
      {[...placed.map((p) => ({ y: p.y, face: p, number: null })), ...numbers.map((n) => ({ y: n.y, face: null, number: n }))]
        // The furthest up the floor drawn first: nearer ones stand in front of them.
        .sort((a, b) => a.y - b.y)
        .map(({ face, number }) =>
          face ? (
            <div key={face.key} className="absolute left-0 top-0 transition-transform duration-500 ease-out motion-reduce:transition-none" style={{ transform: `translate(${face.x}px, ${face.y}px)` }}>
              <CalcFace piece={face.piece} width={face.width} />
            </div>
          ) : (
            <FloorNumber key={number!.key} n={number!} />
          )
        )}
      {titles.map((t) => (
        <span
          key={t.key}
          className="absolute top-0 flex max-w-[45%] flex-col whitespace-nowrap text-[0.6875rem] font-extrabold uppercase tracking-wide text-ink-secondary [filter:drop-shadow(0_0_2px_var(--page))]"
          style={{ left: t.x, top: t.y, transform: `translateY(-100%) ${t.align === "right" ? "translateX(-100%)" : ""}`, alignItems: t.align === "right" ? "flex-end" : "flex-start" }}
        >
          {t.title ? <span className="max-w-full truncate">{t.title}</span> : null}
          {/* Its players' projected points for the rest of the season together, and a week of them. */}
          {t.points != null ? (
            <span className="flex flex-col text-sm tabular-nums text-ink-primary">
              {pointsText(t.points)} pts
              {t.pointsWeek != null ? <span className="text-[0.625rem] text-ink-secondary">{weekText(t.pointsWeek)}</span> : null}
            </span>
          ) : null}
        </span>
      ))}
    </div>
  );
}
