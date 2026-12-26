"use client";

import { useEffect, useRef, useState } from "react";
import { barCenter, currentDrive, DriveBar, driveBars } from "@/lib/drive-field";
import { withScoreboardPlay } from "@/hooks/useRedZoneFeed";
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
/** How far a finger moves before it's a drag (px), and how soon a second tap makes a double tap (ms) — and how near. */
const DRAG_PX = 6;
const DOUBLE_TAP_MS = 320;
const DOUBLE_TAP_PX = 30;

/** The mask the floor's grid is left out under the fields by (see FloorGrid's `holes`). */
export const FIELD_HOLES = "drive-field-holes";

/** A scoring play's outline: a neon green, glowing. */
const SCORE_GLOW = "#39ff6a";
/** How far outside its bar a score's ring runs (yards). */
const RING_YARDS = 0.45;
const SCRIMMAGE = "#2f7cf6";
const FIRST_DOWN = "#f5d020";
/** The lines on the field: razor thin (px); its outline a touch more, as wide as OUTLINE_YARDS are where it lies. */
const HAIRLINE = 0.5;
const OUTLINE_YARDS = 0.12;
/** Under a play's wire: a touchdown's green, a flag's yellow, a loss's red. */
const TD_GREEN = "#39ff6a";
const FLAG_YELLOW = "#f5d020";
const LOSS_RED = "#e5484d";

/** A field's place on the floor: where a spot on it shows on the screen, and the yards of it in sight. */
interface FieldFrame {
  width: number;
  yard: number;
  /** How far back a spot `t` yards from the goal line being driven at is (−10 the far end zone's back line, 110 its own). */
  depth: (t: number) => number;
  /** A point: `across` yards from the field's own middle, `t` from that goal line. */
  at: (across: number, t: number) => [number, number];
  /** The nearest spot on it still on the screen, give or take (t; 110 when all of it is). */
  near: number;
}

/** A game on the floor: its drive as bars, the team with the ball, the line of scrimmage, and where it's followed to. */
interface GameView {
  game: NFLGame;
  team: string | null;
  bars: DriveBar[];
  los: number | undefined;
  /** How far the field's brought toward you (yards): following its drive, and at most. */
  follow: number;
  most: number;
}

/**
 * The floor while games are on: a field each, lying the long way back across it side by side — the one shown in the
 * middle, as wide as a field is for its length, its end zone the team with the ball is driving at just under the
 * horizon and its own goal line on `foot` (on a phone the tab bar's top, its end zone under the tab bar; wider, the
 * screen's bottom) when it's all in sight; the next games' fields off to its right, their far ends in sight at the
 * floor's top right as the floor narrows away (the ones before, to its left). Swiped across (or dragged, or scrolled
 * sideways), the floor slides over to the next. Each field's brought toward you to follow its drive — the latest play
 * starting where its own goal line lies when it's all in sight, the rest of the field going under the bottom of the
 * screen — and the one shown can be dragged (or scrolled) back and forth: back no further than all of it in sight,
 * forward till the line of scrimmage is where its own goal line lies then. Double-tapped, back to following its drive.
 * Each field's drive stands on it as bars, side by side across its middle in the order they were run (one bar: in the
 * middle), each from where it was snapped to what it came to (see Bar). The team with the ball on the field shown at
 * the floor's top left, off the field; tapped, the next game.
 */
export function DriveFields({
  games,
  width,
  height,
  share,
  foot,
  replay = null,
  onReplayed,
  onBarPick,
}: {
  /** The games being played (and about to be), in order. */
  games: NFLGame[];
  width: number;
  height: number;
  share: number;
  /** A play's bar tapped: that play (to be shown in the Red Zone); the floor tapped anywhere else, none. */
  onBarPick?: (pick: { gameId: string; playId: string } | null) => void;
  /** Where the shown field's own goal line lies on the screen (y), all of it in sight. */
  foot: number;
  /** A play picked in the Red Zone (each pick its own `key`): its game's field shown — nothing acted out. */
  replay?: { game: NFLGame; key: number } | null;
  /** Told the picked play's been dealt with, with its `key`. */
  onReplayed?: (key: number) => void;
}) {
  // The game shown: the one chosen (a play picked in the Red Zone, swiped to, or "next game"), else the first being
  // played. Dragged back or forth, where it's been dragged to (yards toward you) — till it's double-tapped, or another's
  // shown.
  const [chosen, setChosen] = useState<string | null>(null);
  const [manual, setManual] = useState<{ id: string; toward: number } | null>(null);
  const [pickedKey, setPickedKey] = useState<number | null>(null);
  if (replay && replay.key !== pickedKey) {
    setPickedKey(replay.key);
    setChosen(replay.game.id);
    setManual(null);
  }
  const done = useRef(onReplayed);
  const picked = useRef(onBarPick);
  useEffect(() => {
    done.current = onReplayed;
    picked.current = onBarPick;
  }, [onReplayed, onBarPick]);
  const replayKey = replay?.key ?? null;
  useEffect(() => {
    if (replayKey !== null) done.current?.(replayKey);
  }, [replayKey]);
  const live = games.filter((g) => g.state === "in");
  const pool = live.length > 0 ? live : games;
  const found = pool.findIndex((g) => g.id === chosen);
  const index = found >= 0 ? found : 0;
  const playsById = useGamesPlays(pool);

  // The fields: the far end zone's back line just under the horizon and the own goal line on `foot`, all in sight.
  const horizon = height * share;
  const far = floorDepth(horizon + BACK_GAP, height, share);
  const yard = (floorDepth(foot, height, share) - far) / 110;
  const bottom = floorDepth(height, height, share);

  // Each game's drive — the scoreboard's latest play on the end the moment it's in, as the Red Zone has it — and where
  // its field's followed to: its latest play starting at its own goal line's place (the line of scrimmage, with none),
  // as far as the line of scrimmage there at most, all of it in sight at least.
  const views: GameView[] = pool.map((game) => {
    const plays = withScoreboardPlay(game, playsById[game.id] ?? []);
    const possession = game.live?.possession ?? null;
    const drive = currentDrive(plays, possession);
    const team = drive.team ?? possession;
    const los = game.state === "in" && (!possession || possession === team) ? game.live?.yardsToEndzone : undefined;
    const bars = driveBars(drive.plays, los);
    const last = bars[bars.length - 1];
    const lineNow = los ?? last?.to;
    const most = lineNow === undefined ? 0 : Math.max(0, 100 - lineNow);
    const anchor = last?.from ?? lineNow;
    const follow = anchor === undefined ? 0 : Math.max(0, Math.min(most, 100 - anchor));
    return { game, team, bars, los, follow, most };
  });
  const view = views[index] ?? null;
  const towardOf = (v: GameView) => (manual && manual.id === v.game.id ? Math.max(0, Math.min(v.most, manual.toward)) : v.follow);
  const frameOf = (v: GameView, offset: number): FieldFrame => {
    const toward = towardOf(v);
    const depth = (t: number) => far + (t + 10 + toward) * yard;
    return {
      width,
      yard,
      depth,
      at: (across, t) => floorPoint((across + offset) * yard, depth(t), width, height, share),
      near: Math.min(110, (bottom - far) / yard - 10 - toward + 3),
    };
  };

  // The floor slid sideways (yards, the fields moving right as it's positive): with a finger (or the mouse) as it's
  // dragged, then on to the field it's let go nearest.
  const [slide, setSlide] = useState(0);
  const gesture = useRef<HTMLDivElement>(null);
  const state = useRef({ index, count: pool.length, ids: pool.map((g) => g.id), toward: 0, most: 0, far, yard });
  useEffect(() => {
    state.current = { index, count: pool.length, ids: pool.map((g) => g.id), toward: view ? towardOf(view) : 0, most: view?.most ?? 0, far, yard };
  });

  useEffect(() => {
    const el = gesture.current;
    if (!el) return;
    let anim = 0;
    let wheelSum = 0;
    let wheelAt = 0;
    // (One step a scroll: none more till it's paused.)
    let wheelStepped = false;
    let lastTap: { at: number; x: number; y: number } | null = null;
    const depthAt = (y: number) => floorDepth(Math.max(y, height * share + 1), height, share);
    // Brought toward you (or back): within its limits, held there till it's double-tapped.
    const bring = (toward: number) => {
      const { ids, index: i, most } = state.current;
      setManual({ id: ids[i], toward: Math.max(0, Math.min(most, toward)) });
    };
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
      if (to !== i) {
        setChosen(ids[to]);
        setManual(null);
      }
      settle(at + (to - i) * SPACING);
    };
    let drag: {
      id: number;
      x0: number;
      y0: number;
      axis: "across" | "back" | null;
      perPx: number;
      toward0: number;
      trail: [number, number][];
      /** The play whose bar it started on ("game|play"), if one. */
      bar: string | null;
    } | null = null;
    const down = (e: PointerEvent) => {
      if (e.button > 0) return;
      cancelAnimationFrame(anim);
      const { yard: yd, far: back } = state.current;
      // The field under the finger moves with it: a pixel across there, so many yards.
      drag = {
        id: e.pointerId,
        x0: e.clientX,
        y0: e.clientY,
        axis: null,
        perPx: 1 / (yd * floorScale(Math.max(depthAt(e.clientY), back))),
        toward0: state.current.toward,
        trail: [[e.timeStamp, 0]],
        bar: e.target instanceof Element ? (e.target.closest("[data-bar]")?.getAttribute("data-bar") ?? null) : null,
      };
      el.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x0;
      const dy = e.clientY - drag.y0;
      if (!drag.axis) {
        if (Math.hypot(dx, dy) < DRAG_PX) return;
        drag.axis = Math.abs(dx) > Math.abs(dy) && state.current.count > 1 ? "across" : "back";
      }
      if (drag.axis === "back") {
        // Drawn down, the field comes toward you, the spot under the finger staying under it.
        bring(drag.toward0 + (depthAt(e.clientY) - depthAt(drag.y0)) / state.current.yard);
        return;
      }
      const { index: i, count } = state.current;
      let x = dx * drag.perPx;
      // Past the first or the last, it gives only a little.
      if ((i === 0 && x > 0) || (i === count - 1 && x < 0)) x /= 3;
      drag.trail = [...drag.trail.filter(([t]) => e.timeStamp - t < 100), [e.timeStamp, x]];
      setSlide(x);
    };
    const up = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const was = drag;
      drag = null;
      if (!was.axis) {
        // A tap: on a play's bar, that play shown in the Red Zone (anywhere else, none); the second of two, quickly and
        // close together, back to following the drive.
        if (e.type !== "pointerup") return;
        const [gameId, playId] = was.bar ? was.bar.split("|") : [];
        picked.current?.(gameId && playId ? { gameId, playId } : null);
        const second = lastTap && e.timeStamp - lastTap.at < DOUBLE_TAP_MS && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < DOUBLE_TAP_PX;
        lastTap = second ? null : { at: e.timeStamp, x: e.clientX, y: e.clientY };
        if (second) setManual(null);
        return;
      }
      if (was.axis === "back") return;
      const x = (e.clientX - was.x0) * was.perPx;
      const [t0, x0] = was.trail[0];
      const speed = (x - x0) / Math.max(1, e.timeStamp - t0);
      // Far enough, or flung: on to the next one that way (dragged left, the next to the right).
      const by = x < -SPACING * SWIPE_SHARE || speed < -SWIPE_SPEED ? 1 : x > SPACING * SWIPE_SHARE || speed > SWIPE_SPEED ? -1 : 0;
      go(by, x);
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) {
        // Scrolled up or down: the field back or toward you, as a drag would move it.
        bring(state.current.toward - (depthAt(e.clientY + e.deltaY) - depthAt(e.clientY)) / state.current.yard);
        return;
      }
      if (state.current.count < 2) return;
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

  if (!view) return null;
  // The fields with some of them on the screen: as far out as the floor's in sight at its back, where it's widest.
  const reach = width / (yard * floorScale(far)) / 2 + WIDTH_YARDS;
  const shown = views
    .map((v, i) => ({ v, offset: (i - index) * SPACING + slide }))
    .filter(({ offset }) => Math.abs(offset) < reach)
    .map(({ v, offset }) => ({ v, frame: frameOf(v, offset) }));
  const next = () => {
    if (pool.length < 2) return;
    setChosen(pool[(index + 1) % pool.length].id);
    setManual(null);
    setSlide(0);
  };
  const half = WIDTH_YARDS / 2;

  return (
    <>
      {/* Swiped across (or dragged, or scrolled), from the horizon down: the next game's field, or the field back and
          forth; double-tapped, back to its drive. A play's bar tapped (the fields drawn within, so a tap on one comes
          here too), that play shown in the Red Zone. */}
      <div ref={gesture} aria-hidden className="fixed inset-x-0 z-[4] touch-none select-none" style={{ top: horizon, height: Math.max(0, foot - horizon) }}>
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
            {shown.map(({ v, frame }) => {
              const corners = [frame.at(-half, -10), frame.at(half, -10), frame.at(half, frame.near), frame.at(-half, frame.near)];
              return <polygon key={v.game.id} points={corners.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ")} fill="black" />;
            })}
          </mask>
          {shown.map(({ v, frame }) => (
            <Field key={v.game.id} view={v} frame={frame} />
          ))}
        </svg>
      </div>
      {/* Who has the ball, at the floor's top left, off the field; tapped, the next game on. */}
      <ShownTeam game={view.game} team={view.team} many={pool.length > 1} top={horizon + 8} onNext={next} />
    </>
  );
}

/** Who has the ball on the field shown — or with no one yet, the game — at the floor's top left; tapped, the next game. */
function ShownTeam({ game, team, many, top, onNext }: { game: NFLGame; team: string | null; many: boolean; top: number; onNext: () => void }) {
  return (
    <button
      type="button"
      disabled={!many}
      aria-label={many ? "Next game" : undefined}
      onClick={onNext}
      className="fixed left-4 z-[5] flex items-center gap-1.5 text-left"
      style={{ top }}
    >
      {team ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- a local SVG */}
          <img src={nflLogoUrl(team)} alt="" width={22} height={22} className="h-[22px] w-[22px] object-contain" />
          <span className="text-xs font-extrabold tracking-wide text-ink-primary">{team}</span>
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

/** A game's field where `frame` lays it, with its drive on it (see DriveFields). */
function Field({ view, frame }: { view: GameView; frame: FieldFrame }) {
  const { game, team, bars, los } = view;
  const { width, yard, depth, at, near } = frame;

  const quad = (a0: number, a1: number, t0: number, t1: number) =>
    [at(a0, t0), at(a1, t0), at(a1, t1), at(a0, t1)].map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const half = WIDTH_YARDS / 2;
  const line = (t: number, stroke: string, w: number, key: string | number, opacity = 1) => {
    const [a, b] = [at(-half, t), at(half, t)];
    return <line key={key} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={stroke} strokeWidth={w} opacity={opacity} />;
  };

  const toGo = distanceOf(game.live?.downDistance ?? null);
  // The bars as wide as they can be (BAR_YARDS at most) with every one between the yard numbers and, on the field in
  // the middle, on the screen, the nearer ends (where the field's widest on the screen) kept inside its edges —
  // narrower, the more there are.
  const inside = half - NUMBER_IN - NUMBER_YARDS / 2 - 0.75;
  const edge = (t: number) => Math.min(inside, (width / 2 - EDGE_PX) / (yard * floorScale(depth(Math.min(t, near)))));
  const w = bars.reduce((most, bar, i) => {
    const k = Math.abs(i - (bars.length - 1) / 2);
    return Math.min(most, edge(Math.max(bar.from, bar.to) + 0.6) / (k * 1.25 + 0.5));
  }, BAR_YARDS);

  // Every ten yards a line across (the goal lines drawn on their own) — those on the screen.
  const yardLines = Array.from({ length: 9 }, (_, i) => (i + 1) * 10)
    .filter((t) => t <= near)
    .map((t) => line(t, "var(--ink-muted)", HAIRLINE, `y${t}`, 0.7));
  // The 50 and each 20 numbered as a field's painted: white, lying on the grass, their feet toward the sideline (so
  // each side reads facing in from its sideline), the yard line running between the two digits, an arrow by the 20s
  // pointing to the nearer goal line. Each laid on the field as it lies where it is (its local perspective).
  const numbers = [20, 50, 80]
    .filter((t) => t + 2 <= near)
    .flatMap((t) =>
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
      {/* The grass between the goal lines; the end zones the floor's own color. (Down to the screen's bottom.) */}
      <polygon points={quad(-half, half, 0, Math.min(100, near))} fill="rgba(46,140,70,0.10)" />
      {/* The outline: a hairline, with a band along it as wide as the floor makes OUTLINE_YARDS where it lies —
          thicker near, thinner far. */}
      <polygon points={quad(-half, half, -10, near)} fill="none" stroke="var(--ink-secondary)" strokeWidth={HAIRLINE} />
      <polygon points={quad(-half - OUTLINE_YARDS, -half, -10 - OUTLINE_YARDS, near)} fill="var(--ink-secondary)" />
      <polygon points={quad(half, half + OUTLINE_YARDS, -10 - OUTLINE_YARDS, near)} fill="var(--ink-secondary)" />
      <polygon points={quad(-half, half, -10 - OUTLINE_YARDS, -10)} fill="var(--ink-secondary)" />
      {near >= 110 ? <polygon points={quad(-half - OUTLINE_YARDS, half + OUTLINE_YARDS, 110, 110 + OUTLINE_YARDS)} fill="var(--ink-secondary)" /> : null}
      {line(0, "var(--ink-primary)", HAIRLINE, "goal")}
      {near >= 100 ? line(100, "var(--ink-primary)", HAIRLINE, "ownGoal") : null}
      {yardLines}
      {numbers}
      {/* The drive: a bar a play, across the middle, in order. */}
      {bars.map((bar, i) => (
        <Bar key={bar.id} bar={bar} gameId={game.id} across={barCenter(i, bars.length, w)} w={w} quad={quad} team={team} />
      ))}
      {/* Where the next play's snapped from, and the line to gain. */}
      {los !== undefined ? line(los, SCRIMMAGE, HAIRLINE, "los") : null}
      {los !== undefined && toGo !== null && los - toGo > 0 ? line(los - toGo, FIRST_DOWN, HAIRLINE, "togo") : null}
    </g>
  );
}

/**
 * A play's bar, from where it was snapped to what it came to, lying on the field: a lit wire in the team's color
 * (its secondary, or its main one where that's black, white or grey — see teamGlow) round a faint glass of it,
 * glowing. Under a touchdown's, green; under a flag's, yellow; under a loss's, red — the team's color still softly down the middle over it. An
 * incomplete pass, a dashed wire round nothing; a turnover's wire red; any other score ringed in glowing green just outside it.
 */
function Bar({
  bar,
  gameId,
  across,
  w,
  quad,
  team,
}: {
  bar: DriveBar;
  gameId: string;
  /** Where it is across the field (yards from the middle), and how wide. */
  across: number;
  w: number;
  quad: (a0: number, a1: number, t0: number, t1: number) => string;
  /** The team with the ball. */
  team: string | null;
}) {
  const color = teamGlow(team) ?? "var(--ink-primary)";
  // No yards (an incomplete pass, a flag that came to nothing): a short stub, so it's seen.
  const [t0, t1] = bar.from === bar.to ? [bar.from + 0.6, bar.from - 0.6] : [bar.from, bar.to];
  const points = quad(across - w / 2, across + w / 2, t0, t1);
  const touchdown = bar.label === "TD";
  const under = touchdown ? TD_GREEN : bar.flag ? FLAG_YELLOW : bar.yards < 0 ? LOSS_RED : null;
  return (
    <g data-bar={`${gameId}|${bar.id}`}>
      {/* Tapped anywhere on it (a little round it, for a short one): its play in the Red Zone. */}
      <polygon
        points={quad(across - w / 2 - 0.5, across + w / 2 + 0.5, Math.max(t0, t1) + 1, Math.min(t0, t1) - 1)}
        fill="transparent"
        pointerEvents="all"
        className="cursor-pointer"
      />
      {under ? (
        <>
          <polygon points={points} fill={under} fillOpacity={0.6} />
          {/* The team's color softly down its middle, over the yellow (or red). */}
          <polygon points={quad(across - w * 0.22, across + w * 0.22, t0, t1)} fill={color} fillOpacity={0.45} />
        </>
      ) : null}
      <polygon
        points={points}
        fill={under || bar.incomplete || bar.from === bar.to ? "none" : color}
        fillOpacity={0.16}
        stroke={bar.turnover ? LOSS_RED : color}
        strokeWidth={1.5}
        strokeLinejoin="round"
        strokeDasharray={bar.incomplete ? "3 2" : undefined}
        filter="url(#drive-score-glow)"
      />
      {/* Another score (a field goal): the green ring just outside it, round it. */}
      {bar.scoring && !touchdown ? (
        <polygon
          points={quad(across - w / 2 - RING_YARDS, across + w / 2 + RING_YARDS, Math.max(t0, t1) + RING_YARDS, Math.min(t0, t1) - RING_YARDS)}
          fill="none"
          stroke={SCORE_GLOW}
          strokeWidth={1.5}
          strokeLinejoin="round"
          filter="url(#drive-score-glow)"
        />
      ) : null}
    </g>
  );
}

/** The yards to go in a down and distance ("2nd & 6 at BUF 23": 6) — null for "& Goal", or none given. */
function distanceOf(downDistance: string | null): number | null {
  const m = /&\s*(\d+)/.exec(downDistance ?? "");
  return m ? Number(m[1]) : null;
}


/**
 * Each game's plays, by id: read once, then again whenever its scoreboard shows a new latest play, and every so often
 * while it's on.
 */
function useGamesPlays(games: NFLGame[]): Record<string, GamePlay[]> {
  const [got, setGot] = useState<Record<string, GamePlay[]>>({});
  // Each game's latest play as of its last read.
  const readThrough = useRef(new Map<string, string>());
  const key = games.map((g) => `${g.id}:${g.state}:${g.live?.lastPlay?.id ?? ""}`).join("|");
  useEffect(() => {
    let cancelled = false;
    // (Counted as read through its latest play only once it's in.)
    const read = (id: string, last?: string) =>
      void getGamePlays(id, FRESH_S).then((plays) => {
        if (cancelled || !plays) return;
        if (last !== undefined) readThrough.current.set(id, last);
        setGot((prev) => (prev[id] === plays ? prev : { ...prev, [id]: plays }));
      });
    const list = key ? key.split("|").map((k) => k.split(":")) : [];
    for (const [id, , last] of list) if (readThrough.current.get(id) !== last) read(id, last);
    const timer = window.setInterval(() => list.filter(([, state]) => state === "in").forEach(([id]) => read(id)), REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [key]);
  return got;
}
