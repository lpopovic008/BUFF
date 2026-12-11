"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { floorDepth, floorScale, FLOOR_TILT, HORIZON_SHARE, PERSPECTIVE_PX } from "@/lib/grid-room";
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
const SIN = Math.sin((FLOOR_TILT * Math.PI) / 180);
const COS = Math.cos((FLOOR_TILT * Math.PI) / 180);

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
 * Every team's score as a wall of light standing on the room's floor, running from the front of the floor (the screen's
 * bottom) back toward the horizon as far as it's scored: each team a lane, by projected total (its score, till the
 * projections are in), the least on the left to the most on the right — laid on the floor in its perspective,
 * closing in toward the back. A team's wall stands as tall as its logo, a see-through sheet in its logo's main color
 * (its second, where the main one would be lost on the floor) with glowing edges — yours, for a Commish Pro member, in
 * the neon's pink, cyan and green instead — its logo at its far end; then, faint and dashed, on back as far as its
 * projected total (what's still to come). The back of the floor — the horizon — stands for the most any team's
 * projected (or has scored past it), so the leader's wall can run the floor's whole depth. Each is a button (the arrow
 * keys move along them). `box` is where it's drawn on the screen, in a room `room` big whose horizon is `share` of the
 * way down.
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
  const full = Math.max(LEAST_RACE_POINTS, ...runners.map((r) => Math.max(r.points, r.projected ?? 0)));
  const pts = (ps: [number, number][]) => ps.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  // How far across the floor a screen x is, at depth `d`.
  const acrossAt = (x: number, d: number) => (x - W / 2) / floorScale(d);

  // A floor point on the screen, `h` up off the floor, in the box (see LeagueRoomFloor's standing).
  const hinge = H * share;
  const up = (a: number, d: number, h: number): [number, number] => {
    const toward = Math.min(d * SIN + h * COS, PERSPECTIVE_PX * 0.97);
    const k = PERSPECTIVE_PX / (PERSPECTIVE_PX - toward);
    return [W / 2 + a * k - box.left, hinge + (d * COS - h * SIN) * k - box.top];
  };

  // Each runner's lane, from the left: by projected total (its score, till the projections are in), least first — the
  // most projected on the right — what it's scored settling a tie, then the one given first further left.
  const laneOf = new Map<number, number>();
  runners
    .map((r, i) => ({ i, points: r.points, projected: r.projected ?? r.points }))
    .sort((a, b) => a.projected - b.projected || a.points - b.points || b.i - a.i)
    .forEach(({ i }, lane) => laneOf.set(i, lane));

  // The floor from its front, on the box's bottom, where every wall starts, to its very back, by the horizon, which
  // stands for the most points. The lanes evenly across it there, each logo as big as its lane has room for at the front
  // (a wall's as tall as its logo, standing the same height all the way back, so smaller there as the floor is).
  const dB = floorDepth(H * share + 1, H, share);
  const rFront = Math.max(5, Math.min(18, (box.width / n) * 0.36));
  const dF = floorDepth(box.top + box.height - 2, H, share);
  const sF = floorScale(dF);
  const [aL, aR] = [acrossAt(box.left + rFront + 2, dF), acrossAt(box.left + box.width - rFront - 2, dF)];
  const laneW = (aR - aL) / n;
  // A logo's radius, and so a wall's height, on the floor (the screen's at the front, as the floor magnifies it there).
  const R = rFront / sF;
  const dOf = (points: number) => dF - ((dF - dB) * Math.min(Math.max(points, 0), full)) / full;

  const lanes = runners.map((runner, i) => {
    const lane = laneOf.get(i) ?? i;
    const a = aL + laneW * (lane + 0.5);
    const p = Math.max(0, shown.get(runner.key) ?? 0);
    const dP = dOf(p);
    const dEnd = dOf(Math.max(p, shownProjected.get(runner.key) ?? 0));
    // A wall along its lane, standing as tall as its logo: from `from` to `to` in the floor's depth.
    const corners = (from: number, to: number) => ({
      backBase: up(a, from, 0),
      frontBase: up(a, to, 0),
      frontTop: up(a, to, 2 * R),
      backTop: up(a, from, 2 * R),
    });
    const wall = (c: ReturnType<typeof corners>) => pts([c.backBase, c.frontBase, c.frontTop, c.backTop]);
    // What's scored, a lit wall from the front of the floor back to its logo; what's still to come, a faint one on
    // back from there to its projected total.
    const s0 = dP < dF ? corners(dP, dF) : null;
    const scored = s0 ? { body: wall(s0), ...s0 } : null;
    const a0 = dEnd < dP ? corners(dEnd, dP) : null;
    const ahead = a0 ? { body: wall(a0), ...a0 } : null;
    const neon = member && !!runner.mine;
    const color = neon
      ? `url(#${id}-neon-ring)`
      : (runner.logo && colorOnFloor(colors.get(runner.logo) ?? [], floorColor)) || "var(--ink-secondary)";
    // Its logo standing at the far end of what it's scored, as tall as the wall there.
    const r = Math.max(2.5, R * floorScale(dP));
    const [tx, ty] = up(a, dP, R);
    const cx = Math.min(Math.max(tx, r + 1), box.width - r - 1);
    const cy = Math.min(ty, box.height - r - 1);
    // Its wall's own run from the front to its end, for the neon (along the wall, not up it).
    const [bx, by] = up(a, dF, 0);
    const [ex, ey] = up(a, Math.min(dP, dEnd), 0);
    const trail = neon ? { x1: bx, y1: by, x2: ex, y2: ey } : null;
    return { runner, i, slot: lane, across: a, cx, cy, r, scored, ahead, color, trail };
  });
  // The outermost lanes drawn first, those nearer the middle over them (as they lean in toward it, going back).
  const drawn = [...lanes].sort((p, q) => Math.abs(q.across) - Math.abs(p.across));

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
      {drawn.map((l) => (
        <g
          key={l.runner.key}
          role="button"
          tabIndex={0}
          data-lane={l.slot}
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
              // Along the lanes as they stand, left to right.
              const back = e.key === "ArrowLeft" || e.key === "ArrowDown";
              const next = Math.min(lanes.length - 1, Math.max(0, l.slot + (back ? -1 : 1)));
              e.currentTarget.parentElement?.querySelector<SVGGElement>(`[data-lane="${next}"]`)?.focus();
            }
          }}
        >
          <title>{l.runner.label}</title>
          {/* Its wall: a see-through sheet of its color with lit edges — bright where it's scored, faint and dashed on
              ahead. */}
          <g aria-hidden fill={l.trail ? `url(#${id}-neon-trail${l.i})` : l.color} stroke={l.trail ? `url(#${id}-neon-trail${l.i})` : l.color}>
            {l.ahead ? (
              <>
                <polygon points={l.ahead.body} fillOpacity={WALL_AHEAD_OPACITY} stroke="none" />
                <polyline
                  points={pts([l.ahead.frontTop, l.ahead.backTop, l.ahead.backBase])}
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
                <g fill="none" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" filter={`url(#${id}-glow)`}>
                  <polyline points={pts([l.scored.frontTop, l.scored.backTop, l.scored.backBase, l.scored.frontBase])} />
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
