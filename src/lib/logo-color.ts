// The color a team's logo is mostly made of — what its line on the League page's floor is drawn in (see FloorRace).

import { teamAvatarUrlForCanvas } from "./sleeper";

/** How many levels each channel is rounded to when counting: shades this close are counted as one color. */
const LEVELS = 8;
/** How big the logo's drawn to be counted (px a side) — plenty to tell its main color. */
export const SAMPLE_PX = 32;

/**
 * The color most of a square picture's pixels are, as it's shown cut to a circle: only those inside the circle it's
 * shown in, and none see-through. Shades close enough are counted together, the color given their average. `rgba` is a
 * `size` x `size` picture's pixels, four bytes each (as a canvas gives them). Null with no pixel to count.
 */
export function dominantColor(rgba: ArrayLike<number>, size: number): string | null {
  const step = 256 / LEVELS;
  const counts = new Map<number, { n: number; r: number; g: number; b: number }>();
  const c = (size - 1) / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if ((x - c) ** 2 + (y - c) ** 2 > (size / 2) ** 2) continue;
      const i = (y * size + x) * 4;
      if (rgba[i + 3] < 128) continue;
      const [r, g, b] = [rgba[i], rgba[i + 1], rgba[i + 2]];
      const key = (Math.floor(r / step) * LEVELS + Math.floor(g / step)) * LEVELS + Math.floor(b / step);
      const bucket = counts.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
      bucket.n++;
      bucket.r += r;
      bucket.g += g;
      bucket.b += b;
      counts.set(key, bucket);
    }
  }
  let most: { n: number; r: number; g: number; b: number } | null = null;
  for (const bucket of counts.values()) if (!most || bucket.n > most.n) most = bucket;
  if (!most) return null;
  const hex = (v: number) => Math.round(v / most.n).toString(16).padStart(2, "0");
  return `#${hex(most.r)}${hex(most.g)}${hex(most.b)}`;
}

/** Each logo's color, once worked out — the same logo's asked for again on every league and week. */
const known = new Map<string, Promise<string | null>>();

/**
 * The color a logo (its URL) is mostly made of, or null if it can't be read. Loaded through the image proxy that sends
 * the CORS headers a canvas needs to read a picture's pixels (see teamAvatarUrlForCanvas), small.
 */
export function logoColor(url: string): Promise<string | null> {
  let found = known.get(url);
  if (!found) {
    found = new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = SAMPLE_PX;
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          if (!ctx) return resolve(null);
          // Cut to its middle square, as it's shown (covering its circle).
          const side = Math.min(img.naturalWidth, img.naturalHeight);
          ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, SAMPLE_PX, SAMPLE_PX);
          resolve(dominantColor(ctx.getImageData(0, 0, SAMPLE_PX, SAMPLE_PX).data, SAMPLE_PX));
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = `${teamAvatarUrlForCanvas(url)}&w=${SAMPLE_PX * 2}`;
    });
    known.set(url, found);
  }
  return found;
}
