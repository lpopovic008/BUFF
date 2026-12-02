import test from "node:test";
import assert from "node:assert/strict";
import { dominantColor } from "./logo-color";

/** A size x size picture, each pixel the color `at` gives it. */
function picture(size: number, at: (x: number, y: number) => [number, number, number, number]): number[] {
  const out: number[] = [];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) out.push(...at(x, y));
  return out;
}

test("dominantColor gives the color most of the picture is", () => {
  const size = 10;
  const px = picture(size, (x) => (x < 7 ? [200, 30, 30, 255] : [20, 20, 200, 255]));
  assert.equal(dominantColor(px, size), "#c81e1e");
});

test("dominantColor counts close shades as one color, given their average", () => {
  const size = 10;
  // Two reds a shade apart, outnumbering the blue together though not apart.
  const px = picture(size, (x) => (x < 3 ? [200, 30, 30, 255] : x < 6 ? [202, 30, 30, 255] : [20, 20, 200, 255]));
  assert.equal(dominantColor(px, size), "#c91e1e");
});

test("dominantColor leaves out the corners cut off by the circle the logo's shown in, and anything see-through", () => {
  const size = 20;
  const c = (size - 1) / 2;
  // White corners (outside the circle) and a see-through half of the circle: only the green counts.
  const px = picture(size, (x, y) => {
    if ((x - c) ** 2 + (y - c) ** 2 > (size / 2) ** 2) return [255, 255, 255, 255];
    return x < 14 ? [0, 0, 0, 0] : [30, 160, 60, 255];
  });
  assert.equal(dominantColor(px, size), "#1ea03c");
});

test("dominantColor is null with nothing to count", () => {
  assert.equal(dominantColor(picture(4, () => [0, 0, 0, 0]), 4), null);
});
