"use client";

import { useId } from "react";
import { NEON_STOPS } from "@/lib/neon";

/** The circle its foot curves along (its middle, its radius): a little flatter than the head it's worn on, so its ends
 * rest on the head's sides and its middle over the top of it. */
const HEAD = { x: 16, y: 52.6, r: 30 };

/** How far across its foot reaches, each way from its middle. */
const REACH = 15;

/** A point on a circle round the head, `dx` across from its middle, `r` from its center. */
const onHead = (r: number, dx: number): [number, number] => [HEAD.x + dx, +(HEAD.y - Math.sqrt(r * r - dx * dx)).toFixed(2)];

/** Its three points' tips, left to right: the middle one highest. */
const TIPS: [number, number][] = [
  [1, 9],
  [16, 2.5],
  [31, 9],
];

/** Its outline: up to each tip in straight lines and down between them, over a foot curved round the head. */
const OUTLINE = (() => {
  const [[lx, ly], [rx, ry]] = [onHead(HEAD.r, -REACH), onHead(HEAD.r, REACH)];
  return `M${lx} ${ly} L1 9 L9 15.5 L16 2.5 L23 15.5 L31 9 L${rx} ${ry} A${HEAD.r} ${HEAD.r} 0 0 0 ${lx} ${ly} Z`;
})();

/** A line across it over its foot, curved as its foot is: its band. */
const BAND = (() => {
  const r = HEAD.r + 4.5;
  const [[lx, ly], [rx, ry]] = [onHead(r, -(REACH - 0.6)), onHead(r, REACH - 0.6)];
  return `M${lx} ${ly} A${r} ${r} 0 0 1 ${rx} ${ry}`;
})();

/** A square stood on its corner at (x, y), `r` from its middle to each corner: a node at each tip. */
const node = (x: number, y: number, r: number) => `M${x} ${y - r} L${x + r} ${y} L${x} ${y + r} L${x - r} ${y} Z`;

/**
 * A crown for whoever comes out ahead — in the neon for a Commish Pro member (`neon`), else in the theme's cyan: drawn
 * in sharp lines — three straight points, the middle one
 * highest, a band over its foot, and a node at each tip. It's filled with the page's color and ringed in it, so it
 * stands in front of what's behind it — a team's circle, a logo, a line. Its foot curves over a head below it (see
 * HEAD): a team's circle, worn as a crown. `className` sizes it (its shape is 34 by 29; its foot's ends are at 0 and 32
 * across it, 27.6 down it).
 */
export function Crown({ neon = false, className = "h-3 w-4" }: { neon?: boolean; className?: string }) {
  const id = `crown-${useId().replace(/:/g, "")}`;
  const paint = neon ? `url(#${id})` : "var(--accent)";
  return (
    <svg viewBox="-1 -1 34 29" aria-hidden className={className} overflow="visible">
      <defs>
        <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="32" y2="0">
          {NEON_STOPS.map((stop) => (
            <stop key={stop.offset} offset={stop.offset} stopColor={stop.color} />
          ))}
        </linearGradient>
      </defs>
      {/* In front of what's behind it: filled, and ringed, in the page's color. */}
      <path d={OUTLINE} fill="var(--page)" stroke="var(--page)" strokeWidth={4.5} strokeLinejoin="miter" />
      {TIPS.map(([x, y]) => (
        <path key={x} d={node(x, y, 3.6)} fill="var(--page)" />
      ))}
      {/* Its lines in the neon, or the cyan. */}
      <g stroke={paint} strokeWidth={2} fill="none" strokeLinejoin="miter" strokeMiterlimit={8}>
        <path d={OUTLINE} />
        <path d={BAND} />
      </g>
      <g fill={paint}>
        {TIPS.map(([x, y]) => (
          <path key={x} d={node(x, y, 2.3)} />
        ))}
      </g>
    </svg>
  );
}
