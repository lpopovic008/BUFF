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
