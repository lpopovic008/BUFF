// The colors a team's logo is made of — what its line on the League page's floor is drawn in (see FloorRace).

import { teamAvatarUrlForCanvas } from "./sleeper";

/** How many levels each channel is rounded to when counting: shades this close are counted as one color. */
const LEVELS = 8;
/** How big the logo's drawn to be counted (px a side) — plenty to tell its main color. */
export const SAMPLE_PX = 32;

/**
 * The colors a square picture's pixels are, most first, as it's shown cut to a circle: only those inside the circle
 * it's shown in, and none see-through. Shades close enough are counted together, each color given their average.
 * `rgba` is a `size` x `size` picture's pixels, four bytes each (as a canvas gives them); `most`, how many to give.
 */
export function logoColors(rgba: ArrayLike<number>, size: number, most = 3): string[] {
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
  return [...counts.values()]
    .sort((a, b) => b.n - a.n)
    .slice(0, most)
    .map((bucket) => {
      const hex = (v: number) => Math.round(v / bucket.n).toString(16).padStart(2, "0");
      return `#${hex(bucket.r)}${hex(bucket.g)}${hex(bucket.b)}`;
    });
}

/** The color most of a square picture is (see logoColors), or null with no pixel to count. */
export function dominantColor(rgba: ArrayLike<number>, size: number): string | null {
  return logoColors(rgba, size, 1)[0] ?? null;
}

/** How far apart two "#rrggbb" colors stand to the eye: their contrast ratio, 1 (the same) to 21 (black on white). */
export function contrastRatio(a: string, b: string): number {
  const luminance = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Below this contrast with the floor, a logo's color is taken to match it (see colorOnFloor). */
const MATCHES_FLOOR = 1.6;

/**
 * The color a logo's line is drawn in on a floor of color `floor`: the logo's main color (see logoColors) — or, where
 * that matches the floor closely enough to be lost on it, its second. Null with none.
 */
export function colorOnFloor(colors: string[], floor: string): string | null {
  if (colors.length === 0) return null;
  if (!/^#[0-9a-f]{6}$/i.test(floor) || colors.length === 1) return colors[0];
  return contrastRatio(colors[0], floor) < MATCHES_FLOOR ? colors[1] : colors[0];
}

/** Each logo's colors, once worked out — the same logo's asked for again on every league and week. */
const known = new Map<string, Promise<string[]>>();

/**
 * The colors a logo (its URL) is made of, most first (see logoColors) — none if it can't be read. Loaded through the
 * image proxy that sends the CORS headers a canvas needs to read a picture's pixels (see teamAvatarUrlForCanvas), small.
 */
export function logoColor(url: string): Promise<string[]> {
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
          if (!ctx) return resolve([]);
          // Cut to its middle square, as it's shown (covering its circle).
          const side = Math.min(img.naturalWidth, img.naturalHeight);
          ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, SAMPLE_PX, SAMPLE_PX);
          resolve(logoColors(ctx.getImageData(0, 0, SAMPLE_PX, SAMPLE_PX).data, SAMPLE_PX));
        } catch {
          resolve([]);
        }
      };
      img.onerror = () => resolve([]);
      img.src = `${teamAvatarUrlForCanvas(url)}&w=${SAMPLE_PX * 2}`;
    });
    known.set(url, found);
  }
  return found;
}
