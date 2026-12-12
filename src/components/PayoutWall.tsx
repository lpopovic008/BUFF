"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { BoardRow } from "@/components/PayoutBoard";
import type { FloorProject } from "@/components/PayoutGraphs";
import { PERSPECTIVE_PX } from "@/lib/grid-room";
import { formatMoney as money } from "@/lib/payout-plan";

// The payouts on the League Room's back wall and floor (desktop). On the wall, in the middle column: each team's logo
// across the top, a row under them for each week (and the season's awards), each payout a cube standing out of the
// wall in its team's column — scrolled down for more weeks, the wall's foot at the horizon like every column's. On the
// floor: each team's winnings as one bar lying along the floor from the very back of it toward you, under its column,
// made of its payouts end to end, the longest reaching the floor's foot. Pointing at a team (its logo, a cube, its bar)
// picks it out, the rest stepping back.

/** The week-number gutter's width, the logos' row and each week's row (px). */
const GUTTER = 44;
const HEAD = 52;
const LOGO = 34;
const ROW = 50;
/** The biggest cube's side, a share of its square; and how far a cube stands out of the wall, a share of its side. */
const CUBE_FILL = 0.72;
const CUBE_DEPTH = 0.3;
/** The amounts on the cubes: their most size (px), each character's width (in ems), and the room either side. */
const CUBE_FONT = 11;
const CHAR_EM = 0.56;
const FACE_PAD = 3;
/** The bars: how far from the horizon's hinge the back of them is (floor px). */
const BAR_BACK = 2;
/** Room kept under a bar's end, and from the screen's sides (px). */
const TOTAL_ROOM = 6;
const SIDE_ROOM = 8;
/** The total on a bar's end: its most size there (px). */
const TOTAL_FONT = 18;
/** How faint the teams not picked out are. */
const DIM = 0.3;

/** A cube's faces, in the map tags' color: the front full, its sides washed toward the page. */
const FACE = {
  front: "var(--map-tag)",
  side: "color-mix(in srgb, var(--map-tag) 80%, var(--page))",
  under: "color-mix(in srgb, var(--map-tag) 64%, var(--page))",
  top: "color-mix(in srgb, var(--map-tag) 68%, var(--page))",
};

type Stretch = "regular" | "playoffs" | "season";

const pts = (ps: [number, number][]) => ps.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");

export function PayoutWall({
  rows,
  weeks,
  hasSeason,
  regularSeasonWeeks,
  logos,
  wall,
  room,
  horizon,
  project,
  depthAt,
  front,
  foot,
  rise,
  labels,
}: {
  rows: BoardRow[];
  weeks: number[];
  hasSeason: boolean;
  regularSeasonWeeks: number;
  /** Each team's logo, by roster. */
  logos: Map<number, string | null>;
  /** The middle column of the back wall (its top as CSS, its left and width in px). */
  wall: { top: string; left: number; width: number };
  room: { width: number; height: number };
  /** The horizon (screen y): the wall's foot, the floor's back. */
  horizon: number;
  /** A floor point (`across` from the middle, `d` back from the hinge, `h` up off it) on the screen. */
  project: FloorProject;
  /** How far back from the hinge the floor is at screen y. */
  depthAt: (y: number) => number;
  /** How far back from the hinge the floor's foot is (floor px), and where it is on the screen. */
  front: number;
  foot: number;
  rise: number;
  labels: number;
}) {
  const RW = room.width;
  const n = Math.max(1, rows.length);
  const colW = (wall.width - GUTTER) / n;
  const columnX = (j: number) => wall.left + GUTTER + colW * (j + 0.5);
  const steps = [...weeks.map((w) => ({ label: String(w), week: w as number | null })), ...(hasSeason ? [{ label: "Season", week: null }] : [])];
  const stretchOf = (k: number): Stretch => (k >= weeks.length ? "season" : weeks[k] > regularSeasonWeeks ? "playoffs" : "regular");
  const cellsOf = (r: BoardRow) => [...r.weeks, ...(hasSeason && r.season ? [r.season] : [])];

  // Each stretch's cubes sized against its biggest: a face's area with its amount, never too small for it to fit on.
  const biggest = new Map<Stretch, number>();
  rows.forEach((r) => cellsOf(r).forEach((c, k) => c.amount > 0 && biggest.set(stretchOf(k), Math.max(biggest.get(stretchOf(k)) ?? 0, c.amount))));
  const most = Math.min(colW, ROW) * CUBE_FILL;
  const fits = (amount: number) => money(amount).length * CHAR_EM * CUBE_FONT * 0.8 + 2 * FACE_PAD;
  const sideOf = (amount: number, k: number) => Math.min(most, Math.max(fits(amount), most * Math.sqrt(amount / (biggest.get(stretchOf(k)) || amount))));

  // The list's top on the screen, and how far it's scrolled: the cubes stand out of the wall toward you, seen from the
  // horizon's middle (the room's eye), so where each is on the screen says which of its sides show.
  const list = useRef<HTMLDivElement>(null);
  const [listTop, setListTop] = useState(0);
  const [scroll, setScroll] = useState(0);
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const measure = () => setListTop(el.getBoundingClientRect().top);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  // The team picked out: pointed at on the wall (a logo, a cube's column), or at its bar on the floor.
  const [wallHot, setWallHot] = useState<number | null>(null);
  const [floorHot, setFloorHot] = useState<number | null>(null);
  const hot = wallHot ?? floorHot;
  const shade = (key: number) => (hot == null || hot === key ? 1 : DIM);

  // The bars: each team's payouts end to end, the longest reaching the floor's foot.
  const totals = rows.map((r) => cellsOf(r).reduce((s, c) => s + (c.pending ? 0 : c.amount), 0));
  // Each bar as big across as the smallest cube on the wall, and as tall — that cube drawn out along the floor (floor px,
  // the wall's own px at the floor's back).
  const sides = rows.flatMap((r) => cellsOf(r).flatMap((c, k) => (!c.pending && c.amount > 0 ? [sideOf(c.amount, k)] : [])));
  const barW = sides.length ? Math.min(...sides) : most / 2;
  const BAR_TALL = barW;
  // As long as lets the longest reach as near as it can: the floor's foot, its total under it, or where it'd leave the
  // screen's side as it spreads out toward you.
  const nearest = Math.min(front, depthAt(foot - TOTAL_ROOM));
  const reachOf = (j: number) => {
    const out = Math.abs(columnX(j) - RW / 2) + barW / 2;
    // Whether the bar's outer edge — its top's, raised off the floor, spreading out the most — is still on the screen
    // with its end `d` back from the hinge.
    const onScreen = (d: number) => Math.abs(project(out, d, BAR_TALL)[0] - RW / 2) <= RW / 2 - SIDE_ROOM;
    if (onScreen(nearest)) return nearest;
    if (!onScreen(BAR_BACK)) return BAR_BACK;
    let [lo, hi] = [BAR_BACK, nearest];
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      if (onScreen(mid)) lo = mid;
      else hi = mid;
    }
    return lo;
  };
  const perDollar = rise * Math.min(...rows.map((_, j) => (totals[j] > 0 ? Math.max(0, reachOf(j) - BAR_BACK) / totals[j] : Infinity)), Infinity);
  useEffect(() => {
    const pick = (e: PointerEvent) => {
      if (e.clientY <= horizon) return setFloorHot(null);
      const d = depthAt(e.clientY);
      const [, , s] = project(0, d, 0);
      // The nearest bar across, as drawn: its top raised off the floor and its side toward the middle counted too.
      let found: { key: number; gap: number } | null = null;
      rows.forEach((r, j) => {
        if (d > BAR_BACK + totals[j] * perDollar + BAR_TALL) return;
        const gap = Math.abs(e.clientX - (RW / 2 + (columnX(j) - RW / 2) * s)) / s;
        if (gap <= barW / 2 + 2 * BAR_TALL && (!found || gap < found.gap)) found = { key: r.key, gap };
      });
      setFloorHot((found as { key: number } | null)?.key ?? null);
    };
    window.addEventListener("pointermove", pick);
    window.addEventListener("pointerdown", pick);
    return () => {
      window.removeEventListener("pointermove", pick);
      window.removeEventListener("pointerdown", pick);
    };
    // columnX and totals follow from what's listed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, horizon, depthAt, project, perDollar, barW, RW, wall.left, colW]);

  const vp: [number, number] = [RW / 2, horizon];
  /** A cube of side `a` standing out of the wall at screen (`cx`, `cy`): its sides that face the eye, then its front. */
  const wallCube = (cx: number, cy: number, a: number) => {
    const k = PERSPECTIVE_PX / (PERSPECTIVE_PX - a * CUBE_DEPTH);
    const out = ([x, y]: [number, number]): [number, number] => [vp[0] + (x - vp[0]) * k, vp[1] + (y - vp[1]) * k];
    const [x0, x1, y0, y1] = [cx - a / 2, cx + a / 2, cy - a / 2, cy + a / 2];
    const corners: [number, number][] = [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ];
    const lid = corners.map(out);
    const sides: { points: [number, number][]; fill: string }[] = [];
    if (vp[1] > y1) sides.push({ points: [corners[3], corners[2], lid[2], lid[3]], fill: FACE.under });
    if (vp[1] < y0) sides.push({ points: [corners[0], corners[1], lid[1], lid[0]], fill: FACE.top });
    if (vp[0] < x0) sides.push({ points: [corners[0], corners[3], lid[3], lid[0]], fill: FACE.side });
    if (vp[0] > x1) sides.push({ points: [corners[1], corners[2], lid[2], lid[1]], fill: FACE.side });
    return { sides, lid };
  };

  // The bars on the floor, each piece a box lying along it: its side toward the middle, its top, its near end.
  const bars = rows.map((r, j) => {
    const across = columnX(j) - RW / 2;
    const [xa, xb] = [across - barW / 2, across + barW / 2];
    const h = BAR_TALL * Math.min(1, rise * 2);
    let d = BAR_BACK;
    const pieces = cellsOf(r)
      .map((c, k) => ({ c, k }))
      .filter(({ c }) => !c.pending && c.amount > 0)
      .map(({ c, k }) => {
        const [d0, d1] = [d, d + c.amount * perDollar];
        d = d1;
        const P = (x: number, dd: number, hh: number): [number, number] => {
          const [sx, sy] = project(x, dd, hh);
          return [sx, sy];
        };
        const inner = across > 0 ? xa : xb;
        return (
          <g key={k}>
            <title>{`${r.name}: ${money(c.amount)}, ${steps[k].week == null ? "season" : `week ${steps[k].week}`}`}</title>
            <polygon points={pts([P(inner, d0, 0), P(inner, d1, 0), P(inner, d1, h), P(inner, d0, h)])} style={{ fill: FACE.side, stroke: "var(--page)", strokeWidth: 0.75 }} />
            <polygon points={pts([P(xa, d0, h), P(xb, d0, h), P(xb, d1, h), P(xa, d1, h)])} style={{ fill: FACE.top, stroke: "var(--page)", strokeWidth: 0.75 }} />
            <polygon points={pts([P(xa, d1, 0), P(xb, d1, 0), P(xb, d1, h), P(xa, d1, h)])} style={{ fill: FACE.front, stroke: "var(--page)", strokeWidth: 0.75 }} />
          </g>
        );
      });
    // The total on the bar's near end, its face: as big as fits on it.
    const [tx, ty, ts] = project(across, d, h / 2);
    const face = barW * ts;
    const totalSize = Math.min(TOTAL_FONT, h * ts * 0.5, (face - 2 * FACE_PAD * ts) / (money(totals[j]).length * CHAR_EM));
    return (
      <g key={r.key} style={{ opacity: shade(r.key), transition: "opacity 150ms" }}>
        {pieces}
        {totals[j] > 0 ? (
          <text
            x={tx}
            y={ty}
            fontSize={Math.max(5, totalSize)}
            textAnchor="middle"
            dominantBaseline="central"
            className="tabular-nums"
            style={{ fill: "var(--map-tag-ink)", fontWeight: 700, opacity: labels }}
          >
            {money(totals[j])}
          </text>
        ) : null}
      </g>
    );
  });

  const live = weeks.findIndex((_, i) => rows.some((r) => r.weeks[i]?.live));
  const grid = { gridTemplateColumns: `${GUTTER}px repeat(${n}, minmax(0, 1fr))` };

  return (
    <>
      {/* The wall: the logos across the top, a week a row under them, scrolled within the column down to the horizon. */}
      <div
        data-floor-ui
        className="fixed z-0 flex flex-col"
        style={{ top: wall.top, left: wall.left, width: wall.width, height: `calc(${horizon}px - (${wall.top}))`, opacity: Math.min(1, rise * 2) }}
        onPointerLeave={() => setWallHot(null)}
      >
        <div className="grid shrink-0 items-center" style={{ ...grid, height: HEAD }}>
          <span />
          {rows.map((r) => {
            const logo = logos.get(r.key) ?? null;
            return (
              <span key={r.key} className="flex justify-center" style={{ opacity: shade(r.key) }} title={r.name} onPointerEnter={() => setWallHot(r.key)}>
                <span className="flex items-center justify-center overflow-hidden rounded-full border border-grid bg-page" style={{ width: LOGO, height: LOGO }}>
                  {logo ? (
                    // eslint-disable-next-line @next/next/no-img-element -- a remote Sleeper avatar on a static export
                    <img src={logo} alt={r.name} className="h-full w-full object-cover" />
                  ) : (
                    <span className="text-sm font-extrabold uppercase text-ink-primary">{r.name.charAt(0)}</span>
                  )}
                </span>
              </span>
            );
          })}
        </div>
        {/* The weeks, scrolled within the column under the logos, down to the horizon. */}
        <div
          ref={list}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          onScroll={(e) => setScroll(e.currentTarget.scrollTop)}
        >
        {steps.map((step, i) => (
          <div key={step.label} className={`grid items-center ${i === live ? "bg-[color-mix(in_srgb,var(--map-tag)_8%,transparent)]" : ""}`} style={{ ...grid, height: ROW }}>
            <span className={`flex flex-col text-[0.6875rem] leading-tight tabular-nums ${i === live ? "font-bold text-ink-primary" : "text-ink-muted"}`}>
              <span className={step.week == null ? "text-[0.5625rem] uppercase tracking-wider" : ""}>{step.week == null ? step.label : `W${step.label}`}</span>
              {i === live ? <span className="text-[0.5625rem] font-semibold uppercase tracking-wider">Live</span> : null}
            </span>
            {rows.map((r, j) => {
              const c = cellsOf(r)[i];
              const cy = listTop + i * ROW + ROW / 2 - scroll;
              const cx = columnX(j);
              const ox = cx - colW / 2;
              const oy = cy - ROW / 2;
              const has = c && !c.pending && c.amount > 0;
              const a = has ? sideOf(c.amount, i) * (0.4 + 0.6 * Math.min(1, rise * 1.5)) : 0;
              const cube = has ? wallCube(cx, cy, a) : null;
              const size = has ? Math.min(CUBE_FONT, (a - 2 * FACE_PAD) / (money(c.amount).length * CHAR_EM)) : 0;
              const [fx, fy] = cube ? [(cube.lid[0][0] + cube.lid[2][0]) / 2, (cube.lid[0][1] + cube.lid[2][1]) / 2] : [0, 0];
              return (
                <span key={r.key} className="relative h-full" style={{ opacity: shade(r.key) }} title={c?.title} onPointerEnter={() => setWallHot(r.key)}>
                  <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" viewBox={`${ox} ${oy} ${colW} ${ROW}`} aria-hidden>
                    {cube ? (
                      <g style={{ opacity: c.live ? 0.7 : 1 }}>
                        {cube.sides.map((f, s) => (
                          <polygon key={s} points={pts(f.points)} style={{ fill: f.fill, stroke: "var(--page)", strokeWidth: 0.75, strokeLinejoin: "round" }} />
                        ))}
                        <polygon points={pts(cube.lid)} style={{ fill: FACE.front, stroke: "var(--page)", strokeWidth: 0.75, strokeLinejoin: "round" }} />
                        <text
                          x={fx}
                          y={fy}
                          fontSize={Math.max(6, size)}
                          textAnchor="middle"
                          dominantBaseline="central"
                          className="tabular-nums"
                          style={{ fill: "var(--map-tag-ink)", fontWeight: 700, fontStyle: c.live ? "italic" : undefined, opacity: labels }}
                        >
                          {money(c.amount)}
                        </text>
                      </g>
                    ) : (
                      <circle cx={cx} cy={cy} r={1.6} style={{ fill: "var(--ink-muted)" }} />
                    )}
                  </svg>
                </span>
              );
            })}
          </div>
        ))}
        </div>
      </div>
      {/* The floor: each team's bar, from the very back of it toward you — over the wall's foot, in front of it. */}
      <svg className="pointer-events-none fixed inset-0 z-[1] h-full w-full" aria-label="Each team's payouts so far as a bar along the floor, its payouts end to end" role="img">
        {bars}
      </svg>
    </>
  );
}
