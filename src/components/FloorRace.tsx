"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { floorDepth, floorPoint, floorScale, FLOOR_TILT, HORIZON_SHARE, PERSPECTIVE_PX } from "@/lib/grid-room";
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
/** How much of its row a bar takes up, front to back — skinny, the rest room between them. */
const BAR_SHARE = 0.32;
/** How high a bar's scored part stands off the floor, for how deep it is: the floor seen so nearly edge on, about as tall on
 * the screen as it is deep there — a low slab on it. */
const BAR_HEIGHT = 0.15;
/** A floor this wide (px) or wider has the arrows at its sides (from tablet width up), and the room they take there. */
const WIDE_FLOOR_PX = 700;
const ARROWS_PX = 96;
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
 * Every team's score as a bar laid on the room's floor, left to right: each team a row across the floor, the one
 * projected the most (its score, till the projections are in) at the back, by the horizon, on down to the one projected
 * the least at the front — laid on the floor as its own lines are, evenly apart in its depth, closing up toward the
 * back and each smaller the further back it is. A
 * team's bar runs from the floor's left edge as far as it's scored, in its logo's main color (its second, where the main
 * one would be lost on the floor) — yours, for a Commish Pro member, in the neon's pink, cyan and green instead —
 * standing up off the floor as a solid block (points confirmed from the games), its logo at its end; then, flat on the
 * floor and dimmer, on as far as its projected total (what's still to come). Every bar starts on the same line of the
 * floor and runs across it in the floor's own measure — the floor's width at the front row standing for the most any
 * team's projected (or has scored past it) — so they're part of the floor, narrowing toward the back with it. Each
 * is a button (the arrow keys move along them). `box` is where it's drawn on the screen, in a
 * room `room` big whose horizon is `share` of the way down.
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
  // Room kept at either side of the floor: the arrows' (see FloorArrows), where they are.
  const edge = box.width >= WIDE_FLOOR_PX ? ARROWS_PX : 2;
  const full = Math.max(LEAST_RACE_POINTS, ...runners.map((r) => Math.max(r.points, r.projected ?? 0)));
  // A floor point on the screen, `h` up off the floor, in the box (see LeagueRoomFloor's standing).
  const hinge = H * share;
  const at = (a: number, d: number, h = 0): [number, number] => {
    if (h === 0) {
      const [x, y] = floorPoint(a, d, W, H, share);
      return [x - box.left, y - box.top];
    }
    const toward = Math.min(d * SIN + h * COS, PERSPECTIVE_PX * 0.97);
    const k = PERSPECTIVE_PX / (PERSPECTIVE_PX - toward);
    return [W / 2 + a * k - box.left, hinge + (d * COS - h * SIN) * k - box.top];
  };
  const pts = (ps: [number, number][]) => ps.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  // How far across the floor a screen x is, at depth `d`.
  const acrossAt = (x: number, d: number) => (x - W / 2) / floorScale(d);

  // Each runner's row, from the back: by projected total, most first (two the same, the one given first first).
  const rowOf = new Map<number, number>();
  runners
    .map((r, i) => ({ i, by: r.projected ?? r.points }))
    .sort((a, b) => b.by - a.by || a.i - b.i)
    .forEach(({ i }, row) => rowOf.set(i, row));

  // The rows, laid on the floor as its own lines are: evenly apart in its depth, from just in front of the horizon to
  // the front row, a logo's room short of the box's bottom — so they close up toward the back, as the floor's grid
  // does. The front row's logo as big as its row has room for; every other one smaller the further back it is.
  const rFront = Math.max(6, Math.min(18, (box.height / n) * 0.9));
  const dB = floorDepth(box.top, H, share);
  const dF = floorDepth(box.top + box.height - rFront - 2, H, share);
  const step = Math.max(0, dF - dB) / n;
  const sF = floorScale(dF);
  // Every bar starts on the same line of the floor and runs across it, the floor's width at the front row standing for
  // the most points (short of a logo's room at the end, and on a floor wide enough for the arrows, clear of them) —
  // narrowing toward the back with the floor itself.
  const a0 = acrossAt(box.left + edge, dF);
  const a1 = acrossAt(box.left + box.width - edge - 2 * rFront - 4, dF);
  const aOf = (points: number) => a0 + ((a1 - a0) * Math.min(Math.max(points, 0), full)) / full;
  // Skinny: a third of its row's depth; and what's scored standing just up off the floor (see BAR_HEIGHT).
  const t = step * BAR_SHARE;
  const h = t * BAR_HEIGHT;

  const lanes = runners.map((runner, i) => {
    const row = rowOf.get(i) ?? i;
    // Its row's depth in the floor, and its bar's back and front edges.
    const d = dB + step * (row + 1);
    const [dFar, dNear] = [d - t / 2, d + t / 2];
    const r = Math.max(3, (rFront * floorScale(d)) / sF);
    const p = Math.max(0, shown.get(runner.key) ?? 0);
    const aP = aOf(p);
    const aEnd = aOf(Math.max(p, shownProjected.get(runner.key) ?? 0));
    // What's scored, a solid block standing up off the floor — its top, its front, and its end where that faces you.
    const [xP] = at(aP, d);
    const scored =
      aP > a0
        ? {
            top: pts([at(a0, dFar, h), at(aP, dFar, h), at(aP, dNear, h), at(a0, dNear, h)]),
            front: pts([at(a0, dNear, 0), at(aP, dNear, 0), at(aP, dNear, h), at(a0, dNear, h)]),
            end: xP + box.left < W / 2 ? pts([at(aP, dNear, 0), at(aP, dFar, 0), at(aP, dFar, h), at(aP, dNear, h)]) : null,
          }
        : null;
    // What's still to come, flat on the floor and dimmer.
    const ahead = aEnd > aP ? pts([at(aP, dFar), at(aEnd, dFar), at(aEnd, dNear), at(aP, dNear)]) : null;
    const neon = member && !!runner.mine;
    const color = neon
      ? `url(#${id}-neon-ring)`
      : (runner.logo && colorOnFloor(colors.get(runner.logo) ?? [], floorColor)) || "var(--ink-secondary)";
    // Its logo standing at the end of what it's scored, on the bar's top.
    const [tx, ty] = at(aP, d, h);
    const cx = Math.min(Math.max(tx + r * 0.6, r + 1), box.width - r - 1);
    const cy = Math.min(Math.max(ty - r * 0.4, r + 1), box.height - r - 1);
    // Its bar's own run from its start to its end, for the neon (along the bar, not across it).
    const [bx, by] = at(a0, d);
    const [ex, ey] = at(Math.max(aP, aEnd), d);
    const trail = neon ? { x1: bx, y1: by, x2: ex, y2: ey } : null;
    return { runner, i, slot: row, cx, cy, r, scored, ahead, color, trail };
  });
  // Back to front: each row drawn over the ones behind it. The buttons in that order too (the arrow keys go along them).
  const byLane = [...lanes].sort((a, b) => a.slot - b.slot);
  // The line on the floor every bar starts from, back to front.
  const [startT, startB] = [at(a0, dB + step * 0.5), at(a0, dF + t)];

  return (
    <svg className="absolute inset-0 h-full w-full overflow-visible" role="group" aria-label={label}>
      <line x1={startT[0]} y1={startT[1]} x2={startB[0]} y2={startB[1]} stroke="var(--ink-secondary)" strokeOpacity={0.35} strokeWidth={1} aria-hidden />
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
          {/* Its bar: what's still to come flat on the floor, then what's scored standing up off it — its end and front
              shaded darker than its top, as lit from above. */}
          <g aria-hidden fill={l.trail ? `url(#${id}-neon-trail${l.i})` : l.color} stroke="var(--page)" strokeOpacity={0.5} strokeWidth={0.5} strokeLinejoin="round">
            {l.ahead ? <polygon points={l.ahead} fillOpacity={AHEAD_OPACITY} /> : null}
            {l.scored ? (
              <>
                {l.scored.end ? (
                  <>
                    <polygon points={l.scored.end} />
                    <polygon points={l.scored.end} fill="#000" fillOpacity={0.2} stroke="none" />
                  </>
                ) : null}
                <polygon points={l.scored.front} />
                <polygon points={l.scored.front} fill="#000" fillOpacity={0.35} stroke="none" />
                <polygon points={l.scored.top} />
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
