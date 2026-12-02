"use client";

import { useEffect, useId, useRef, useState } from "react";
import { floorDepth, floorPoint, floorScale, HORIZON_SHARE } from "@/lib/grid-room";
import { logoColor } from "@/lib/logo-color";

/** A team in the race on the floor (see FloorRace). */
export interface FloorRunner {
  key: string;
  points: number;
  /** Read out for it, as a button. */
  label: string;
  /** Its logo — its initial, with none. */
  logo: string | null;
}

/**
 * The score the front of the floor stands for, unless a team's past it (then that team's score): a big week's, so a
 * team's way down the floor reads as how big its week is, not just how it stands against the others.
 */
const FULL_RACE_POINTS = 150;
/** How long a logo takes to move up to a new score (ms) — and, coming in, to run from the back up to its score. */
const MOVE_MS = 900;
/** How wide a team's line is on the floor (floor px) — wider toward you, as anything on the floor is. */
const LINE_FLOOR_PX = 2.4;

/** Each team's points as shown: eased to its score as that changes, from nothing at first (the race run in). */
function useEasedPoints(runners: FloorRunner[]): Map<string, number> {
  const [shown, setShown] = useState<Map<string, number>>(() => new Map());
  const now = useRef(shown);
  useEffect(() => {
    now.current = shown;
  });
  const target = runners.map((r) => `${r.key}:${r.points}`).join("|");
  useEffect(() => {
    const from = new Map(now.current);
    const to = new Map(runners.map((r) => [r.key, r.points]));
    let start: number | null = null;
    let frame = requestAnimationFrame(function step(t) {
      start ??= t;
      const k = Math.min(1, (t - start) / MOVE_MS);
      const eased = 1 - Math.pow(1 - k, 3);
      setShown(new Map([...to].map(([key, p]) => [key, (from.get(key) ?? 0) + (p - (from.get(key) ?? 0)) * eased])));
      if (k < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
    // Only a change of score sets them moving (`target` stands for the runners' scores).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);
  return shown;
}

/** Each logo's color (see logoColor), as they're worked out. */
function useLogoColors(logos: (string | null)[]): Map<string, string> {
  const [colors, setColors] = useState<Map<string, string>>(() => new Map());
  const wanted = logos.filter((l): l is string => !!l).join("|");
  useEffect(() => {
    let live = true;
    for (const url of new Set(wanted.split("|").filter(Boolean))) {
      logoColor(url).then((color) => {
        if (live && color) setColors((was) => (was.get(url) === color ? was : new Map(was).set(url, color)));
      });
    }
    return () => {
      live = false;
    };
  }, [wanted]);
  return colors;
}

/**
 * Every team's score as a race down the room's floor: each team a lane, its logo starting at the back of the floor and
 * coming toward the front as it scores, a line in its logo's main color run along the floor behind it from the back to
 * where it's got to. Lanes in the order given (a matchup's two side by side), laid on the floor in its perspective —
 * closing in toward the back, a logo smaller the further back it is. Each is a button (the arrow keys move along
 * them). `box` is where it's drawn on the screen, in a room `room` big whose horizon is `share` of the way down.
 */
export function FloorRace({
  runners,
  room,
  box,
  onPick,
  label,
  share = HORIZON_SHARE,
}: {
  runners: FloorRunner[];
  room: { width: number; height: number };
  box: { left: number; top: number; width: number; height: number };
  onPick: (i: number) => void;
  label: string;
  share?: number;
}) {
  const id = useId().replace(/:/g, "");
  const shown = useEasedPoints(runners);
  const colors = useLogoColors(runners.map((r) => r.logo));
  const { width: W, height: H } = room;
  const n = Math.max(1, runners.length);
  // The lanes' spread at the front of the floor, and each logo there as big as its lane allows.
  const rFront = Math.max(6, Math.min(14, (box.width / n) * 0.36));
  const yFront = box.top + box.height - rFront - 4;
  const dFront = floorDepth(yFront, H, share);
  const sF = floorScale(dFront);
  // The back of the floor: the top of the box, a logo's height in, so one there still shows whole.
  const yBackGuess = box.top + 3 + rFront * 0.5;
  const dBack = Math.min(dFront - 1, floorDepth(yBackGuess, H, share));
  const sB = floorScale(dBack);
  const across = (box.left + box.width / 2 - W / 2) / sF;
  const span = (box.width - 2 * rFront) / sF;
  const lane = span / n;
  const full = Math.max(FULL_RACE_POINTS, ...runners.map((r) => r.points));
  // A floor point on the screen, in the box.
  const at = (a: number, d: number): [number, number] => {
    const [x, y] = floorPoint(a, d, W, H, share);
    return [x - box.left, y - box.top];
  };
  const pts = (ps: [number, number][]) => ps.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");

  const lanes = runners.map((runner, i) => {
    const a = across - span / 2 + lane * (i + 0.5);
    const p = Math.max(0, shown.get(runner.key) ?? 0);
    const d = dBack + ((dFront - dBack) * Math.min(p, full)) / full;
    const [cx, cy] = at(a, d);
    const r = Math.max(4, (rFront * floorScale(d)) / sF);
    const w = LINE_FLOOR_PX / 2;
    const line = pts([at(a - w, dBack), at(a + w, dBack), at(a + w, d), at(a - w, d)]);
    const color = (runner.logo && colors.get(runner.logo)) || "var(--ink-secondary)";
    return { runner, i, cx, cy, r, line, color };
  });
  // The back of the floor where they start, across every lane.
  const [startL, startR] = [at(across - span / 2, dBack), at(across + span / 2, dBack)];

  return (
    <svg className="absolute inset-0 h-full w-full overflow-visible" role="group" aria-label={label}>
      <line x1={startL[0]} y1={startL[1]} x2={startR[0]} y2={startR[1]} stroke="var(--ink-secondary)" strokeOpacity={0.35} strokeWidth={Math.max(0.5, sB / sF)} aria-hidden />
      {/* The lines first, every logo over all of them. */}
      <g aria-hidden>
        {lanes.map((l) => (
          <polygon key={l.runner.key} points={l.line} fill={l.color} stroke="var(--page)" strokeOpacity={0.5} strokeWidth={0.5} strokeLinejoin="round" />
        ))}
      </g>
      {lanes.map((l) => (
        <g
          key={l.runner.key}
          role="button"
          tabIndex={0}
          aria-label={l.runner.label}
          className="group cursor-pointer outline-none"
          onClick={() => onPick(l.i)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onPick(l.i);
            } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
              e.preventDefault();
              e.stopPropagation();
              const next = Math.min(lanes.length - 1, Math.max(0, l.i + (e.key === "ArrowLeft" ? -1 : 1)));
              (e.currentTarget.parentElement?.querySelectorAll<SVGGElement>("[role=button]")[next])?.focus();
            }
          }}
        >
          <title>{l.runner.label}</title>
          {/* Round it, enough to tap however far back it is. */}
          <circle cx={l.cx} cy={l.cy} r={Math.max(l.r + 2, 14)} fill="transparent" />
          {/* A ring in its line's color round its logo, the logo cut to a circle inside it — its initial, with none. */}
          <clipPath id={`${id}-logo${l.i}`}>
            <circle cx={l.cx} cy={l.cy} r={l.r} />
          </clipPath>
          <circle cx={l.cx} cy={l.cy} r={l.r + 1.5} fill={l.color} />
          <circle cx={l.cx} cy={l.cy} r={l.r} fill="var(--page)" />
          {l.runner.logo ? (
            <image
              href={l.runner.logo}
              x={l.cx - l.r}
              y={l.cy - l.r}
              width={2 * l.r}
              height={2 * l.r}
              preserveAspectRatio="xMidYMid slice"
              clipPath={`url(#${id}-logo${l.i})`}
            />
          ) : (
            <text x={l.cx} y={l.cy} textAnchor="middle" dominantBaseline="central" className="fill-[var(--ink-secondary)] font-bold" style={{ fontSize: l.r }}>
              {l.runner.label.charAt(0).toUpperCase()}
            </text>
          )}
          {/* Focused from the keyboard: a dashed ring round it. */}
          <circle cx={l.cx} cy={l.cy} r={l.r + 4} fill="none" stroke="var(--ink-primary)" strokeDasharray="3 3" className="opacity-0 group-focus-visible:opacity-100" />
        </g>
      ))}
    </svg>
  );
}
