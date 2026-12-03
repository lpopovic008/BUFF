// Painting something in Commish Pro's neon — the original's pink, cyan and green (the --pro-* colors, see globals.css)
// — where a plain color would go: a trade side's (see tradeSideColors' NEON_SIDE), its text, its dots and its lines.

import { NEON_SIDE } from "@/lib/trades";

/** The neon across something, left to right — a background (a dot, a key's square). */
export const NEON_GRADIENT = "linear-gradient(90deg, var(--pro-pink), var(--pro-cyan), var(--pro-green))";

/** A background in `color` — the neon's gradient, for NEON_SIDE. */
export const paintBg = (color: string) => (color === NEON_SIDE ? NEON_GRADIENT : color);

/** Text in `color`: its CSS color — none, for NEON_SIDE, whose text takes the `.pro-ink` class instead (see inkClass). */
export const inkColor = (color: string) => (color === NEON_SIDE ? undefined : color);
export const inkClass = (color: string) => (color === NEON_SIDE ? "pro-ink" : "");

/** The neon's stops, for an SVG gradient. */
export const NEON_STOPS = [
  { offset: 0, color: "var(--pro-pink)" },
  { offset: 0.5, color: "var(--pro-cyan)" },
  { offset: 1, color: "var(--pro-green)" },
];
