"use client";

import { useEffect, useState } from "react";
import type { BoardRow } from "@/components/PayoutBoard";
import { formatMoney as money } from "@/lib/payout-plan";

// The payouts as line graphs on the League Room's floor (desktop): a row for each team, as the cubes' table has, each
// row a plane of its own standing up off the floor along its line — the season left to right across it, the team's
// winnings so far up it, from nothing at its left end. Pointed at (or tapped), a week shows as a plane of its own
// standing across all of theirs, front to back, through every graph's point that week, each with what it had won by then.

/** Floor point (`across`, `d` back from the horizon's hinge), `h` up off it, on the screen: [x, y, scale]. */
export type FloorProject = (across: number, d: number, h: number) => [number, number, number];

/** How faint the nearest and farthest graphs' lines are drawn, and their planes (under the line) and feet. */
const NEAR_LINE = 0.95;
const FAR_LINE = 0.45;
const AREA_OPACITY = 0.05;
const FOOT_OPACITY = 0.16;
/** The week's plane, and the line through its points. */
const WEEK_FILL = 0.07;
const WEEK_EDGE = 0.35;
/** How far from a week's line (screen px) the pointer still picks it. */
const PICK_PX = 60;
/** The amounts' size (px), grown with the perspective up to this much. */
const LABEL_PX = 10;
const MOST_GROW = 1.5;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (t: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, t));

export function PayoutGraphs({
  rows,
  weeks,
  hasSeason,
  project,
  lines,
  left,
  width,
  height,
  rise,
  labels,
}: {
  rows: BoardRow[];
  weeks: number[];
  hasSeason: boolean;
  project: FloorProject;
  /** Each row's line on the floor, how far back from the horizon's hinge (floor px), back row first. */
  lines: number[];
  /** Where the graphs start across the floor, and how wide they are (floor px). */
  left: number;
  width: number;
  /** How tall the planes stand, for the most anyone's won (floor px). */
  height: number;
  /** How far up the lines have come, and the words in (0 to 1). */
  rise: number;
  labels: number;
}) {
  // Each step along the graphs: the start, then after each week (and the season's awards).
  const steps = ["Start", ...weeks.map((w) => `Week ${w}`), ...(hasSeason ? ["Season"] : [])];
  const last = steps.length - 1;
  const xOf = (k: number) => left + (width * k) / Math.max(1, last);
  // Each team's winnings so far at each step, as far as the season's been decided.
  const runs = rows.map((r) => {
    const cells = [...r.weeks, ...(hasSeason && r.season ? [r.season] : [])];
    const sums = [0];
    for (const c of cells) {
      if (c.pending) break;
      sums.push(sums[sums.length - 1] + c.amount);
    }
    return sums;
  });
  const most = Math.max(1, ...runs.map((s) => s[s.length - 1]));
  const hOf = (amount: number) => (amount / most) * height * rise;

  // The week pointed at (or tapped): the one whose line, standing up off the floor in some row, it's nearest.
  const [picked, setPicked] = useState<number | null>(null);
  useEffect(() => {
    const pick = (e: PointerEvent) => {
      let best: { k: number; gap: number } | null = null;
      lines.forEach((d) => {
        for (let k = 0; k <= last; k++) {
          const [x, y0] = project(xOf(k), d, 0);
          const [, y1] = project(xOf(k), d, height);
          const dy = e.clientY < y1 ? y1 - e.clientY : e.clientY > y0 ? e.clientY - y0 : 0;
          const gap = Math.hypot(e.clientX - x, dy);
          if (!best || gap < best.gap) best = { k, gap };
        }
      });
      const found = best as { k: number; gap: number } | null;
      setPicked(found && found.gap <= PICK_PX ? found.k : null);
    };
    const clear = () => setPicked(null);
    window.addEventListener("pointermove", pick);
    window.addEventListener("pointerdown", pick);
    document.documentElement.addEventListener("pointerleave", clear);
    return () => {
      window.removeEventListener("pointermove", pick);
      window.removeEventListener("pointerdown", pick);
      document.documentElement.removeEventListener("pointerleave", clear);
    };
    // xOf follows from left, width and last.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, project, left, width, last, height]);

  const pt = (across: number, d: number, h: number) => {
    const [x, y] = project(across, d, h);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  };
  const n = lines.length;
  const far = (i: number) => (n > 1 ? i / (n - 1) : 1);

  const graphs = runs.map((sums, i) => {
    const d = lines[i];
    if (d == null) return null;
    const line = sums.map((v, k) => pt(xOf(k), d, hOf(v))).join(" ");
    const end = sums.length - 1;
    const area = `${line} ${pt(xOf(end), d, 0)} ${pt(xOf(0), d, 0)}`;
    const [ex, ey, es] = project(xOf(end), d, hOf(sums[end]));
    const opacity = lerp(FAR_LINE, NEAR_LINE, far(i));
    return (
      <g key={rows[i].key}>
        <title>{`${rows[i].name}: ${money(sums[end])} won`}</title>
        {/* Its plane's foot along the floor, the whole season across. */}
        <polyline points={`${pt(xOf(0), d, 0)} ${pt(xOf(last), d, 0)}`} style={{ stroke: "var(--ink-primary)", strokeOpacity: FOOT_OPACITY, strokeWidth: 1, fill: "none" }} />
        <polygon points={area} style={{ fill: "var(--ink-primary)", fillOpacity: AREA_OPACITY * rise }} />
        <polyline points={line} style={{ stroke: "var(--ink-primary)", strokeOpacity: opacity, strokeWidth: 1.5, fill: "none", strokeLinejoin: "round", strokeLinecap: "round" }} />
        <circle cx={ex} cy={ey} r={clamp(1.6 * es, 1.6, 3)} style={{ fill: "var(--ink-primary)", fillOpacity: opacity }} />
      </g>
    );
  });

  // The week's plane, standing across all the graphs at its step, as tall as theirs: its edge, and the line through each
  // graph's point there — each point marked, what it had won by then beside it.
  let week = null;
  if (picked != null && n > 0) {
    const x = xOf(picked);
    const [back, front] = [lines[0], lines[n - 1]];
    const plane = [pt(x, back, 0), pt(x, front, 0), pt(x, front, height), pt(x, back, height)].join(" ");
    const points = runs.flatMap((sums, i) => (picked < sums.length ? [{ i, v: sums[picked], at: project(x, lines[i], hOf(sums[picked])) }] : []));
    const [tx, ty] = project(x, back, height);
    // Each amount beside its point, nearest first — one that would run into one already placed left out (its point's
    // title still says it).
    const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];
    const shown = new Set<number>();
    for (const { i, v, at } of [...points].reverse()) {
      const grow = clamp(at[2], 1, MOST_GROW);
      const size = LABEL_PX * grow;
      const box = { x0: at[0] + 5 * grow, x1: at[0] + 5 * grow + money(v).length * size * 0.62, y0: at[1] - size * 0.6, y1: at[1] + size * 0.6 };
      if (placed.some((b) => box.x0 < b.x1 && box.x1 > b.x0 && box.y0 < b.y1 && box.y1 > b.y0)) continue;
      placed.push(box);
      shown.add(i);
    }
    week = (
      <g>
        <polygon points={plane} style={{ fill: "var(--ink-primary)", fillOpacity: WEEK_FILL, stroke: "var(--ink-primary)", strokeOpacity: WEEK_EDGE, strokeWidth: 1, strokeLinejoin: "round" }} />
        {points.length > 1 ? (
          <polyline points={points.map((p) => `${p.at[0].toFixed(1)},${p.at[1].toFixed(1)}`).join(" ")} style={{ stroke: "var(--map-tag)", strokeWidth: 1.25, fill: "none", strokeLinejoin: "round" }} />
        ) : null}
        {points.map(({ i, v, at: [px, py, ps] }) => {
          const grow = clamp(ps, 1, MOST_GROW);
          return (
            <g key={rows[i].key}>
              <title>{`${rows[i].name}: ${money(v)} by ${steps[picked]}`}</title>
              <circle cx={px} cy={py} r={2.6 * grow} style={{ fill: "var(--map-tag)", stroke: "var(--page)", strokeWidth: 1 }} />
              {shown.has(i) ? (
              <text
                x={px + 5 * grow}
                y={py}
                fontSize={LABEL_PX * grow}
                dominantBaseline="central"
                className="tabular-nums"
                style={{ fill: "var(--ink-primary)", fontWeight: 700, stroke: "var(--page)", strokeWidth: 3, paintOrder: "stroke", strokeLinejoin: "round" }}
              >
                {money(v)}
              </text>
              ) : null}
            </g>
          );
        })}
        <text
          x={tx}
          y={ty - 6}
          fontSize={LABEL_PX}
          textAnchor="middle"
          className="uppercase"
          style={{ fill: "var(--ink-muted)", fontWeight: 600, letterSpacing: "0.05em", stroke: "var(--page)", strokeWidth: 3, paintOrder: "stroke" }}
        >
          {steps[picked]}
        </text>
      </g>
    );
  }

  return (
    <g role="img" aria-label="Each team's payouts so far as a line graph on its own row, the season left to right" style={{ opacity: Math.min(1, rise * 3) }}>
      {graphs}
      <g style={{ opacity: labels }}>{week}</g>
    </g>
  );
}
