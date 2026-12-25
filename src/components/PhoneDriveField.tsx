"use client";

import { useEffect, useRef, useState } from "react";
import { barCenter, barWidth, currentDrive, DriveBar, DriveKind, driveBars } from "@/lib/drive-field";
import { floorDepth, floorPoint, floorScale } from "@/lib/grid-room";
import { nflLogoUrl } from "@/lib/nfl-logos";
import { NFLGame } from "@/lib/nfl-schedule";
import { GamePlay, getGamePlays } from "@/lib/play-by-play";
import { teamColor } from "@/lib/team-colors";

/** A field's width against its length, end zones and all (53⅓ yards by 120). */
const WIDTH_YARDS = 160 / 3;
/** How far under the horizon the far end zone's back line lies (px on the screen). */
const BACK_GAP = 6;
/** The band across the middle of the field the drive's bars stand in, and the widest a bar is (yards). */
const BAND_YARDS = 24;
const BAR_YARDS = 3.2;
/** How often a live game's plays are read again, besides on each new play (ms), and how long a read's kept (s). */
const REFRESH_MS = 20_000;
const FRESH_S = 5;

/** Each kind of play's color on the field. */
const KIND_COLOR: Record<DriveKind, string> = {
  run: "var(--ink-primary)",
  pass: "#2f7cf6",
  punt: "#f08a24",
  kick: "#f08a24",
  penalty: "#9aa0a6",
  other: "#9aa0a6",
};
const LEGEND: [string, DriveKind][] = [
  ["Run", "run"],
  ["Pass", "pass"],
  ["Punt", "punt"],
];
const SCRIMMAGE = "#2f7cf6";
const FIRST_DOWN = "#f5d020";

/**
 * On a phone, the floor while a game's on: one field, lying the long way back across it — the end zone the team with
 * the ball is driving at at the back of the floor, the other under the tab bar — as wide as a field is for its length.
 * Its drive's plays stand on it as bars, side by side across the middle in the order they were run (one bar: in the
 * middle), each from where it was snapped to where it ended: runs, passes and punts each their own color. The team
 * with the ball at the floor's top left, off the field. It stays where it is whatever else is up (the Red Zone over it).
 * Nothing on it moves.
 */
export function PhoneDriveField({
  games,
  width,
  height,
  share,
  tabBar,
  replay = null,
  onReplayed,
}: {
  /** The games being played (and about to be), in order. */
  games: NFLGame[];
  width: number;
  height: number;
  share: number;
  /** How tall the tab bar is, at the screen's bottom: the near end zone under it. */
  tabBar: number;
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

  // The field: its own goal line on the tab bar's top, the far end zone's back line just under the horizon.
  const horizon = height * share;
  const ownGoal = floorDepth(height - tabBar, height, share);
  const farBack = floorDepth(horizon + BACK_GAP, height, share);
  const yard = (ownGoal - farBack) / 110;
  // A point on the field: `across` yards from its middle, `t` yards from the goal line it's driving at (−10 the far
  // end zone's back line, 110 its own).
  const at = (across: number, t: number) => floorPoint(across * yard, ownGoal - (100 - t) * yard, width, height, share);
  const quad = (a0: number, a1: number, t0: number, t1: number) =>
    [at(a0, t0), at(a1, t0), at(a1, t1), at(a0, t1)].map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const half = WIDTH_YARDS / 2;
  const line = (t: number, stroke: string, w: number, key: string | number, opacity = 1) => {
    const [a, b] = [at(-half, t), at(half, t)];
    return <line key={key} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={stroke} strokeWidth={w} opacity={opacity} />;
  };

  const los = game.live?.yardsToEndzone;
  const toGo = distanceOf(game.live?.downDistance ?? null);
  const w = barWidth(bars.length, BAND_YARDS, BAR_YARDS);
  // Each bar's label by its far end — lifted clear of any it would run into.
  const placed: { x: number; y: number; half: number; size: number }[] = [];
  const labels = bars.map((bar, i) => {
    const across = barCenter(i, bars.length, w);
    const far = Math.min(bar.from, bar.to) - (bar.from === bar.to ? 0.6 : 0);
    const [x, tip] = at(across, far);
    const size = Math.max(9, Math.min(12, w * yard * floorScale(ownGoal - (100 - far) * yard) * 1.1));
    const half = bar.label.length * size * 0.33 + 1;
    const hitAt = (y: number) => placed.find((o) => Math.abs(o.x - x) < o.half + half && Math.abs(o.y - y) < Math.max(o.size, size));
    let y = tip - 3;
    for (let hit = hitAt(y), n = 0; hit && n < 6; hit = hitAt(y), n++) y = hit.y - hit.size - 1;
    // Lifted up past the horizon (near the far goal line, where the field's small): under its near end instead.
    if (y < horizon + size) {
      y = at(across, Math.max(bar.from, bar.to) + (bar.from === bar.to ? 0.6 : 0))[1] + size + 1;
      for (let hit = hitAt(y), n = 0; hit && n < 6; hit = hitAt(y), n++) y = hit.y + Math.max(hit.size, size) + 1;
    }
    placed.push({ x, y, half, size });
    return { across, x, y, size };
  });

  return (
    <>
      <svg aria-hidden className="pointer-events-none fixed left-0 top-0 z-[4]" width={width} height={height}>
        {/* The end zones: the one it's driving at in the defense's color, its own in its. */}
        <polygon points={quad(-half, half, -10, 0)} fill={defense ? tint(teamColor(defense), 0.28) : "rgba(255,255,255,0.06)"} />
        <polygon points={quad(-half, half, 100, 110)} fill={team ? tint(teamColor(team), 0.28) : "rgba(255,255,255,0.06)"} />
        <polygon points={quad(-half, half, -10, 110)} fill="rgba(46,140,70,0.10)" stroke="var(--ink-secondary)" strokeWidth={1} />
        {Array.from({ length: 21 }, (_, i) => i * 5).map((t) =>
          line(t, "var(--ink-muted)", t % 10 === 0 ? 1 : 0.5, t, t === 0 || t === 100 ? 1 : t % 10 === 0 ? 0.55 : 0.3)
        )}
        {line(0, "var(--ink-primary)", 1.5, "goal")}
        {line(100, "var(--ink-primary)", 1.5, "own")}
        {/* Where the next play's snapped from, and the line to gain. */}
        {los !== undefined && game.state === "in" ? line(los, SCRIMMAGE, 1.5, "los", 0.9) : null}
        {los !== undefined && toGo !== null && game.state === "in" && los - toGo > 0 ? line(los - toGo, FIRST_DOWN, 1.5, "togo", 0.9) : null}
        {/* The drive: a bar a play, across the middle, in order. */}
        {bars.map((bar, i) => (
          <Bar key={bar.id} bar={bar} w={w} quad={quad} label={labels[i]} />
        ))}
      </svg>
      {/* Who has the ball, at the floor's top left, off the field; and the other games on, to switch to. */}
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
        {/* Tapped, the next game on. */}
        {pool.length > 1 ? <span className="text-[0.5625rem] font-bold text-ink-muted">›</span> : null}
      </button>
      {/* What the colors are. */}
      <div className="pointer-events-none fixed right-4 z-[4] flex flex-col items-end gap-0.5" style={{ top: horizon + 8 }}>
        {LEGEND.map(([name, kind]) => (
          <span key={kind} className="flex items-center gap-1 text-[0.5625rem] font-bold uppercase tracking-wide text-ink-muted">
            {name}
            <span className="inline-block h-2 w-2" style={{ background: KIND_COLOR[kind] }} />
          </span>
        ))}
      </div>
    </>
  );
}

/** A play's bar: from where it was snapped to where it ended, lying on the field; what happened written by its end. */
function Bar({
  bar,
  w,
  quad,
  label,
}: {
  bar: DriveBar;
  w: number;
  quad: (a0: number, a1: number, t0: number, t1: number) => string;
  /** Where it is across the field (yards from the middle), and its label (screen px, font size). */
  label: { across: number; x: number; y: number; size: number };
}) {
  const color = KIND_COLOR[bar.kind];
  const across = label.across;
  // No gain (an incomplete pass): a short stub, so it's seen.
  const [t0, t1] = bar.from === bar.to ? [bar.from + 0.6, bar.from - 0.6] : [bar.from, bar.to];
  return (
    <g>
      <polygon
        points={quad(across - w / 2, across + w / 2, t0, t1)}
        fill={bar.kind === "penalty" || bar.from === bar.to ? "none" : color}
        fillOpacity={0.85}
        stroke={bar.turnover ? "#e5484d" : color}
        strokeWidth={bar.turnover ? 1.5 : 1}
        strokeDasharray={bar.kind === "penalty" ? "3 2" : undefined}
      />
      <text
        x={label.x}
        y={label.y}
        textAnchor="middle"
        fontSize={label.size}
        fontWeight={800}
        fill={bar.scoring ? "var(--status-good)" : bar.turnover ? "#e5484d" : "var(--ink-primary)"}
        style={{ letterSpacing: "0.02em" }}
      >
        {bar.label}
      </text>
    </g>
  );
}

/** A team color as `rgba` at `alpha`. */
function tint(color: string, alpha: number): string {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (!m) return `rgba(255,255,255,${alpha})`;
  return `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${alpha})`;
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
