"use client";

import { useId } from "react";

// A pick, standing on the floor where a player's photo would, drawn as the week's map is projected (see
// FloorProjection): the figure see-through, its outline glowing in ink and faintly scanned across, flickering a little,
// as a projector's light does.

/** The figure's outline (see PickFigure: 100 by 73), its head and its shoulders. */
const HEAD = { cx: 50, cy: 26, rx: 14.5, ry: 18.5 };
const SHOULDERS = "M13 71.5V66C13 59.5 17 56 25 54L39 51.5Q50 49.5 61 51.5L75 54C83 56 87 59.5 87 66V71.5Z";

/** A pick's figure, projected, filling its box (`width` x `height` px, the figure across `inset` of the way in from
 * each side and along its foot). */
export function HoloPick({ width, height, inset = 0.12 }: { width: number; height: number; inset?: number }) {
  const id = useId().replace(/:/g, "");
  const s = (width * (1 - 2 * inset)) / 100;
  const [x0, y0] = [width * inset, height - 73 * s];
  const place = `translate(${x0} ${y0}) scale(${s})`;
  // A wire: about a device pixel at full size, thinner as it's drawn smaller.
  const wire = Math.max(0.6, width / 170);
  const figure = (
    <g transform={place}>
      <ellipse {...HEAD} />
      <path d={SHOULDERS} />
    </g>
  );
  return (
    <svg className="pointer-events-none absolute left-0 top-0 overflow-visible" width={width} height={height} aria-hidden>
      <defs>
        <pattern id={`${id}-scan`} width={4} height={3} patternUnits="userSpaceOnUse">
          <rect width={4} height={1} fill="var(--ink-primary)" />
        </pattern>
        {/* (A clip's shapes each moved on their own: it can't hold a group.) */}
        <clipPath id={`${id}-shape`}>
          <ellipse {...HEAD} transform={place} />
          <path d={SHOULDERS} transform={place} />
        </clipPath>
        <filter id={`${id}-glow`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation={Math.max(1, 2.5 * (width / 170))} />
        </filter>
      </defs>
      {/* The figure: see-through, scanned across, its outline glowing — flickering a little. */}
      <g className="projector-flicker-soft">
        <g fill="var(--ink-primary)" fillOpacity={0.06}>
          {figure}
        </g>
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
