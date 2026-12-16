"use client";

import { useId } from "react";

// A pick, standing on the floor where a player's photo would, projected as the week's map is (see FloorProjection):
// from a lens of light on what it stands on, straight under it, light thrown up to it — the figure lit where it lands,
// see-through, its outline glowing in ink and faintly scanned across; rays from the lens to its edge, a haze of light
// between them, the two outermost brightest; flickering a little, as a projector's light does.

/** The figure's outline (see PickFigure: 100 by 73), its head and its shoulders. */
const HEAD = { cx: 50, cy: 26, rx: 14.5, ry: 18.5 };
const SHOULDERS = "M13 71.5V66C13 59.5 17 56 25 54L39 51.5Q50 49.5 61 51.5L75 54C83 56 87 59.5 87 66V71.5Z";
/** The edge the light reaches round it (the figure's own units), left to right, for its haze. */
const HULL: [number, number][] = [
  [13, 71.5],
  [13, 62],
  [24, 54],
  [36.5, 15],
  [50, 7.5],
  [63.5, 15],
  [76, 54],
  [87, 62],
  [87, 71.5],
];
/** Where its rays go (the figure's own units); its outermost two, brighter, to its foot's corners. */
const RAYS: [number, number][] = [
  [20, 56],
  [36, 30],
  [44, 9],
  [56, 9],
  [64, 30],
  [80, 56],
];
const OUTER: [number, number][] = [
  [13, 71.5],
  [87, 71.5],
];

/**
 * A pick's figure, projected, filling its box (`width` x `height` px, the figure across `inset` of the way in from
 * each side and along its foot), the light from a lens `below` px under its foot.
 */
export function HoloPick({ width, height, below, inset = 0.12 }: { width: number; height: number; below: number; inset?: number }) {
  const id = useId().replace(/:/g, "");
  const s = (width * (1 - 2 * inset)) / 100;
  const [x0, y0] = [width * inset, height - 73 * s];
  const at = ([x, y]: [number, number]) => [x0 + x * s, y0 + y * s] as const;
  const [lx, ly] = [width / 2, height + below];
  const top = y0 + 7.5 * s;
  const haze = `M${lx},${ly}` + HULL.map((p) => `L${at(p)[0].toFixed(1)},${at(p)[1].toFixed(1)}`).join("") + "Z";
  const lines = (points: [number, number][]) => points.map((p) => `M${lx},${ly}L${at(p)[0].toFixed(1)},${at(p)[1].toFixed(1)}`).join("");
  // A wire: about a device pixel at full size, thinner as it's drawn smaller.
  const wire = Math.max(0.6, width / 170);
  const figure = (
    <g transform={`translate(${x0} ${y0}) scale(${s})`}>
      <ellipse {...HEAD} />
      <path d={SHOULDERS} />
    </g>
  );
  return (
    <svg className="pointer-events-none absolute left-0 top-0 overflow-visible" width={width} height={height + below} aria-hidden>
      <defs>
        <linearGradient id={`${id}-beam`} gradientUnits="userSpaceOnUse" x1={lx} y1={ly} x2={lx} y2={top}>
          <stop offset="0%" stopColor="var(--ink-primary)" stopOpacity={0.16} />
          <stop offset="55%" stopColor="var(--ink-primary)" stopOpacity={0.05} />
          <stop offset="100%" stopColor="var(--ink-primary)" stopOpacity={0.015} />
        </linearGradient>
        <linearGradient id={`${id}-ray`} gradientUnits="userSpaceOnUse" x1={lx} y1={ly} x2={lx} y2={top}>
          <stop offset="0%" stopColor="var(--ink-primary)" stopOpacity={0.3} />
          <stop offset="100%" stopColor="var(--ink-primary)" stopOpacity={0.04} />
        </linearGradient>
        <radialGradient id={`${id}-lens`}>
          <stop offset="0%" stopColor="var(--ink-primary)" stopOpacity={0.55} />
          <stop offset="35%" stopColor="var(--ink-primary)" stopOpacity={0.18} />
          <stop offset="100%" stopColor="var(--ink-primary)" stopOpacity={0} />
        </radialGradient>
        <pattern id={`${id}-scan`} width={4} height={3} patternUnits="userSpaceOnUse">
          <rect width={4} height={1} fill="var(--ink-primary)" />
        </pattern>
        {/* (A clip's shapes each moved on their own: it can't hold a group.) */}
        <clipPath id={`${id}-shape`}>
          <ellipse {...HEAD} transform={`translate(${x0} ${y0}) scale(${s})`} />
          <path d={SHOULDERS} transform={`translate(${x0} ${y0}) scale(${s})`} />
        </clipPath>
        <filter id={`${id}-glow`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation={Math.max(1, 2.5 * (width / 170))} />
        </filter>
      </defs>
      {/* The light, from the lens up to the figure, flickering. */}
      <g className="projector-flicker">
        <path d={haze} fill={`url(#${id}-beam)`} />
        <path d={lines(RAYS)} fill="none" stroke={`url(#${id}-ray)`} strokeWidth={wire} strokeOpacity={0.55} />
        <path d={lines(OUTER)} fill="none" stroke={`url(#${id}-ray)`} strokeWidth={wire * 1.5} />
        <ellipse cx={lx} cy={ly} rx={width * 0.22} ry={width * 0.052} fill={`url(#${id}-lens)`} />
        <ellipse cx={lx} cy={ly} rx={3.5 * Math.min(1, width / 120)} ry={2 * Math.min(1, width / 120)} fill="var(--ink-primary)" />
      </g>
      {/* The figure where it lands: see-through, scanned across, its outline glowing. */}
      <g className="projector-flicker-soft">
        <g fill="var(--ink-primary)" fillOpacity={0.06}>{figure}</g>
        <rect width={width} height={height} fill={`url(#${id}-scan)`} opacity={0.07} clipPath={`url(#${id}-shape)`} />
        <g fill="none" stroke="var(--ink-primary)" strokeOpacity={0.5} strokeWidth={(wire * 3) / s} strokeLinejoin="round" filter={`url(#${id}-glow)`}>
          {figure}
        </g>
        <g fill="none" stroke="var(--ink-primary)" strokeOpacity={0.85} strokeWidth={(wire * 1.25) / s} strokeLinejoin="round">
          {figure}
        </g>
      </g>
    </svg>
  );
}
