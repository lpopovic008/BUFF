// How the floor reflects what stands on it, the same everywhere: a mirror fading out a set distance down from where
// a thing meets the floor — whatever its height. What's shorter than that is reflected whole; what's taller, only
// as far down as the reflection reaches, its top cut off there.

/** How far down the floor a reflection reaches (px, at the floor's front: farther back, the floor's perspective draws
 * it shorter, as it does what stands there). */
export const REFLECTION_REACH_PX = 80;

/**
 * The mask for a reflection drawn as a copy turned over about its foot (`scaleY(-1)`, its bottom on the floor):
 * `strength` strong at its foot, gone `reach` px down from it.
 */
export function reflectionFade(reach = REFLECTION_REACH_PX, strength = 0.35): string {
  return `linear-gradient(to top, rgba(0, 0, 0, ${strength}), transparent ${Math.max(1, reach)}px)`;
}

/**
 * How blurred a reflection is, in bands down from where it meets the floor (px, at full size): sharp at its foot, more
 * and more blurred away from it — very blurred by its top (or as far as it reaches, for one taller than that).
 */
export const REFLECTION_BLUR_PX = [0, 1.2, 2.6, 4.5, 7] as const;

/** Each blur band's share of the reflection, from its foot, and how far it feathers into the next (a share of a band). */
function bandStops(k: number): { from: number; to: number; feather: number } {
  const n = REFLECTION_BLUR_PX.length;
  return { from: k / n, to: (k + 1) / n, feather: 0.5 / n };
}

/**
 * The mask showing blur band `k` of a reflection (see REFLECTION_BLUR_PX), from its foot (`direction` "to top": a copy
 * turned over about its foot, its bottom on the floor; "to bottom": one hanging down from the floor's surface) — spread
 * over the reflection's height, or over `reach` px of it where it's taller than that.
 */
export function blurBandMask(k: number, reach: number, direction: "to top" | "to bottom" = "to top"): string {
  const n = REFLECTION_BLUR_PX.length;
  const { from, to, feather } = bandStops(k);
  const at = (f: number) => `min(${(Math.max(0, f) * 100).toFixed(2)}%, ${(Math.max(0, f) * reach).toFixed(1)}px)`;
  const start = k === 0 ? "#000 0%" : `transparent ${at(from - feather / 2)}, #000 ${at(from + feather / 2)}`;
  const end = k === n - 1 ? "#000 100%" : `#000 ${at(to - feather / 2)}, transparent ${at(to + feather / 2)}`;
  return `linear-gradient(${direction}, ${start}, ${end})`;
}

/** The same bands for an SVG reflection hanging down from screen y `top` over `span` px: each band's gradient stops
 * (offset along the span, opacity). */
export function blurBandStops(k: number): { offset: number; opacity: number }[] {
  const n = REFLECTION_BLUR_PX.length;
  const { from, to, feather } = bandStops(k);
  const stops: { offset: number; opacity: number }[] = [];
  if (k === 0) stops.push({ offset: 0, opacity: 1 });
  else stops.push({ offset: Math.max(0, from - feather / 2), opacity: 0 }, { offset: from + feather / 2, opacity: 1 });
  if (k === n - 1) stops.push({ offset: 1, opacity: 1 });
  else stops.push({ offset: to - feather / 2, opacity: 1 }, { offset: Math.min(1, to + feather / 2), opacity: 0 });
  return stops;
}
