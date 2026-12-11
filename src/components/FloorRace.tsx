"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { floorDepth, floorPoint, floorScale, floorY, FLOOR_TILT, GRID_PX, HORIZON_SHARE, PERSPECTIVE_PX } from "@/lib/grid-room";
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
/** How strongly a bar's still-to-come part is drawn, on toward its projected total past its logo. */
const AHEAD_OPACITY = 0.35;
/** How strongly a wall's sheet of color shows, where it's scored and on ahead of its logo. */
const WALL_OPACITY = 0.38;
const WALL_AHEAD_OPACITY = 0.1;
/** How tall a wall stands for the gap back to the row behind it: just short of it, so no wall (or logo) overlaps the
 * row behind. */
const WALL_REACH = 0.95;
/** How much of the floor's depth a phone's front row may be brought back by, for a wider pair of grid lines to fit. */
const FRONT_GIVE = 0.4;
/** A floor narrower than this (px) is a phone's (the tab bar's, not the header's, see TabBar). */
const PHONE_FLOOR_PX = 744;
/** How many teams a phone's floor shows: those projected the most, for room between their rows. */
const PHONE_ROWS = 8;
const SIN = Math.sin((FLOOR_TILT * Math.PI) / 180);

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
      watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
      return () => watch.disconnect();
    },
    () => getComputedStyle(document.documentElement).getPropertyValue("--page").trim(),
    () => ""
  );
}

/**
 * Every team's score as a wall of light standing on the room's floor, left to right: each team a row across the floor,
 * the one projected the most (its score, till the projections are in) at the back, by the horizon, on down to the one
 * projected the least at the front (on a phone, only the PHONE_ROWS projected the most) — laid on the floor as its own
 * lines are, closing up toward the back and each smaller the further back it is. A team's wall stands on its row's line, as tall as its logo,
 * from one of the floor's own grid lines on the left (the outermost that fits) as far as it's scored: a see-through
 * sheet in its logo's main color (its second, where the main one would be lost on the floor) with glowing edges —
 * yours, for a Commish Pro member, in the neon's pink, cyan and green instead — its logo at its end; then, faint and
 * dashed, on as far as its projected total (what's still to come). The most any team's projected (or has scored past
 * it) reaches the same grid line mirrored on the right, so every wall's measured by the floor and narrows toward the
 * back with it. Each is a button (the arrow keys move along them). `box` is where it's drawn on the screen, in a room
 * `room` big whose horizon is `share` of the way down.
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
  const phone = box.width < PHONE_FLOOR_PX;
  // Each runner's row, from the back: by projected total, most first (two the same, the one given first first) — on a
  // phone's short floor, only the PHONE_ROWS projected the most.
  const rowOf = new Map<number, number>();
  runners
    .map((r, i) => ({ i, by: r.projected ?? r.points }))
    .sort((a, b) => b.by - a.by || a.i - b.i)
    .slice(0, phone ? PHONE_ROWS : undefined)
    .forEach(({ i }, row) => rowOf.set(i, row));
  const kept = runners.map((runner, i) => ({ runner, i })).filter(({ i }) => rowOf.has(i));
  const n = Math.max(1, kept.length);
  const full = Math.max(LEAST_RACE_POINTS, ...kept.map(({ runner: r }) => Math.max(r.points, r.projected ?? 0)));
  // A floor point on the screen, in the box.
  const at = (a: number, d: number): [number, number] => {
    const [x, y] = floorPoint(a, d, W, H, share);
    return [x - box.left, y - box.top];
  };
  const pts = (ps: [number, number][]) => ps.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  // How far across the floor a screen x is, at depth `d`.
  const acrossAt = (x: number, d: number) => (x - W / 2) / floorScale(d);

  // The rows, laid on the floor from its very back, by the horizon (the back row's wall standing up against it), to a
  // front row on the box's bottom (see below for how far apart). The front row's logo no bigger than its row
  // has room for; every other one smaller the further back it is.
  const rFront = Math.max(6, Math.min(18, (box.height / n) * 0.9));
  // (Right at the horizon: the back row's wall standing up over the foot of what's on the back wall is fine.)
  const dB = floorDepth(H * share + 1, H, share);
  const dBottom = floorDepth(box.top + box.height - 2, H, share);
  // Every wall starts on one of the floor's own grid lines running back to the horizon, on the left, and the most points
  // reach the same line mirrored on the right — so the walls are measured by the floor and narrow toward the back with
  // it. The outermost pair that's on the screen at the front row, the front row brought back a little (up to
  // FRONT_GIVE of the floor) where that lets a wider pair in. (Too narrow a floor for any: its width there instead.)
  const half = W / 2 - box.left;
  const reach = Math.min(half - 2, box.width - half - rFront - 2);
  // How far back the front row stands for grid-line pair `k` to be on the screen there (where the floor's that much
  // less spread), and the outermost pair on the screen with it brought back by up to `give` of the floor's depth — -1
  // for none.
  const backFor = (k: number) => {
    const s = reach / ((k + 0.5) * GRID_PX);
    return s <= 1 ? -Infinity : Math.min(dBottom, (PERSPECTIVE_PX * (1 - 1 / s)) / SIN);
  };
  const widest = (give: number) => {
    for (let k = Math.floor(reach / GRID_PX - 0.5); k >= 0; k--) if (backFor(k) >= dBottom - give * (dBottom - dB)) return k;
    return -1;
  };
  // From tablet width up, the outermost pair on the screen at the box's bottom. On a phone's narrow floor, a wider pair
  // where bringing the front row back a little (FRONT_GIVE) would let one in. Either way the front row right down on the
  // box's bottom, by the tab bar, for all the room between the rows there is — on a phone its wall starting (and the
  // longest ending) a hair past the screen's sides, its logo kept on it.
  const line = widest(phone ? FRONT_GIVE : 0);
  const dF = dBottom;
  // The rows apart in the floor's depth by as much as their walls are tall there: further apart toward the back (where
  // the floor's seen closed up) and closer toward the front — evenly apart in -ln(P - d sin) — so the walls overlap the
  // rows behind them alike, front to back, rather than piling up at the back.
  const spread = (d: number) => -Math.log(PERSPECTIVE_PX - d * SIN);
  const depthAt = (q: number) => (PERSPECTIVE_PX - Math.exp(-q)) / SIN;
  const [qB, qF] = [spread(dB), spread(dF)];
  const sF = floorScale(dF);
  // Each row's logo — and so its wall — just short of the gap back to the row behind it (see WALL_REACH), the front
  // row's gap setting them all: the gaps on the screen grow toward the front just as the logos do (see above), so every
  // wall then fits its own gap, none overlapping another.
  // (The back row on the floor's very back, the front row on its front, the rest between: the whole floor used.)
  const rowDepth = (row: number) => depthAt(n > 1 ? qB + ((qF - qB) * row) / (n - 1) : qF);
  const rowY = (row: number) => floorY(rowDepth(row), H, share);
  const rRow = n > 1 ? Math.max(3, Math.min(rFront, ((rowY(n - 1) - rowY(n - 2)) * WALL_REACH) / 2)) : rFront;
  const [a0, a1] =
    line >= 0
      ? [-(line + 0.5) * GRID_PX, (line + 0.5) * GRID_PX]
      : [acrossAt(box.left + 2, dF), acrossAt(box.left + box.width - 2 * rFront - 4, dF)];
  const aOf = (points: number) => a0 + ((a1 - a0) * Math.min(Math.max(points, 0), full)) / full;

  const lanes = kept.map(({ runner, i }) => {
    const row = rowOf.get(i) ?? i;
    // Its row's line in the floor, its logo's size there, and its wall as tall as the logo.
    const d = rowDepth(row);
    const r = Math.max(2.5, (rRow * floorScale(d)) / sF);
    const p = Math.max(0, shown.get(runner.key) ?? 0);
    const [x0, base] = at(a0, d);
    const [xP] = at(aOf(p), d);
    const [xEnd] = at(aOf(Math.max(p, shownProjected.get(runner.key) ?? 0)), d);
    const top = base - 2 * r;
    const wall = (from: number, to: number) => pts([[from, base], [to, base], [to, top], [from, top]]);
    // What's scored, a lit wall standing on the row's line from the grid line to its logo; what's still to come, a
    // faint one on from there to its projected total.
    const scored = xP > x0 ? { body: wall(x0, xP), x0, xP } : null;
    const ahead = xEnd > xP ? { body: wall(xP, xEnd), xEnd } : null;
    const neon = member && !!runner.mine;
    const color = neon
      ? `url(#${id}-neon-ring)`
      : (runner.logo && colorOnFloor(colors.get(runner.logo) ?? [], floorColor)) || "var(--ink-secondary)";
    // Its logo at the end of what it's scored, as tall as the wall.
    const cx = Math.min(Math.max(xP, r + 1), box.width - r - 1);
    const cy = base - r;
    // Its wall's own run from its start to its end, for the neon (along the wall, not up it).
    const trail = neon ? { x1: x0, y1: base, x2: Math.max(xP, xEnd), y2: base } : null;
    return { runner, i, slot: row, cx, cy, r, x0, base, top, scored, ahead, color, trail };
  });
  // Back to front: each row drawn over the ones behind it. The buttons in that order too (the arrow keys go along them).
  const byLane = [...lanes].sort((a, b) => a.slot - b.slot);

  return (
    <svg className="absolute inset-0 h-full w-full overflow-visible" role="group" aria-label={label}>
      <defs>
        {/* The walls' lit edges glowing, as light does. */}
        <filter id={`${id}-glow`} x="-20%" y="-200%" width="140%" height="500%">
          <feGaussianBlur stdDeviation="1.6" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      {/* The neon (a member's own team): its ring corner to corner, its bar start to end. */}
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
            } else if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
              e.preventDefault();
              e.stopPropagation();
              const back = e.key === "ArrowLeft" || e.key === "ArrowUp";
              const next = Math.min(lanes.length - 1, Math.max(0, at + (back ? -1 : 1)));
              (e.currentTarget.parentElement?.querySelectorAll<SVGGElement>("[role=button]")[next])?.focus();
            }
          }}
        >
          <title>{l.runner.label}</title>
          {/* Its wall: a see-through sheet of its color with lit edges — bright where it's scored, faint on ahead. */}
          <g aria-hidden fill={l.trail ? `url(#${id}-neon-trail${l.i})` : l.color} stroke={l.trail ? `url(#${id}-neon-trail${l.i})` : l.color}>
            {l.ahead ? (
              <>
                <polygon points={l.ahead.body} fillOpacity={WALL_AHEAD_OPACITY} stroke="none" />
                <polyline
                  points={`${l.scored ? l.scored.xP : l.x0},${l.top} ${l.ahead.xEnd},${l.top} ${l.ahead.xEnd},${l.base}`}
                  fill="none"
                  strokeOpacity={AHEAD_OPACITY}
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />
              </>
            ) : null}
            {l.scored ? (
              <>
                <polygon points={l.scored.body} fillOpacity={WALL_OPACITY} stroke="none" />
                <g fill="none" strokeWidth={1.5} strokeLinecap="round" filter={`url(#${id}-glow)`}>
                  <line x1={l.scored.x0} y1={l.top} x2={l.scored.xP} y2={l.top} />
                  <line x1={l.scored.x0} y1={l.base} x2={l.scored.xP} y2={l.base} />
                  <line x1={l.scored.x0} y1={l.base} x2={l.scored.x0} y2={l.top} />
                </g>
              </>
            ) : null}
          </g>
          {/* Round it, enough to tap. */}
          <circle cx={l.cx} cy={l.cy} r={Math.max(l.r + 2, 14)} fill="transparent" />
          {/* A ring in its bar's color round its logo, the logo cut to a circle inside it — its initial, with none. */}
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
