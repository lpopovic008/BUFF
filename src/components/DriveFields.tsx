"use client";

import { useEffect, useRef, useState } from "react";
import { barCenter, currentDrive, DriveBar, driveBars } from "@/lib/drive-field";
import { floorDepth, floorPoint, floorScale } from "@/lib/grid-room";
import { nflLogoUrl } from "@/lib/nfl-logos";
import { NFLGame } from "@/lib/nfl-schedule";
import { GamePlay, getGamePlays } from "@/lib/play-by-play";
import { teamGlow } from "@/lib/team-colors";

/** A field's width against its length, end zones and all (53⅓ yards by 120). */
const WIDTH_YARDS = 160 / 3;
/** The widest a drive's bar is (yards), and the least room kept between the bars and the screen's sides (px). */
const BAR_YARDS = 3.2;
const EDGE_PX = 12;
/** How far under the horizon the far end zone's back line lies (px on the screen). */
const BACK_GAP = 6;
/** The yard numbers: how tall (yards) and how far in from the sideline their middles are, as on a field (6 feet tall,
 * their tops 9 yards in). */
const NUMBER_YARDS = 2;
const NUMBER_IN = 8;
/** How often a live game's plays are read again, besides on each new play (ms), and how long a read's kept (s). */
const REFRESH_MS = 20_000;
const FRESH_S = 5;
/** How far apart the games' fields lie, sideline to sideline (yards). */
const FIELD_GAP = 14;
const SPACING = WIDTH_YARDS + FIELD_GAP;
/** A swipe: how far (a share of the spacing) or how fast (yards/ms) to go on to the next game; how long it slides (ms). */
const SWIPE_SHARE = 0.18;
const SWIPE_SPEED = 0.04;
const SLIDE_MS = 260;
/** A sideways scroll (a trackpad's): how far it goes before it's a step to the next game (px). */
const WHEEL_STEP_PX = 60;

/** The mask the floor's grid is left out under the fields by (see FloorGrid's `holes`). */
export const FIELD_HOLES = "drive-field-holes";

/** A scoring play's outline: a neon green, glowing. */
const SCORE_GLOW = "#39ff6a";
/** How far outside its bar a score's ring runs (yards). */
const RING_YARDS = 0.45;
const SCRIMMAGE = "#2f7cf6";
const FIRST_DOWN = "#f5d020";

/** A field's place on the floor: how far back and how big a yard is, and where a spot on it shows on the screen. */
interface FieldFrame {
  width: number;
  yard: number;
  /** How far back a spot `t` yards from the goal line being driven at is (−10 the far end zone's back line, 110 its own). */
  depth: (t: number) => number;
  /** A point: `across` yards from the middle of the field shown (others lie off to its sides), `t` from that goal line. */
  at: (across: number, t: number) => [number, number];
}

/**
 * The floor while games are on: a field each, lying the long way back across it side by side — the one shown in the
 * middle, the end zone the team with the ball is driving at just under the horizon and its own goal line on `foot`
 * (on a phone the tab bar's top, its end zone under the tab bar; wider, the screen's bottom), as wide as a field is for
 * its length; the next games' fields off to its right, their far ends in sight at the floor's top right as the floor
 * narrows away (the ones before, to its left). Swiped (or dragged, or scrolled sideways), the floor slides over to the
 * next. Each field's drive stands on it as bars, side by side across its middle in the order they were run (one bar:
 * in the middle), each from where it was snapped to where it ended: gains in the team's secondary color, losses white.
 * The team with the ball on the field shown at the floor's top left, off the field; tapped, the next game. It stays
 * where it is whatever else is up.
 */
export function DriveFields({
  games,
  width,
  height,
  share,
  foot,
  replay = null,
  onReplayed,
}: {
  /** The games being played (and about to be), in order. */
  games: NFLGame[];
  width: number;
  height: number;
  share: number;
  /** Where the shown field's own goal line lies on the screen (y). */
  foot: number;
  /** A play picked in the Red Zone (each pick its own `key`): its game's field shown — nothing acted out. */
  replay?: { game: NFLGame; key: number } | null;
  /** Told the picked play's been dealt with, with its `key`. */
  onReplayed?: (key: number) => void;
}) {
  // The game shown: the one chosen (a play picked in the Red Zone, swiped to, or "next game"), else the first being
  // played.
  const [chosen, setChosen] = useState<string | null>(null);
  const [pickedKey, setPickedKey] = useState<number | null>(null);
  if (replay && replay.key !== pickedKey) {
    setPickedKey(replay.key);
    setChosen(replay.game.id);
  }
  const done = useRef(onReplayed);
  useEffect(() => {
    done.current = onReplayed;
  }, [onReplayed]);
  const replayKey = replay?.key ?? null;
  useEffect(() => {
    if (replayKey !== null) done.current?.(replayKey);
  }, [replayKey]);
  const live = games.filter((g) => g.state === "in");
  const pool = live.length > 0 ? live : games;
  const found = pool.findIndex((g) => g.id === chosen);
  const index = found >= 0 ? found : 0;
  const game = pool[index] ?? null;

  // The floor slid sideways (yards, the fields moving right as it's positive): with a finger (or the mouse) as it's
  // dragged, then on to the field it's let go nearest.
  const [slide, setSlide] = useState(0);
  const gesture = useRef<HTMLDivElement>(null);
  const state = useRef({ index, count: pool.length, ids: pool.map((g) => g.id) });
  useEffect(() => {
    state.current = { index, count: pool.length, ids: pool.map((g) => g.id) };
  });

  // The field: the far end zone's back line just under the horizon, its own goal line on `foot`.
  const horizon = height * share;
  const far = floorDepth(horizon + BACK_GAP, height, share);
  const yard = (floorDepth(foot, height, share) - far) / 110;
  const depth = (t: number) => far + (t + 10) * yard;
  const frame: FieldFrame = { width, yard, depth, at: (across, t) => floorPoint(across * yard, depth(t), width, height, share) };
  const frameRef = useRef(frame);
  useEffect(() => {
    frameRef.current = frame;
  });

  useEffect(() => {
    const el = gesture.current;
    if (!el) return;
    let anim = 0;
    let wheelSum = 0;
    let wheelAt = 0;
    // (One step a scroll: none more till it's paused.)
    let wheelStepped = false;
    // Slid from `from` to nothing over SLIDE_MS (the field it's going to just shown, its place the middle).
    const settle = (from: number) => {
      cancelAnimationFrame(anim);
      const t0 = performance.now();
      const step = (now: number) => {
        const k = Math.min(1, (now - t0) / SLIDE_MS);
        const eased = 1 - (1 - k) ** 3;
        setSlide(from * (1 - eased));
        if (k < 1) anim = requestAnimationFrame(step);
      };
      anim = requestAnimationFrame(step);
    };
    // On to the game `by` along (1 the next, to the right), sliding there from where the floor stands (`at`, yards).
    const go = (by: number, at: number) => {
      const { index: i, count, ids } = state.current;
      const to = Math.max(0, Math.min(count - 1, i + by));
      if (to !== i) setChosen(ids[to]);
      settle(at + (to - i) * SPACING);
    };
    let drag: { id: number; x0: number; perPx: number; trail: [number, number][]; moved: boolean } | null = null;
    const down = (e: PointerEvent) => {
      if (state.current.count < 2 || e.button > 0) return;
      cancelAnimationFrame(anim);
      const f = frameRef.current;
      // The field under the finger moves with it: a pixel there, so many yards.
      const d = floorDepth(e.clientY, height, share);
      drag = { id: e.pointerId, x0: e.clientX, perPx: 1 / (f.yard * floorScale(Math.max(d, f.depth(-10)))), trail: [[e.timeStamp, 0]], moved: false };
      el.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const { index: i, count } = state.current;
      let y = (e.clientX - drag.x0) * drag.perPx;
      if (Math.abs(y) > 0.5) drag.moved = true;
      // Past the first or the last, it gives only a little.
      if ((i === 0 && y > 0) || (i === count - 1 && y < 0)) y /= 3;
      drag.trail = [...drag.trail.filter(([t]) => e.timeStamp - t < 100), [e.timeStamp, y]];
      setSlide(y);
    };
    const up = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const done = drag;
      drag = null;
      const y = (e.clientX - done.x0) * done.perPx;
      const [t0, y0] = done.trail[0];
      const speed = (y - y0) / Math.max(1, e.timeStamp - t0);
      // Far enough, or flung: on to the next one that way (dragged left, the next to the right).
      const by = y < -SPACING * SWIPE_SHARE || speed < -SWIPE_SPEED ? 1 : y > SPACING * SWIPE_SHARE || speed > SWIPE_SPEED ? -1 : 0;
      go(by, y);
    };
    const wheel = (e: WheelEvent) => {
      if (state.current.count < 2 || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      if (e.timeStamp - wheelAt > 300) {
        wheelSum = 0;
        wheelStepped = false;
      }
      wheelAt = e.timeStamp;
      wheelSum += e.deltaX;
      if (wheelStepped || Math.abs(wheelSum) < WHEEL_STEP_PX) return;
      wheelStepped = true;
      go(wheelSum > 0 ? 1 : -1, 0);
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      cancelAnimationFrame(anim);
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("wheel", wheel);
    };
  }, [height, share]);

  if (!game) return null;
  // The fields with some of them on the screen: as far out as the floor's in sight at its back, where it's widest.
  const reach = width / (yard * floorScale(depth(-10))) / 2 + WIDTH_YARDS;
  const shown = pool.map((g, i) => ({ g, offset: (i - index) * SPACING + slide })).filter(({ offset }) => Math.abs(offset) < reach);
  const shownTeam = game.live?.possession ?? null;
  const next = () => {
    if (pool.length < 2) return;
    const to = (index + 1) % pool.length;
    setChosen(pool[to].id);
    setSlide(0);
  };

  return (
    <>
      <svg aria-hidden className="pointer-events-none fixed left-0 top-0 z-[4]" width={width} height={height}>
        <defs>
          <filter id="drive-score-glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="2" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        {/* The grid on the floor round the fields, none on them. */}
        <mask id={FIELD_HOLES} maskUnits="userSpaceOnUse" x={0} y={0} width={width} height={height}>
          <rect x={0} y={0} width={width} height={height} fill="white" />
          {shown.map(({ g, offset }) => {
            const half = WIDTH_YARDS / 2;
            const corners = [frame.at(offset - half, -10), frame.at(offset + half, -10), frame.at(offset + half, 110), frame.at(offset - half, 110)];
            return <polygon key={g.id} points={corners.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ")} fill="black" />;
          })}
        </mask>
        {shown.map(({ g, offset }) => (
          <Field key={g.id} game={g} frame={frame} offset={offset} />
        ))}
      </svg>
      {/* Swiped across (or dragged, or scrolled sideways), from the horizon down: the next game's field. */}
      {pool.length > 1 ? (
        <div ref={gesture} aria-hidden className="fixed inset-x-0 z-[4] touch-none" style={{ top: horizon, height: Math.max(0, foot - horizon) }} />
      ) : (
        <div ref={gesture} aria-hidden className="hidden" />
      )}
      {/* Who has the ball, at the floor's top left, off the field; tapped, the next game on. */}
      <ShownTeam game={game} team={shownTeam} many={pool.length > 1} top={horizon + 8} onNext={next} />
    </>
  );
}

/** Who has the ball on the field shown — or with no one yet, the game — at the floor's top left; tapped, the next game. */
function ShownTeam({ game, team, many, top, onNext }: { game: NFLGame; team: string | null; many: boolean; top: number; onNext: () => void }) {
  const plays = useGamePlaysOf(game);
  const driving = currentDrive(plays, team).team ?? team;
  return (
    <button
      type="button"
      disabled={!many}
      aria-label={many ? "Next game" : undefined}
      onClick={onNext}
      className="fixed left-4 z-[5] flex items-center gap-1.5 text-left"
      style={{ top }}
    >
      {driving ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- a local SVG */}
          <img src={nflLogoUrl(driving)} alt="" width={22} height={22} className="h-[22px] w-[22px] object-contain" />
          <span className="text-xs font-extrabold tracking-wide text-ink-primary">{driving}</span>
        </>
      ) : (
        <span className="text-[0.6875rem] font-bold tracking-wide text-ink-secondary">
          {game.awayTeam} @ {game.homeTeam}
        </span>
      )}
      {many ? <span className="text-[0.5625rem] font-bold text-ink-muted">›</span> : null}
    </button>
  );
}

/** A game's field, `offset` yards to the side of the middle, with its drive on it (see DriveFields). */
function Field({ game, frame, offset }: { game: NFLGame; frame: FieldFrame; offset: number }) {
  const plays = useGamePlaysOf(game);
  const { width, yard, depth } = frame;
  const at = (across: number, t: number) => frame.at(across + offset, t);
  const possession = game.live?.possession ?? null;
  const drive = currentDrive(plays, possession);
  const team = drive.team ?? possession;
  const bars = driveBars(drive.plays);

  const quad = (a0: number, a1: number, t0: number, t1: number) =>
    [at(a0, t0), at(a1, t0), at(a1, t1), at(a0, t1)].map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const half = WIDTH_YARDS / 2;
  const line = (t: number, stroke: string, w: number, key: string | number, opacity = 1) => {
    const [a, b] = [at(-half, t), at(half, t)];
    return <line key={key} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={stroke} strokeWidth={w} opacity={opacity} />;
  };

  const los = game.state === "in" ? game.live?.yardsToEndzone : undefined;
  const toGo = distanceOf(game.live?.downDistance ?? null);
  // The bars as wide as they can be (BAR_YARDS at most) with every one between the yard numbers and, on the field in
  // the middle, on the screen, the nearer ends (where the field's widest on the screen) kept inside its edges —
  // narrower, the more there are.
  const inside = half - NUMBER_IN - NUMBER_YARDS / 2 - 0.75;
  const edge = (t: number) => Math.min(inside, (width / 2 - EDGE_PX) / (yard * floorScale(depth(t))));
  const w = bars.reduce((most, bar, i) => {
    const k = Math.abs(i - (bars.length - 1) / 2);
    return Math.min(most, edge(Math.max(bar.from, bar.to) + 0.6) / (k * 1.25 + 0.5));
  }, BAR_YARDS);

  // Every ten yards a line across (the goal lines drawn on their own).
  const yardLines = Array.from({ length: 9 }, (_, i) => (i + 1) * 10).map((t) => line(t, "var(--ink-muted)", 1, `y${t}`, 0.55));
  // The 50 and each 20 numbered as a field's painted: white, lying on the grass, their feet toward the sideline (so
  // each side reads facing in from its sideline), the yard line running between the two digits, an arrow by the 20s
  // pointing to the nearer goal line. Each laid on the field as it lies where it is (its local perspective).
  const numbers = [20, 50, 80].flatMap((t) =>
    ([-1, 1] as const).map((side) => {
      const across = side * (half - NUMBER_IN);
      const [ox, oy] = at(across, t);
      const [ax, ay] = at(across + 1, t);
      const [fx, fy] = at(across, t - 1);
      // A yard across (toward the right sideline), and a yard back (toward the far goal line), on the screen.
      const u = [ax - ox, ay - oy];
      const v = [fx - ox, fy - oy];
      // The digits' reading way and their down way: on the left, read toward you, feet to the left sideline; on the
      // right, read away, feet to the right.
      const read = side < 0 ? [-v[0], -v[1]] : v;
      const down = side < 0 ? [-u[0], -u[1]] : u;
      const digits = String(t === 80 ? 20 : t);
      // The arrow toward the nearer goal line (none at the 50), in the digits' reading way: −1 before them, 1 after.
      const toward = t === 50 ? 0 : (t < 50 ? -1 : 1) * (side < 0 ? 1 : -1);
      return (
        <g key={`${t}${side}`} transform={`matrix(${read[0]} ${read[1]} ${down[0]} ${down[1]} ${ox} ${oy})`} fill="#fff" fillOpacity={0.8}>
          <text x={-0.25} y={NUMBER_YARDS / 2} textAnchor="end" fontSize={NUMBER_YARDS / 0.72} fontWeight={800}>
            {digits[0]}
          </text>
          <text x={0.25} y={NUMBER_YARDS / 2} textAnchor="start" fontSize={NUMBER_YARDS / 0.72} fontWeight={800}>
            {digits[1]}
          </text>
          {toward !== 0 ? (
            <polygon points={toward < 0 ? "-2.3,-0.95 -3,-0.6 -2.3,-0.25" : "2.3,-0.95 3,-0.6 2.3,-0.25"} />
          ) : null}
        </g>
      );
    })
  );

  return (
    <g>
      {/* The grass between the goal lines; the end zones the floor's own color. */}
      <polygon points={quad(-half, half, 0, 100)} fill="rgba(46,140,70,0.10)" />
      <polygon points={quad(-half, half, -10, 110)} fill="none" stroke="var(--ink-secondary)" strokeWidth={1} />
      {line(0, "var(--ink-primary)", 1.5, "goal")}
      {line(100, "var(--ink-primary)", 1.5, "ownGoal")}
      {yardLines}
      {numbers}
      {/* The drive: a bar a play, across the middle, in order. */}
      {bars.map((bar, i) => (
        <Bar key={bar.id} bar={bar} across={barCenter(i, bars.length, w)} w={w} quad={quad} team={team} />
      ))}
      {/* Where the next play's snapped from, and the line to gain. */}
      {los !== undefined ? line(los, SCRIMMAGE, 0.75, "los") : null}
      {los !== undefined && toGo !== null && los - toGo > 0 ? line(los - toGo, FIRST_DOWN, 0.75, "togo") : null}
    </g>
  );
}

/**
 * A play's bar: from where it was snapped to where it ended, lying on the field — a lit wire round a faint glass of its
 * color, glowing: a gain in the team's color (its secondary, or its main one where that's black, white or grey — see
 * teamGlow), a loss (or no gain) white; a score ringed in glowing green, a turnover's wire red; a penalty only
 * outlined, dashed.
 */
function Bar({
  bar,
  across,
  w,
  quad,
  team,
}: {
  bar: DriveBar;
  /** Where it is across the field (yards from the middle), and how wide. */
  across: number;
  w: number;
  quad: (a0: number, a1: number, t0: number, t1: number) => string;
  /** The team with the ball. */
  team: string | null;
}) {
  const color = bar.yards > 0 ? (teamGlow(team) ?? "var(--ink-primary)") : "#fff";
  // No gain (an incomplete pass): a short stub, so it's seen.
  const [t0, t1] = bar.from === bar.to ? [bar.from + 0.6, bar.from - 0.6] : [bar.from, bar.to];
  const points = quad(across - w / 2, across + w / 2, t0, t1);
  const hollow = bar.kind === "penalty" || bar.from === bar.to;
  return (
    <>
      <polygon
        points={points}
        fill={hollow ? "none" : color}
        fillOpacity={0.16}
        stroke={bar.turnover ? "#e5484d" : color}
        strokeWidth={1.5}
        strokeLinejoin="round"
        strokeDasharray={bar.kind === "penalty" ? "3 2" : undefined}
        filter="url(#drive-score-glow)"
      />
      {/* A score: the green ring just outside it, round it. */}
      {bar.scoring ? (
        <polygon
          points={quad(across - w / 2 - RING_YARDS, across + w / 2 + RING_YARDS, Math.max(t0, t1) + RING_YARDS, Math.min(t0, t1) - RING_YARDS)}
          fill="none"
          stroke={SCORE_GLOW}
          strokeWidth={1.5}
          strokeLinejoin="round"
          filter="url(#drive-score-glow)"
        />
      ) : null}
    </>
  );
}

/** The yards to go in a down and distance ("2nd & 6 at BUF 23": 6) — null for "& Goal", or none given. */
function distanceOf(downDistance: string | null): number | null {
  const m = /&\s*(\d+)/.exec(downDistance ?? "");
  return m ? Number(m[1]) : null;
}

/** A game's plays, read again on each new play (and every so often while it's on). */
function useGamePlaysOf(game: NFLGame | null): GamePlay[] {
  const [got, setGot] = useState<{ id: string; plays: GamePlay[] } | null>(null);
  const id = game?.id ?? null;
  const lastPlay = game?.live?.lastPlay?.id ?? null;
  const on = game?.state === "in";
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    const read = () =>
      void getGamePlays(id, FRESH_S).then((plays) => {
        if (!cancelled && plays) setGot({ id, plays });
      });
    read();
    const timer = on ? window.setInterval(read, REFRESH_MS) : 0;
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [id, lastPlay, on]);
  return got && got.id === id ? got.plays : [];
}
