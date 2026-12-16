"use client";

import { PickFigure } from "@/components/ui/Icon";
import { HoloPick } from "@/components/HoloPick";
import { BlurredReflection } from "@/components/ReflectionBlur";
import { bobPhase } from "@/lib/bob";
import { useCountUp } from "@/hooks/useCountUp";
import { useKeyboardOpen } from "@/hooks/useKeyboardOpen";
import { createContext, useEffect, useState } from "react";
import { FACE_PX, FLOAT, PHOTO_FADE } from "@/components/FloorTradeMove";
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
  /** Each side: its name, what it gives — and, among three or more, what it gets. (Their projected points together are
   * the calculator's own, under its value bar.) */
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
/** Two sides: how far back up the floor each next piece stands from the one in front — so far that its foot shows
 * this share of the front one's height above that one's (further back, the floor's perspective draws it closer): its
 * pedestal, and the points on it, over the front one's head (and over what it floats over and stands on). Squeezed
 * closer where there's not the floor for so many. */
const STEP_UP = 1.12;
/** Three or more: the back row's foot, this share of the way from the horizon to the front. */
const BACK_ROW = 0.3;
/** Room kept between a photo and the screen's side, and under the front pieces (px). */
const EDGE_PX = 8;
const UNDER_PX = 50;
/** Three or more: how far apart across a row's pieces stand (a share of their width). */
const ROW_STEP = 0.78;

/** Something standing up off the floor, its foot on it, risen up out of it as it comes — cut off at its foot only while
 * it rises, so what reaches out past its box (a pick's light) shows once it's up. */
function Rising({ children }: { children: React.ReactNode }) {
  const [up, setUp] = useState(false);
  const [risen, setRisen] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setUp(true));
    const done = window.setTimeout(() => setRisen(true), RISE_MS + 50);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(done);
    };
  }, []);
  return (
    <div className={risen ? "" : "overflow-hidden"}>
      <div
        className="transition-transform motion-reduce:transition-none"
        style={{ transform: up ? "translateY(0)" : "translateY(105%)", transitionDuration: `${RISE_MS}ms`, transitionTimingFunction: "cubic-bezier(0.2, 0.8, 0.2, 1)" }}
      >
        {children}
      </div>
    </div>
  );
}

/** The floor a piece stands on: the screen's size and its horizon's share of the way down. */
interface Room {
  width: number;
  height: number;
  share: number;
}

/** A piece's pedestal: a square block as wide as so much of its photo, risen out of the floor under it. */
const PEDESTAL_WIDE = 1.06;
/** Its points along its front, in one row — his points at the left, a week of them at the right — this big against
 * its width (so both fit, with room between), at most so big (px); and the block as tall as so much of that. Where
 * that'd be smaller than the least that reads (px), his points alone, as big as fit. */
const PEDESTAL_TEXT_SHARE = 1 / 10.5;
const PEDESTAL_ALONE_SHARE = 1 / 4.6;
const PEDESTAL_TEXT_LEAST_PX = 6;
const PEDESTAL_TEXT_MOST_PX = 18;
const PEDESTAL_TALL = 1.7;

/** A pedestal's top: as deep (front to back, on the screen) as so much of its width — a slab, its foot the middle. */
const PEDESTAL_DEEP = 0.16;

/**
 * A pedestal's corners on the screen, from the foot of what stands on it (`x`, `y`): a slab on the floor centred
 * there, `wide` px across at that depth and as deep on the screen as PEDESTAL_DEEP of that, risen `up` px there — each
 * corner where the floor's perspective puts it (its front's corners, `f`, its back's, `b`; on the floor, and risen,
 * `…t`), so it stands out of the floor as the grid lies.
 */
function pedestalCorners(x: number, y: number, wide: number, up: number, room: Room) {
  const { width, height, share } = room;
  const [across, d] = floorAt(x, y, width, height, share);
  const k = floorScale(d);
  const half = wide / 2 / k;
  const corner = (a: number, depth: number, risen: boolean): [number, number] => {
    const [px, py] = floorPoint(a, depth, width, height, share);
    return [px - x, py - y - (risen ? (up * floorScale(depth)) / k : 0)];
  };
  const deep = (wide * PEDESTAL_DEEP) / 2;
  const [front, back] = [floorDepth(y + deep, height, share), floorDepth(y - deep, height, share)];
  return {
    fl: corner(across - half, front, false),
    fr: corner(across + half, front, false),
    flt: corner(across - half, front, true),
    frt: corner(across + half, front, true),
    bl: corner(across - half, back, false),
    br: corner(across + half, back, false),
    blt: corner(across - half, back, true),
    brt: corner(across + half, back, true),
    /** Left of the middle: its right side shows, else its left. */
    left: x < width / 2,
  };
}

const poly = (points: [number, number][]) => points.map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`).join(" ");

/**
 * A piece on the floor (its foot at the point it's put at): a pedestal under it, risen out of the floor once the
 * keyboard's put away (see useKeyboardOpen) — the floor's grid staying where it lies round it — just tall enough for
 * his points along its front in one row, his projected points for the rest of the season at the left and a week of
 * them at the right, counting up as it rises. On it, floating a little over it and bobbing there, he stands as he
 * stands on his player card: his photo, no frame round it, its edges faded away — a pick, projected (see HoloPick),
 * from a lens on top of it straight under it. All of it reflected in the floor under it, as far down as every
 * reflection reaches (see reflection.ts), at its size.
 */
function CalcStandee({ piece, x, width, base, room }: { piece: CalcPiece; x: number; width: number; base?: number; room: Room & { y: number } }) {
  // The full-size photo, then the thumbnail, then none.
  const [tries, setTries] = useState(0);
  const height = width * FACE_TALL;
  const pick = piece.position === "PICK";
  const float = width * FLOAT;
  // The pedestal: its size, and how far it's risen (0 till the keyboard's put away, then up — its numbers counting).
  const hold = useKeyboardOpen();
  const risen = useCountUp(1, { hold });
  const wide = base ?? width * PEDESTAL_WIDE;
  const both = wide * PEDESTAL_TEXT_SHARE >= PEDESTAL_TEXT_LEAST_PX;
  const text = Math.min(PEDESTAL_TEXT_MOST_PX, both ? wide * PEDESTAL_TEXT_SHARE : Math.max(PEDESTAL_TEXT_LEAST_PX, wide * PEDESTAL_ALONE_SHARE));
  const tall = text * PEDESTAL_TALL;
  const up = tall * risen;
  const c = pedestalCorners(x, room.y, wide, up, room);
  const frontUp = c.fl[1] - c.flt[1];
  const points = useCountUp(piece.ros ?? 0, { hold });
  const week = useCountUp(piece.rosWeek ?? 0, { hold });
  const photo = (reflected: boolean) => (
    <div className="relative" style={{ width, height }} aria-hidden={reflected || undefined}>
      {pick ? (
        <HoloPick width={width} height={height} below={float} />
      ) : !piece.playerId || tries >= 2 ? (
        <PickFigure className="absolute inset-x-[12%] bottom-0 h-[86%] w-[76%] opacity-40" />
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
  // The block: its inner side (toward the middle), its front, its top — the nearer drawn over the farther.
  const side = c.left ? [c.fr, c.br, c.brt, c.frt] : [c.fl, c.bl, c.blt, c.flt];
  const block =
    up > 0.5 ? (
      <svg className="pointer-events-none absolute left-0 top-0 overflow-visible" width={1} height={1}>
        <polygon points={poly(side)} fill="color-mix(in srgb, var(--ink-primary) 5%, var(--page))" stroke="var(--ink-primary)" strokeOpacity={0.18} strokeWidth={0.75} />
        <polygon points={poly([c.fl, c.fr, c.frt, c.flt])} fill="color-mix(in srgb, var(--ink-primary) 9%, var(--page))" stroke="var(--ink-primary)" strokeOpacity={0.22} strokeWidth={0.75} />
        <polygon points={poly([c.flt, c.frt, c.brt, c.blt])} fill="color-mix(in srgb, var(--ink-primary) 15%, var(--page))" stroke="var(--ink-primary)" strokeOpacity={0.35} strokeWidth={0.75} />
      </svg>
    ) : null;
  return (
    <>
      {/* Its reflection: the pedestal's front turned over under it, fading; under that, the piece, turned over about
          its foot, as far under the floor as it floats over it. */}
      {up > 0.5 ? (
        <span
          className="pointer-events-none absolute"
          style={{
            left: c.fl[0],
            top: c.fl[1],
            width: c.fr[0] - c.fl[0],
            height: frontUp,
            background: "linear-gradient(to bottom, color-mix(in srgb, var(--ink-primary) 9%, transparent), transparent)",
          }}
        />
      ) : null}
      <div className="absolute left-0 -translate-x-1/2 scale-y-[-1]" style={{ bottom: -(up + float), transformOrigin: "bottom center" }}>
        <div style={{ maskImage: reflectionFade(reachAt(width)), WebkitMaskImage: reflectionFade(reachAt(width)) }}>
          <div className="bob" style={bobPhase(piece.id)}>
            <BlurredReflection reach={reachAt(width)}>{photo(true)}</BlurredReflection>
          </div>
        </div>
      </div>
      {block}
      {/* His points along the pedestal's front, in one row — risen out of the floor with it, cut off at the floor. */}
      {up > 0.5 && piece.ros != null ? (
        <div
          className="pointer-events-none absolute overflow-hidden"
          // (Along its front — kept on the screen, where the front pieces' reach past its sides.)
          style={{ left: Math.max(c.flt[0], 4 - x), top: c.flt[1], width: Math.min(c.frt[0], room.width - 4 - x) - Math.max(c.flt[0], 4 - x), height: frontUp }}
        >
          <div
            className="flex items-center justify-between whitespace-nowrap font-extrabold leading-none tabular-nums"
            style={{ height: tall * (frontUp / Math.max(0.01, up)), fontSize: text, paddingInline: text * 0.35 }}
          >
            <span className="text-ink-primary">{points.toFixed(2)}</span>
            {both && piece.rosWeek != null ? <span className="text-ink-secondary">{week.toFixed(2)}/wk</span> : null}
          </div>
        </div>
      ) : null}
      {/* Standing on it: floating over it, its foot over the point. */}
      <div className="absolute left-0 -translate-x-1/2" style={{ bottom: up + float }}>
        <Rising>
          {/* Bobbing a little, slowly (see bob.ts) — its reflection with it. */}
          <div className="bob" style={bobPhase(piece.id)}>
            {photo(false)}
          </div>
        </Rising>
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
  /** Its pedestal's width, where a row's too crowded for it to be its own (see PEDESTAL_WIDE). */
  base?: number;
}

/** How far down a reflection reaches under a photo `w` wide: the floor's reach at a photo's full size (see
 * reflection.ts), that much shorter for a smaller one — farther back, or on a narrower screen. */
const reachAt = (w: number) => REFLECTION_REACH_PX * (w / FACE_PX);

/** A number standing on the floor: its foot's screen point (`x` its left end, or with `align` "right", its right),
 * how big it's drawn there and how far down its reflection reaches, its text (a line under it: `sub`) and its look. */
/**
 * The trade calculator's sides standing up off the room's floor, each piece risen up out of it as it's added — each a
 * player's photo, as big as the floor's perspective draws it where it stands, reflected in the floor, and beside it on
 * its inside, standing on the floor in line with it, his projected points for the rest of the season and a week of
 * them under it. Two: what the first gives on
 * the left, the second's on the right, each stacked back up the floor from the screen's side along its grid line, its
 * most valuable at the front, each next one a step further back, its head over the one in front — its players' points
 * along their own grid line just inside. Three or more: a row for each side, as the calculator lists them — the
 * first at the back, the last nearest you — each named at its left: what it gives on the left of its
 * row, most valuable first from its name; what it gets on the right, the most valuable out
 * by the screen's side. `room`: the screen it's on, its horizon `share` of the way down, the floor's front edge at
 * screen y `bottom`.
 */
export function FloorTradeCalc({ calc, room }: { calc: CalcFloor; room: { width: number; height: number; share: number; bottom: number } }) {
  const { width, height, share, bottom } = room;
  const horizon = height * share;
  const full = FACE_PX * Math.min(1, Math.max(FACE_LEAST_SHARE, width / FACE_FULL_WIDTH_PX));
  const front = bottom - UNDER_PX;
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
  const titles: { key: string; title: string; x: number; y: number; align: "left" | "right" }[] = [];
  if (count <= 2) {
    // Each side in a line straight back up the floor from the screen's side, along its grid line toward the horizon's
    // middle: each piece a step further back than the one in front, smaller with the floor's perspective, its head over
    // it — the steps closer together where there'd be too many to fit on the floor.
    const rise = full * FACE_TALL * STEP_UP;
    const most = Math.max(1, ...calc.sides.map((s) => s.pieces.length));
    const step = Math.min(frontD - depthAt(front - rise), most > 1 ? (frontD - backmost) / (most - 1) : Infinity);
    calc.sides.forEach((side, i) => {
      const [across] = floorAt(i === 0 ? EDGE_PX + full / 2 : width - EDGE_PX - full / 2, front, width, height, share);
      byValue(side.pieces).forEach((piece, k) => {
        const d = frontD - k * step;
        const [x, y] = floorPoint(across, d, width, height, share);
        placed.push({ key: piece.id, piece, x, y, width: sizeAt(d) });
      });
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
      // (Each piece's pedestal a little wider than it: room kept between them where there's room.)
      const stepIn = (n: number, room: number) => (n > 1 ? Math.min(w * ROW_STEP, Math.max(0, room - w) / (n - 1)) : 0);
      const giveStep = stepIn(gives.length, middle - left - 6);
      const getStep = stepIn(gets.length, right - middle - 6);
      // Each pedestal as wide as its own (see PEDESTAL_WIDE), or where they're closer than that, a little less than
      // the room between them, so they don't cover each other's points.
      const baseOf = (n: number, step: number) => (n > 1 ? Math.min(w * PEDESTAL_WIDE, step * 0.94) : undefined);
      gives.forEach((piece, k) => {
        const x = left + w / 2 + k * giveStep;
        placed.push({ key: `give-${piece.id}`, piece, x, y, width: w, base: baseOf(gives.length, giveStep) });
      });
      gets.forEach((piece, k) => {
        const x = right - w / 2 - k * getStep;
        placed.push({ key: `get-${piece.id}`, piece, x, y, width: w, base: baseOf(gets.length, getStep) });
      });
      if (gives.length || gets.length) titles.push({ key: String(i), title: side.title, x: EDGE_PX, y: y - 6, align: "left" });
    });
  }

  return (
    // Over the horizon's line (see FloorGrid), as all that stands up out of the floor is.
    <div className="pointer-events-none fixed inset-0 z-[6]" aria-hidden>
      {[...placed]
        // The furthest up the floor drawn first: nearer ones stand in front of them.
        .sort((a, b) => a.y - b.y)
        .map((p) => (
          <div key={p.key} className="absolute left-0 top-0 transition-transform duration-500 ease-out motion-reduce:transition-none" style={{ transform: `translate(${p.x}px, ${p.y}px)` }}>
            <CalcStandee piece={p.piece} x={p.x} width={p.width} base={p.base} room={{ width, height, share, y: p.y }} />
          </div>
        ))}
      {titles.map((t) => (
        <span
          key={t.key}
          className="absolute top-0 flex max-w-[45%] flex-col whitespace-nowrap text-[0.6875rem] font-extrabold uppercase tracking-wide text-ink-secondary [filter:drop-shadow(0_0_2px_var(--page))]"
          style={{ left: t.x, top: t.y, transform: `translateY(-100%) ${t.align === "right" ? "translateX(-100%)" : ""}`, alignItems: t.align === "right" ? "flex-end" : "flex-start" }}
        >
          {t.title ? <span className="max-w-full truncate">{t.title}</span> : null}
        </span>
      ))}
    </div>
  );
}
