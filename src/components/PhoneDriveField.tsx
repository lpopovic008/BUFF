"use client";

import { useEffect, useRef, useState } from "react";
import { barCenter, currentDrive, DriveBar, DriveKind, driveBars } from "@/lib/drive-field";
import { floorDepth, floorPoint, floorScale } from "@/lib/grid-room";
import { nflLogoUrl } from "@/lib/nfl-logos";
import { NFLGame } from "@/lib/nfl-schedule";
import { GamePlay, getGamePlays } from "@/lib/play-by-play";
import { teamName } from "@/lib/team-colors";

/** A field's width against its length, end zones and all (53⅓ yards by 120). */
const WIDTH_YARDS = 160 / 3;
/** The widest a drive's bar is (yards), and the least room kept between the bars and the screen's sides (px). */
const BAR_YARDS = 3.2;
const EDGE_PX = 12;
/** How far under the horizon the far end zone's back line lies (px on the screen). */
const BACK_GAP = 6;
/** How tall a capital is against its font size, in the page's type. */
const CAP_HEIGHT = 0.72;
/** About how wide a bold capital is against its font size. */
const LETTER_WIDTH = 0.75;
/** The yard numbers: how tall (yards) and how far in from the sideline their middles are, as on a field (6 feet tall,
 * their tops 9 yards in). */
const NUMBER_YARDS = 2;
const NUMBER_IN = 8;
/** How often a live game's plays are read again, besides on each new play (ms), and how long a read's kept (s). */
const REFRESH_MS = 20_000;
const FRESH_S = 5;

/** Each kind of play's color on the field. */
const KIND_COLOR: Record<DriveKind, string> = {
  run: "var(--ink-primary)",
  pass: "#b18cff",
  punt: "#f08a24",
  kick: "#f08a24",
  penalty: "#9aa0a6",
  other: "#9aa0a6",
};
const SCRIMMAGE = "#2f7cf6";
const FIRST_DOWN = "#f5d020";

/**
 * On a phone, the floor while a game's on: one field, lying the long way back across it — the end zone the team with
 * the ball is driving at just under the horizon, the other just over the Red Zone's switch — as wide as a field is for
 * its length.
 * Its drive's plays stand on it as bars, side by side across the middle in the order they were run (one bar: in the
 * middle), each from where it was snapped to where it ended: runs, passes and punts each their own color. The team
 * with the ball at the floor's top left, off the field. It stays where it is whatever else is up.
 * Nothing on it moves.
 */
export function PhoneDriveField({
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
  /** Where its own end zone's back line lies on the screen (y). */
  foot: number;
  /** A play picked in the Red Zone (each pick its own `key`): its game's field shown — nothing acted out. */
  replay?: { game: NFLGame; key: number } | null;
  /** Told the picked play's been dealt with, with its `key`. */
  onReplayed?: (key: number) => void;
}) {
  // The game shown: the one chosen (a play picked in the Red Zone, or "next game"), else the first being played.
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
  const game = games.find((g) => g.id === chosen) ?? pool[0] ?? null;

  const plays = useGamePlaysOf(game);
  if (!game) return null;

  const possession = game.live?.possession ?? null;
  const drive = currentDrive(plays, possession);
  const team = drive.team ?? possession;
  const defense = team === game.homeTeam ? game.awayTeam : team === game.awayTeam ? game.homeTeam : null;
  const bars = driveBars(drive.plays);

  // The field: the far end zone's back line just under the horizon, its own end zone's on `foot` (just over the Red
  // Zone's switch) — and as wide as a field is for its length.
  const horizon = height * share;
  const far = floorDepth(horizon + BACK_GAP, height, share);
  const yard = (floorDepth(foot, height, share) - far) / 120;
  // How far back a spot `t` yards from the goal line it's driving at is (−10 the far end zone's back line, 110 its own).
  const depth = (t: number) => far + (t + 10) * yard;
  // A point on the field: `across` yards from its middle, `t` yards from that goal line.
  const at = (across: number, t: number) => floorPoint(across * yard, depth(t), width, height, share);
  const quad = (a0: number, a1: number, t0: number, t1: number) =>
    [at(a0, t0), at(a1, t0), at(a1, t1), at(a0, t1)].map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const half = WIDTH_YARDS / 2;
  const line = (t: number, stroke: string, w: number, key: string | number, opacity = 1) => {
    const [a, b] = [at(-half, t), at(half, t)];
    return <line key={key} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={stroke} strokeWidth={w} opacity={opacity} />;
  };

  const los = game.state === "in" ? game.live?.yardsToEndzone : undefined;
  const toGo = distanceOf(game.live?.downDistance ?? null);
  // The bars as wide as they can be (BAR_YARDS at most) with every one on the field and on the screen, the nearer
  // ends (where the field's widest on the screen) kept inside its edges.
  const edge = (t: number) => Math.min(half - 2, (width / 2 - EDGE_PX) / (yard * floorScale(depth(t))));
  const w = bars.reduce((most, bar, i) => {
    const k = Math.abs(i - (bars.length - 1) / 2);
    return Math.min(most, edge(Math.max(bar.from, bar.to) + 0.6) / (k * 1.25 + 0.5));
  }, BAR_YARDS);

  // Each team's name in its end zone (the end zones the floor's color): the one it's driving at at the back, its own at
  // the front.
  const endZone = (side: string | null, t0: number, t1: number, key: string) => {
    if (!side) return null;
    // Its capitals as tall as most of it is deep, the name as long as most of the way across, all of it inside.
    const top = at(0, t0)[1];
    const foot = at(0, t1)[1];
    const mid = (t0 + t1) / 2;
    const name = teamName(side).toUpperCase();
    // (Where the field's wider than the screen, as long as fits on it.)
    const wide = Math.min((at(half, mid)[0] - at(-half, mid)[0]) * 0.82, width - 2 * EDGE_PX);
    // No taller than lets its letters keep about their own shape at that length.
    const cap = Math.min((foot - top) * 0.62, (wide / (name.length * LETTER_WIDTH)) * CAP_HEIGHT * 1.15);
    if (cap < 3) return null;
    return (
      <text
        key={key}
        x={width / 2}
        y={(top + foot) / 2 + cap / 2}
        textAnchor="middle"
        fontSize={cap / CAP_HEIGHT}
        fontWeight={900}
        fill="var(--ink-primary)"
        textLength={wide}
        lengthAdjust="spacingAndGlyphs"
      >
        {name}
      </text>
    );
  };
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
    <>
      <svg aria-hidden className="pointer-events-none fixed left-0 top-0 z-[4]" width={width} height={height}>
        {/* The grass between the goal lines; the end zones the floor's own color. */}
        <polygon points={quad(-half, half, 0, 100)} fill="rgba(46,140,70,0.10)" />
        <polygon points={quad(-half, half, -10, 110)} fill="none" stroke="var(--ink-secondary)" strokeWidth={1} />
        {endZone(defense, -10, 0, "far")}
        {endZone(team, 100, 110, "own")}
        {line(0, "var(--ink-primary)", 1.5, "goal")}
        {line(100, "var(--ink-primary)", 1.5, "ownGoal")}
        {yardLines}
        {numbers}
        {/* The drive: a bar a play, across the middle, in order. */}
        {bars.map((bar, i) => (
          <Bar key={bar.id} bar={bar} across={barCenter(i, bars.length, w)} w={w} quad={quad} />
        ))}
        {/* Where the next play's snapped from, and the line to gain. */}
        {los !== undefined ? line(los, SCRIMMAGE, 2.5, "los") : null}
        {los !== undefined && toGo !== null && los - toGo > 0 ? line(los - toGo, FIRST_DOWN, 2.5, "togo") : null}
      </svg>
      {/* Who has the ball, at the floor's top left, off the field; tapped, the next game on. */}
      <button
        type="button"
        disabled={pool.length < 2}
        aria-label={pool.length > 1 ? "Next game" : undefined}
        onClick={() => setChosen(pool[(pool.indexOf(game) + 1) % pool.length].id)}
        className="fixed left-4 z-[4] flex items-center gap-1.5 text-left"
        style={{ top: horizon + 8 }}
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
        {pool.length > 1 ? <span className="text-[0.5625rem] font-bold text-ink-muted">›</span> : null}
      </button>
    </>
  );
}

/** A play's bar: from where it was snapped to where it ended, lying on the field. */
function Bar({
  bar,
  across,
  w,
  quad,
}: {
  bar: DriveBar;
  /** Where it is across the field (yards from the middle), and how wide. */
  across: number;
  w: number;
  quad: (a0: number, a1: number, t0: number, t1: number) => string;
}) {
  const color = KIND_COLOR[bar.kind];
  // No gain (an incomplete pass): a short stub, so it's seen.
  const [t0, t1] = bar.from === bar.to ? [bar.from + 0.6, bar.from - 0.6] : [bar.from, bar.to];
  return (
    <polygon
      points={quad(across - w / 2, across + w / 2, t0, t1)}
      fill={bar.kind === "penalty" || bar.from === bar.to ? "none" : color}
      fillOpacity={0.85}
      stroke={bar.turnover ? "#e5484d" : bar.scoring ? "var(--status-good)" : color}
      strokeWidth={bar.turnover || bar.scoring ? 1.5 : 1}
      strokeDasharray={bar.kind === "penalty" ? "3 2" : undefined}
    />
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
