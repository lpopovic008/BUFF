import test from "node:test";
import assert from "node:assert/strict";
import { colorOnFloor, contrastRatio, dominantColor, logoColors } from "./logo-color";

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

test("logoColors gives a logo's colors, the one most of it is first", () => {
  const size = 10;
  const px = picture(size, (x) => (x < 6 ? [10, 10, 10, 255] : [200, 30, 30, 255]));
  assert.deepEqual(logoColors(px, size), ["#0a0a0a", "#c81e1e"]);
});

test("colorOnFloor takes a logo's second color where its main one would be lost on the floor", () => {
  // A mostly black logo: its red on the dark floor, its black on the light one.
  assert.equal(colorOnFloor(["#0a0a0a", "#c81e1e"], "#0d0d0d"), "#c81e1e");
  assert.equal(colorOnFloor(["#0a0a0a", "#c81e1e"], "#ffffff"), "#0a0a0a");
  // A mostly white one: its second on the light floor.
  assert.equal(colorOnFloor(["#fbfbfb", "#1d4ed8"], "#ffffff"), "#1d4ed8");
  // Just the one color, or no floor to read: that color.
  assert.equal(colorOnFloor(["#0a0a0a"], "#0d0d0d"), "#0a0a0a");
  assert.equal(colorOnFloor(["#0a0a0a", "#c81e1e"], ""), "#0a0a0a");
  assert.equal(colorOnFloor([], "#0d0d0d"), null);
});

test("contrastRatio runs from 1 for the same color to 21 for black on white", () => {
  assert.equal(contrastRatio("#123456", "#123456"), 1);
  assert.equal(Math.round(contrastRatio("#000000", "#ffffff")), 21);
});
