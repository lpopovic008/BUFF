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

/** How many steps a reflection's blur goes up in, and how blurred it is at the last (px, at full size). */
const BLUR_STEPS = 8;
const BLUR_MOST_PX = 7;

/**
 * How blurred a reflection is at each of its steps down from where it meets the floor (px, at full size): sharp at its
 * foot, a little more at each step — very blurred by its top (or as far as it reaches, for one taller than that).
 */
export const REFLECTION_BLUR_PX: readonly number[] = Array.from({ length: BLUR_STEPS }, (_, k) => BLUR_MOST_PX * Math.pow(k / (BLUR_STEPS - 1), 1.3));

/**
 * How much of step `k`'s blur shows at each point down the reflection (a share of the way down it, and how much): all
 * of it at its own place, none by the next step's or the last's, in a straight line between — so each point's steps add
 * up to the whole of it, and one blurs smoothly into the next (drawn added together: see BlurredReflection).
 */
export function blurStepStops(k: number): { at: number; weight: number }[] {
  const last = BLUR_STEPS - 1;
  const step = 1 / last;
  if (k === 0) return [{ at: 0, weight: 1 }, { at: step, weight: 0 }];
  if (k === last) return [{ at: 1 - step, weight: 0 }, { at: 1, weight: 1 }];
  return [{ at: (k - 1) * step, weight: 0 }, { at: k * step, weight: 1 }, { at: (k + 1) * step, weight: 0 }];
}

/** A point `at` of the way down a reflection, in CSS: that share of its height, or of `reach` px where it's taller. */
const along = (at: number, reach: number) => `min(${(at * 100).toFixed(2)}%, ${(at * reach).toFixed(1)}px)`;

/**
 * The mask showing step `k` of a reflection's blur (see blurStepStops), from its foot (`direction` "to top": a copy
 * turned over about its foot, its bottom on the floor) — spread over its height, or over `reach` px of it where it's
 * taller than that (the last step's then on all the way up).
 */
export function blurStepMask(k: number, reach: number): string {
  const stops = blurStepStops(k).map((s) => `rgba(0, 0, 0, ${s.weight}) ${along(s.at, reach)}`);
  if (k === BLUR_STEPS - 1) stops.push("rgba(0, 0, 0, 1) 100%");
  return `linear-gradient(to top, ${stops.join(", ")})`;
}

/**
 * For a reflection blurred by layers laid over it, each blurring what's under it a little more (see
 * ReflectionBlurOverlay): layer `k`'s blur (px) — enough, with the ones before it, to come to step `k`'s — and its mask,
 * coming in over the step before its own and on from there, down from the floor's surface (`reach` px down).
 */
export function blurLayer(k: number, reach: number): { blur: number; mask: string } {
  const step = 1 / (BLUR_STEPS - 1);
  const blur = Math.sqrt(Math.max(0, REFLECTION_BLUR_PX[k] ** 2 - REFLECTION_BLUR_PX[k - 1] ** 2));
  const mask = `linear-gradient(to bottom, transparent ${along((k - 1) * step, reach)}, #000 ${along(k * step, reach)}, #000 100%)`;
  return { blur, mask };
}
