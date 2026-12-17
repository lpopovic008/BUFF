"use client";

import { PickFigure } from "@/components/ui/Icon";
import { HoloPick } from "@/components/HoloPick";
import { Crown } from "@/components/Crown";
import { BlurredReflection } from "@/components/ReflectionBlur";
import { createContext, useEffect, useState } from "react";
import { FACE_PX, PHOTO_FADE } from "@/components/FloorTradeMove";
import { REFLECTION_REACH_PX, reflectionFade } from "@/lib/reflection";
import { floorAt, floorDepth, floorPoint, floorScale } from "@/lib/grid-room";
import { playerHeadshotUrl, playerPhotoUrl } from "@/lib/sleeper";
import { teamSecondary } from "@/lib/team-colors";

/** A piece in the trade calculator, as the floor stands it up: a player (his photo), or a pick. */
export interface CalcPiece {
  id: string;
  /** The player's own id (a pick has none). */
  playerId?: string;
  label: string;
  /** A player's position, or "PICK". */
  position: string;
  /** A player's NFL team (its secondary color his value bar's). */
  team?: string | null;
  value: number | null;
}

/** What the trade calculator has in it (see TradeCalculator): what each side gives, and how it comes out. */
export interface CalcFloor {
  /** Each side: its name, its circle (its team's logo, else a letter), what it gives — and, among three or more, what
   * it gets. (Their projected points are the calculator's own, in its value bars.) */
  sides: { title: string; badge: { letter: string; logo: string | null }; pieces: CalcPiece[]; gets?: CalcPiece[]; crowned?: boolean }[];
  /** A Commish Pro member's: the crown in the neon (else the cyan). */
  neon?: boolean;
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
/** Three or more: the back row's foot no further back than this share of the way from the horizon to the front. */
const BACK_ROW = 0.3;
/** Three or more: how far back up the floor each row stands from the one in front — so far that its foot shows this
 * share of the front row's height above that row's, its faces showing over it. */
const ROW_STEP_UP = 0.75;
/** Room kept between a photo and the screen's side, and under the front pieces (px). */
const EDGE_PX = 8;
const UNDER_PX = 50;
/** Three or more: how far apart across a row's pieces stand (a share of their width). */
const ROW_STEP = 0.78;
/** Two sides: each piece's value bar (see ValueBar) — out from its inner shoulder, this share of its photo's width out
 * from its middle, at nothing; as far as this short of the screen's middle (px, at the front), for the most valuable
 * piece in the trade; as tall as this share of its photo. */
const SHOULDER = 0.34;
const BAR_MIDDLE_GAP_PX = 12;
const BAR_TALL = 0.4;
/** A value bar with no team to color it (a pick's). */
const BAR_NEUTRAL = "#22d3ee";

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

/**
 * A piece on the floor as a player stands on his card: his photo, no frame round it, its edges faded away — a pick,
 * projected (see HoloPick) — standing on the floor, and reflected in the floor under it, as far down as every
 * reflection (see reflection.ts), at its size.
 */
function CalcFace({ piece, width }: { piece: CalcPiece; width: number }) {
  // The full-size photo, then the thumbnail, then none.
  const [tries, setTries] = useState(0);
  const height = width * FACE_TALL;
  const pick = piece.position === "PICK";
  const photo = (reflected: boolean) => (
    <div className="relative" style={{ width, height }} aria-hidden={reflected || undefined}>
      {pick ? (
        <HoloPick width={width} height={height} />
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
  return (
    <>
      {/* Standing on the floor: its foot at the point, everything above it. */}
      <div className="absolute bottom-0 left-0 -translate-x-1/2">
        <Rising>{photo(false)}</Rising>
      </div>
      {/* Its reflection: the same turned over about its foot, as far under the floor, fading away from it. */}
      <div className="absolute bottom-0 left-0 -translate-x-1/2 scale-y-[-1]" style={{ transformOrigin: "bottom center" }}>
        <div style={{ maskImage: reflectionFade(reachAt(width)), WebkitMaskImage: reflectionFade(reachAt(width)) }}>
          <BlurredReflection reach={reachAt(width)}>{photo(true)}</BlurredReflection>
        </div>
      </div>
    </>
  );
}

/**
 * A piece's value, a bar of light standing on the floor behind it, in its team's secondary color: from its photo's
 * outer edge — the same for every piece — in past its inner shoulder, as far as its value reaches (see FloorTradeCalc),
 * reflected in the floor under it. `left` and `width` against the piece's foot (px).
 */
function ValueBar({ left, width, height, color }: { left: number; width: number; height: number; color: string }) {
  const reach = Math.min(height, reachAt(height / (BAR_TALL * FACE_TALL)));
  const bar = (reflected: boolean) => (
    <div
      aria-hidden={reflected || undefined}
      className="rounded-[2px] border-[1.5px] transition-[width] duration-500 ease-out motion-reduce:transition-none"
      style={{
        width,
        height,
        borderColor: color,
        background: `linear-gradient(to top, color-mix(in srgb, ${color} 34%, transparent), color-mix(in srgb, ${color} 10%, transparent))`,
        boxShadow: `0 0 10px color-mix(in srgb, ${color} 70%, transparent), inset 0 0 8px color-mix(in srgb, ${color} 45%, transparent)`,
      }}
    />
  );
  return (
    <>
      <div className="absolute bottom-0" style={{ left }}>
        <Rising>{bar(false)}</Rising>
      </div>
      <div className="absolute bottom-0 scale-y-[-1]" style={{ left, transformOrigin: "bottom center" }}>
        <div style={{ maskImage: reflectionFade(reach), WebkitMaskImage: reflectionFade(reach) }}>{bar(true)}</div>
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
  /** Two sides: its value bar (see ValueBar). */
  bar?: { left: number; width: number; height: number; color: string };
}

/** How far down a reflection reaches under a photo `w` wide: the floor's reach at a photo's full size (see
 * reflection.ts), that much shorter for a smaller one — farther back, or on a narrower screen. */
const reachAt = (w: number) => REFLECTION_REACH_PX * (w / FACE_PX);

/** Three or more: each row's team circle, in its middle, this big against the row's photos (within these sizes, px). */
const BADGE_SHARE = 0.42;
const BADGE_LEAST_PX = 22;
const BADGE_MOST_PX = 60;

/**
 * A team's circle standing on the floor in the middle of its row (among three or more), as the calculator shows it:
 * its team's logo, or a letter — its foot at the point, risen up out of the floor as it comes, reflected under it.
 */
function FloorBadge({ badge, size, crowned, neon }: { badge: { letter: string; logo: string | null }; size: number; crowned: boolean; neon: boolean }) {
  const [failed, setFailed] = useState<string | null>(null);
  const logo = badge.logo && failed !== badge.logo ? badge.logo : null;
  const reach = reachAt(size * 2);
  // Its crown, as the calculator's circle wears it (see TradeCalculator's TeamCircle), at its size: 40 of its 48 wide,
  // its top 24.5 of them over the circle's, tipped round the circle's middle.
  const k = size / 48;
  const crown = crowned ? (
    <span
      className="pointer-events-none absolute left-1/2 block -rotate-[10deg]"
      style={{ top: -24.5 * k, width: 40 * k, height: 34.1 * k, marginLeft: -20 * k, transformOrigin: `${20 * k}px ${48.5 * k}px` }}
    >
      <Crown neon={neon} className="block h-full w-full" />
    </span>
  ) : null;
  const circle = (reflected: boolean) => (
    <span className="relative block" style={{ width: size, height: size }} aria-hidden={reflected || undefined}>
    <span
      className="flex h-full w-full items-center justify-center overflow-hidden rounded-full border-[1.5px] border-ink-primary bg-page"
    >
      {logo ? (
        // eslint-disable-next-line @next/next/no-img-element -- a remote Sleeper avatar on a static export
        <img src={logo} alt="" className="h-full w-full object-cover" onError={() => setFailed(logo)} />
      ) : (
        <span className="font-extrabold uppercase leading-none text-ink-primary" style={{ fontSize: size * 0.42 }}>
          {badge.letter}
        </span>
      )}
    </span>
    {crown}
    </span>
  );
  return (
    <>
      <div className="absolute bottom-0 left-0 -translate-x-1/2">
        <Rising>{circle(false)}</Rising>
      </div>
      <div className="absolute bottom-0 left-0 -translate-x-1/2 scale-y-[-1]" style={{ transformOrigin: "bottom center" }}>
        <div style={{ maskImage: reflectionFade(reach), WebkitMaskImage: reflectionFade(reach) }}>
          <BlurredReflection reach={reach}>{circle(true)}</BlurredReflection>
        </div>
      </div>
    </>
  );
}

/**
 * The trade calculator's sides standing up off the room's floor, each piece risen up out of it as it's added — each a
 * player's photo (a pick, projected), as big as the floor's perspective draws it where it stands, reflected in the
 * floor. Two: what the first gives on the left, the second's on the right, each stacked back up the floor from the
 * screen's side along its grid line, its most valuable at the front, each next one a step further back, its head over
 * the one in front. Three or more: a row for each side, as the calculator lists them — the first at the back, the last
 * nearest you — its team's circle in the middle, what it gives out to the left of it and what it gets out to the right,
 * the most valuable of each out by the screen's side. `room`: the screen it's on, its horizon `share` of the way down,
 * the floor's front edge at screen y `bottom`.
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
  const badges: { key: string; badge: CalcFloor["sides"][number]["badge"]; x: number; y: number; size: number; crowned: boolean }[] = [];
  // Among three or more: over each half of the floor, at its back, what that half is — sent, and received.
  let titled = false;
  if (count <= 2) {
    // Each side in a line straight back up the floor from the screen's side, along its grid line toward the horizon's
    // middle: each piece a step further back than the one in front, smaller with the floor's perspective, its head over
    // it — the steps closer together where there'd be too many to fit on the floor.
    const rise = full * FACE_TALL * STEP_UP;
    const most = Math.max(1, ...calc.sides.map((s) => s.pieces.length));
    const step = Math.min(frontD - depthAt(front - rise), most > 1 ? (frontD - backmost) / (most - 1) : Infinity);
    // Each piece's value bar, measured across the floor, so the floor's perspective draws it as it does the piece: out
    // from its inner shoulder, nothing at no value; the trade's most valuable piece — on either side — out to just
    // short of the screen's middle from the front piece's shoulder, and every other as far as its value is of that one.
    // (A photo is as wide across the floor wherever it stands: the perspective draws it smaller just as it does the floor.)
    const frontScale = floorScale(frontD);
    const half = full / 2 / frontScale;
    const shoulder = (SHOULDER * full) / frontScale;
    const [leftAcross] = floorAt(EDGE_PX + full / 2, front, width, height, share);
    const longest = Math.max(0, -BAR_MIDDLE_GAP_PX / frontScale - (leftAcross + shoulder));
    const top = Math.max(0, ...calc.sides.flatMap((s) => s.pieces.map((p) => p.value ?? 0)));
    calc.sides.forEach((side, i) => {
      const [across] = floorAt(i === 0 ? EDGE_PX + full / 2 : width - EDGE_PX - full / 2, front, width, height, share);
      // Inward: toward the screen's middle.
      const inward = i === 0 ? 1 : -1;
      byValue(side.pieces).forEach((piece, k) => {
        const d = frontD - k * step;
        const [x, y] = floorPoint(across, d, width, height, share);
        const w = sizeAt(d);
        const worth = top > 0 ? Math.max(0, piece.value ?? 0) / top : 0;
        const [outer] = floorPoint(across - inward * half, d, width, height, share);
        const [end] = floorPoint(across + inward * (shoulder + worth * longest), d, width, height, share);
        const color = teamSecondary(piece.team) ?? BAR_NEUTRAL;
        const bar = { left: Math.min(outer, end) - x, width: Math.abs(end - outer), height: w * FACE_TALL * BAR_TALL, color };
        placed.push({ key: piece.id, piece, x, y, width: w, bar });
      });
    });
  } else {
    // A row for each side, the first at the back: the last at the floor's front, each row behind it far enough back that
    // its faces show over the row in front (see ROW_STEP_UP), every row drawn as big as the floor's perspective draws it
    // where it stands — all of them made smaller together, never one alone, where they'd otherwise run back past the
    // back row's furthest (see BACK_ROW), so they stay in proportion with each other and with the floor.
    const backmostY = horizon + (front - horizon) * BACK_ROW;
    const rowsAt = (k: number) => {
      const rows: { y: number; w: number }[] = [];
      let y = front;
      for (let i = count - 1; i >= 0; i--) {
        const w = sizeAt(depthAt(y)) * k;
        rows[i] = { y, w };
        y -= w * FACE_TALL * ROW_STEP_UP;
      }
      return rows;
    };
    let k = 1;
    if (rowsAt(1)[0].y < backmostY) {
      // (Smaller all together, the rows nearer each other: as big as still keeps the back row at or before its furthest.)
      let [lo, hi] = [0, 1];
      for (let n = 0; n < 24; n++) {
        const mid = (lo + hi) / 2;
        if (rowsAt(mid)[0].y >= backmostY) lo = mid;
        else hi = mid;
      }
      k = lo;
    }
    const rows = rowsAt(k);
    calc.sides.forEach((side, i) => {
      const { y, w } = rows[i];
      // Its team's circle in the middle of its row; what it gives out to its left and what it gets out to its right,
      // each starting next to the circle, the most valuable nearest it — each half as far apart as fits out to the
      // screen's side. (The outermost drawn first, so the nearer the circle the more in front.)
      const gives = byValue(side.pieces);
      const gets = byValue(side.gets ?? []);
      const size = Math.min(BADGE_MOST_PX, Math.max(BADGE_LEAST_PX, w * BADGE_SHARE));
      const middle = width / 2;
      const near = size / 2 + 8 + w / 2;
      const room = middle - size / 2 - 8 - EDGE_PX;
      const stepIn = (n: number) => (n > 1 ? Math.min(w * ROW_STEP, Math.max(0, room - w) / (n - 1)) : 0);
      const [giveStep, getStep] = [stepIn(gives.length), stepIn(gets.length)];
      [...gives.entries()].reverse().forEach(([k, piece]) => {
        placed.push({ key: `give-${piece.id}`, piece, x: middle - near - k * giveStep, y, width: w });
      });
      [...gets.entries()].reverse().forEach(([k, piece]) => {
        placed.push({ key: `get-${piece.id}`, piece, x: middle + near + k * getStep, y, width: w });
      });
      badges.push({ key: `badge-${i}`, badge: side.badge, x: middle, y, size, crowned: !!side.crowned });
      titled = true;
    });
  }

  return (
    // Over the horizon's line (see FloorGrid), as all that stands up out of the floor is.
    <div className="pointer-events-none fixed inset-0 z-[6]" aria-hidden>
      {[...placed.map((p) => ({ key: p.key, y: p.y, x: p.x, face: p, badge: null })), ...badges.map((b) => ({ key: b.key, y: b.y, x: b.x, face: null, badge: b }))]
        // The furthest up the floor drawn first: nearer ones stand in front of them.
        .sort((a, b) => a.y - b.y)
        .map(({ key, x, y, face, badge }) => (
          <div key={key} className="absolute left-0 top-0 transition-transform duration-500 ease-out motion-reduce:transition-none" style={{ transform: `translate(${x}px, ${y}px)` }}>
            {face?.bar ? <ValueBar {...face.bar} /> : null}
            {face ? <CalcFace piece={face.piece} width={face.width} /> : <FloorBadge badge={badge!.badge} size={badge!.size} crowned={badge!.crowned} neon={!!calc.neon} />}
          </div>
        ))}
      {titled
        ? (["Sends", "Receives"] as const).map((title, k) => (
            <span
              key={title}
              className="absolute -translate-x-1/2 text-[0.6875rem] font-extrabold uppercase tracking-[0.2em] text-ink-secondary [filter:drop-shadow(0_0_2px_var(--page))]"
              style={{ left: width * (k === 0 ? 0.25 : 0.75), top: horizon + 6 }}
            >
              {title}
            </span>
          ))
        : null}
    </div>
  );
}
