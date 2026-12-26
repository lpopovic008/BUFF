/**
 * Where the games' fields lie on the screen, for the floor's grid to be left out under them (see DriveFields and
 * FloorGrid): an SVG path in the screen's own coordinates, the fields as holes in it under the even-odd rule — or none,
 * no fields out. Set as the fields move (every frame of a swipe), so it's handed straight to whoever's listening rather
 * than through React.
 */
let holes: string | null = null;
const listeners = new Set<(holes: string | null) => void>();

export function setFieldHoles(next: string | null): void {
  if (next === holes) return;
  holes = next;
  listeners.forEach((listen) => listen(holes));
}

/** Told the fields' holes now and whenever they change; returns the way to stop. */
export function onFieldHoles(listen: (holes: string | null) => void): () => void {
  listeners.add(listen);
  listen(holes);
  return () => {
    listeners.delete(listen);
  };
}

/** The whole screen and then some, every field a hole in it (each a polygon of screen points). */
export function holesPath(fields: [number, number][][]): string {
  return "M-10000 -10000H20000V20000H-10000Z" + fields.map((pts) => "M" + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L") + "Z").join("");
}
