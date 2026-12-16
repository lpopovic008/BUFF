// Faceshots standing on the floor bob a little, slowly (see .bob in globals.css), each at its own point in the bob so
// they don't all move together — and each one's reflection with it, at the same point.

import type { CSSProperties } from "react";

/** How long one bob takes, up and back down (s) — .bob's animation in globals.css. */
const BOB_SECONDS = 4.6;

/**
 * Where in its bob something keyed `key` is: the same for the same key — a face and its reflection, whenever they're
 * drawn — and spread over the bob for different ones. As a style for its .bob element.
 */
export function bobPhase(key: string): CSSProperties {
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) | 0;
  const into = ((Math.abs(hash) % 1000) / 1000) * BOB_SECONDS;
  return { animationDelay: `-${into.toFixed(2)}s` };
}
