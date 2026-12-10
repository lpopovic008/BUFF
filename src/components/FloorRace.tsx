"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { floorDepth, floorPoint, floorScale, HORIZON_SHARE } from "@/lib/grid-room";
import { colorOnFloor, logoColor } from "@/lib/logo-color";
import { useProMember } from "@/lib/billing";

/** A team in the race on the floor (see FloorRace). */
export interface FloorRunner {
  key: string;
  points: number;
  /** Its projected total for the week (see liveProjection) — none until the projections load. */
  projected?: number | null;
  /** Read out for it, as a button. */
  label: string;
  /** Its logo — its initial, with none. */
  logo: string | null;
  /** Yours: for a Commish Pro member, its line and ring in the neon's pink, cyan and green (see useProMember). */
  mine?: boolean;
}

/** The least the front of the floor stands for (points): so the race starts out across the floor, before anyone's scored. */
const LEAST_RACE_POINTS = 1;
/** How long a logo takes to move up to a new score (ms) — and, coming in, to run from the back up to its score. */
const MOVE_MS = 900;
/** How strongly a line's still-to-come part is drawn, on toward its projected total ahead of its logo. */
const AHEAD_OPACITY = 0.35;

/** Each team's points (or projected total) as shown: eased to it as it changes, from nothing at first (the race run in). */
function useEasedPoints(runners: { key: string; points: number }[]): Map<string, number> {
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

/** Each logo's colors, most first (see logoColor), as they're worked out. */
function useLogoColors(logos: (string | null)[]): Map<string, string[]> {
  const [colors, setColors] = useState<Map<string, string[]>>(() => new Map());
  const wanted = logos.filter((l): l is string => !!l).join("|");
  useEffect(() => {
    let live = true;
    for (const url of new Set(wanted.split("|").filter(Boolean))) {
      logoColor(url).then((found) => {
        if (live && found.length > 0) setColors((was) => (was.get(url)?.join() === found.join() ? was : new Map(was).set(url, found)));
      });
    }
    return () => {
      live = false;
    };
  }, [wanted]);
  return colors;
}

/** The floor's color as the theme has it now (the page's: the room's floor is see-through), kept up as it changes. */
function useFloorColor(): string {
  return useSyncExternalStore(
    // Told whenever the theme's put on the page (see applyTheme), however it changed.
    (changed) => {
      const watch = new MutationObserver(changed);
      watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-palette"] });
      return () => watch.disconnect();
    },
    () => getComputedStyle(document.documentElement).getPropertyValue("--page").trim(),
    () => ""
  );
}

/**
 * Every team's score as a race down the room's floor: each team a lane, its logo starting at the back of the floor (the
 * horizon, where it meets the back wall) and coming toward the front as it scores, a line in its logo's main color —
 * its second, where the main one would be lost on the floor — run along the floor from the horizon to its projected
 * total for the week: full strength behind its logo (what it's scored), dimmer on ahead of it (what's still to come) —
 * yours, for a Commish Pro member, in the neon's pink, cyan and green instead, pink at the horizon to green at the
 * line's end. Lanes by projected total (its score, till the projections are in): the most in the middle, the next
 * just right of it, the next just left, and so on out to the sides — laid on the floor in its perspective, closing in
 * toward the back, a logo smaller the further back it is. Each is a button (the arrow keys move along
 * them). The front of the floor — the box's bottom — stands for the most any team's projected (or has scored past
 * it), so the leader's line runs the floor's whole depth and the others as far as theirs go against it. `box` is
 * where it's drawn on the screen, in a room `room` big whose horizon is `share` of the way down.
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
  const shownProjected = useEasedPoints(runners.map((r) => ({ key: r.key, points: r.projected ?? 0 })));
  const colors = useLogoColors(runners.map((r) => r.logo));
  const floorColor = useFloorColor();
  const member = useProMember();
  const { width: W, height: H } = room;
  const n = Math.max(1, runners.length);
  // The lanes' spread at the front of the floor, and each logo there as big as its lane allows.
  const rFront = Math.max(7, Math.min(20, (box.width / n) * 0.42));
  // The front: the box's bottom (a logo there kept whole above it, see below).
  const yFront = box.top + box.height;
  const dFront = floorDepth(yFront, H, share);
  const sF = floorScale(dFront);
  // The back of the floor: the horizon, where it meets the back wall.
  const dBack = 0;
  const sB = floorScale(dBack);
  const across = (box.left + box.width / 2 - W / 2) / sF;
  const span = (box.width - 2 * rFront) / sF;
  const lane = span / n;
  const full = Math.max(LEAST_RACE_POINTS, ...runners.map((r) => Math.max(r.points, r.projected ?? 0)));
  // A floor point on the screen, in the box.
  const at = (a: number, d: number): [number, number] => {
    const [x, y] = floorPoint(a, d, W, H, share);
    return [x - box.left, y - box.top];
  };
  const pts = (ps: [number, number][]) => ps.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");

  // Each runner's lane, from the left: by projected total, most first, in the middle and out from it — right, then
  // left, by turns (two the same, the one given first first).
  const middle = Math.floor((n - 1) / 2);
  const slotOf = new Map<number, number>();
  runners
    .map((r, i) => ({ i, by: r.projected ?? r.points }))
    .sort((a, b) => b.by - a.by || a.i - b.i)
    .forEach(({ i }, rank) => slotOf.set(i, middle + (rank % 2 ? (rank + 1) / 2 : -rank / 2)));

  const lanes = runners.map((runner, i) => {
    const slot = slotOf.get(i) ?? i;
    const a = across - span / 2 + lane * (slot + 0.5);
    const p = Math.max(0, shown.get(runner.key) ?? 0);
    const depth = (points: number) => dBack + ((dFront - dBack) * Math.min(points, full)) / full;
    const d = depth(p);
    // Where its projected total would have it (never short of where it's got to).
    const dEnd = depth(Math.max(p, shownProjected.get(runner.key) ?? 0));
    const [cx, y] = at(a, d);
    const r = Math.max(4, (rFront * floorScale(d)) / sF);
    // (Its logo whole above the floor's front, however near it.)
    const cy = Math.min(y, box.height - r - 2);
    // Its line as wide as its logo wherever it is on it (the logo's size there, in floor px) — wider toward you, as
    // anything on the floor is, narrowing to the horizon.
    const w = rFront / sF;
    const line = pts([at(a - w, dBack), at(a + w, dBack), at(a + w, d), at(a - w, d)]);
    const ahead = dEnd > d ? pts([at(a - w, d), at(a + w, d), at(a + w, dEnd), at(a - w, dEnd)]) : null;
    const neon = member && !!runner.mine;
    const color = neon
      ? `url(#${id}-neon-ring)`
      : (runner.logo && colorOnFloor(colors.get(runner.logo) ?? [], floorColor)) || "var(--ink-secondary)";
    const [bx, by] = at(a, dBack);
    const [ex, ey] = at(a, Math.max(d, dEnd));
    // Its line's own run from the horizon to its end, for the neon (along the line, not across it).
    const trail = neon ? { x1: bx, y1: by, x2: ex, y2: ey } : null;
    return { runner, i, slot, cx, cy, r, line, ahead, color, trail };
  });
  // The buttons in their lanes' order, left to right (so the arrow keys go along them as they stand).
  const byLane = [...lanes].sort((a, b) => a.slot - b.slot);
  // The back of the floor where they start, across every lane.
  const [startL, startR] = [at(across - span / 2, dBack), at(across + span / 2, dBack)];

  return (
    <svg className="absolute inset-0 h-full w-full overflow-visible" role="group" aria-label={label}>
      <line x1={startL[0]} y1={startL[1]} x2={startR[0]} y2={startR[1]} stroke="var(--ink-secondary)" strokeOpacity={0.35} strokeWidth={Math.max(0.5, sB / sF)} aria-hidden />
      {/* The neon (a member's own team): its ring corner to corner, its line horizon to end. */}
      {lanes.some((l) => l.trail) ? (
        <defs>
          <linearGradient id={`${id}-neon-ring`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="var(--pro-pink)" />
            <stop offset="0.5" stopColor="var(--pro-cyan)" />
            <stop offset="1" stopColor="var(--pro-green)" />
          </linearGradient>
          {lanes.map((l) =>
            l.trail ? (
              <linearGradient key={l.runner.key} id={`${id}-neon-trail${l.i}`} gradientUnits="userSpaceOnUse" {...l.trail}>
                <stop offset="0" stopColor="var(--pro-pink)" />
                <stop offset="0.5" stopColor="var(--pro-cyan)" />
                <stop offset="1" stopColor="var(--pro-green)" />
              </linearGradient>
            ) : null
          )}
        </defs>
      ) : null}
      {/* The lines first — what's scored, then dimmer what's still to come — every logo over all of them. */}
      <g aria-hidden>
        {lanes.map((l) => (
          <g key={l.runner.key} fill={l.trail ? `url(#${id}-neon-trail${l.i})` : l.color} stroke="var(--page)" strokeOpacity={0.5} strokeWidth={0.5} strokeLinejoin="round">
            <polygon points={l.line} />
            {l.ahead ? <polygon points={l.ahead} fillOpacity={AHEAD_OPACITY} /> : null}
          </g>
        ))}
      </g>
      {byLane.map((l, at) => (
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
              const next = Math.min(lanes.length - 1, Math.max(0, at + (e.key === "ArrowLeft" ? -1 : 1)));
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
