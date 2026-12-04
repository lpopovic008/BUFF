"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FLOOR_TILT, HORIZON_SHARE, PERSPECTIVE_PX } from "@/lib/grid-room";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/ui/Icon";

/** What the League Room's floor offers, each a button lying on a square of its grid. */
export type FloorAction = "bench" | "graph" | "payouts" | "writeups" | "history";

/**
 * A solid of a floor button's model, in the model's own room: `x` across its slot (0 its left, 1 its right), `f` back
 * from its front (in slot widths), `y` up off the floor (in slot widths). A closed solid (a prism: `faces` its top and
 * its sides, convex), or a flat panel, seen from either side; `tone` lighter (or, below 0, darker) than the rest;
 * `layer` drawn before (lower) or after (higher) the others whatever their depth; `decals`, lines drawn on it after it;
 * `smooth`, round (its sides one surface, no edges drawn between them).
 */
type V3 = [number, number, number];
interface Solid {
  faces: V3[][];
  closed: boolean;
  tone: number;
  layer: number;
  decals?: V3[][];
  smooth?: boolean;
}

/** A prism: `foot` (x, f) extruded from height y0 to y1. */
function prism(foot: [number, number][], y0: number, y1: number, tone = 0, layer = 0, decals?: V3[][]): Solid {
  const top = foot.map(([x, f]) => [x, f, y1] as V3);
  const sides = foot.map(([x, f], i) => {
    const [x2, f2] = foot[(i + 1) % foot.length];
    return [
      [x, f, y0],
      [x2, f2, y0],
      [x2, f2, y1],
      [x, f, y1],
    ] as V3[];
  });
  return { faces: [top, ...sides], closed: true, tone, layer, decals };
}
const box = (x0: number, x1: number, f0: number, f1: number, y0: number, y1: number, tone = 0, layer = 0, decals?: V3[][]) =>
  prism(
    [
      [x0, f0],
      [x1, f0],
      [x1, f1],
      [x0, f1],
    ],
    y0,
    y1,
    tone,
    layer,
    decals
  );
const cylinder = (cx: number, cf: number, r: number, y0: number, y1: number, tone = 0, n = 18): Solid => ({
  ...prism(
    Array.from({ length: n }, (_, i) => [cx + r * Math.cos((2 * Math.PI * i) / n), cf + r * Math.sin((2 * Math.PI * i) / n)] as [number, number]),
    y0,
    y1,
    tone
  ),
  smooth: true,
});
const panel = (pts: V3[], tone = 0): Solid => ({ faces: [pts], closed: false, tone, layer: 0 });

/** A park bench: slats for a seat and a back, its legs, its arms. */
function benchModel(): Solid[] {
  const parts: Solid[] = [];
  // Back posts running up behind the seat, the back legs under them.
  for (const x of [0.12, 0.83]) parts.push(box(x, x + 0.05, 0.36, 0.42, 0, 0.74, -0.05));
  // The back's slats.
  for (const [y0, y1] of [
    [0.46, 0.53],
    [0.57, 0.64],
    [0.67, 0.73],
  ])
    parts.push(box(0.05, 0.95, 0.37, 0.41, y0, y1, 0.05));
  // Front legs.
  for (const x of [0.12, 0.83]) parts.push(box(x, x + 0.05, 0.1, 0.15, 0, 0.3, -0.05));
  // The seat's slats.
  for (const [f0, f1] of [
    [0.29, 0.36],
    [0.19, 0.27],
    [0.09, 0.17],
  ])
    parts.push(box(0.05, 0.95, f0, f1, 0.3, 0.34, 0.08));
  // Arms: a post at the front, a rail back to the back posts.
  for (const x of [0.08, 0.87]) {
    parts.push(box(x, x + 0.05, 0.1, 0.14, 0.34, 0.46, -0.05));
    parts.push(box(x - 0.01, x + 0.06, 0.08, 0.38, 0.46, 0.49, 0.08));
  }
  return parts;
}

/** Two teams' points, a row of bars each, rising — the back row the other team's — on a plinth. */
function graphModel(): Solid[] {
  const parts: Solid[] = [box(0.03, 0.97, 0.04, 0.56, 0, 0.035, -0.04, -1)];
  const columns = [0.08, 0.31, 0.54, 0.77];
  const back = [0.3, 0.42, 0.5, 0.72];
  const front = [0.16, 0.29, 0.24, 0.47];
  columns.forEach((x, i) => parts.push(box(x, x + 0.16, 0.34, 0.5, 0.035, 0.035 + back[i], -0.1)));
  columns.forEach((x, i) => parts.push(box(x, x + 0.16, 0.1, 0.26, 0.035, 0.035 + front[i], 0.12)));
  return parts;
}

/** Stacks of coins. */
function payoutsModel(): Solid[] {
  const parts: Solid[] = [];
  const coin = 0.042;
  const stacks: [number, number, number][] = [
    [0.5, 0.38, 10],
    [0.24, 0.26, 6],
    [0.77, 0.24, 8],
  ];
  for (const [x, f, count] of stacks) {
    // Each coin a shade apart from the next, and a hair off its size, so they show one by one up the stack.
    for (let i = 0; i < count; i++) parts.push(cylinder(x, f, i % 2 ? 0.125 : 0.119, i * coin, (i + 1) * coin, i % 2 ? 0.16 : -0.02, 20));
  }
  // A coin lying flat in front.
  parts.push(cylinder(0.5, 0.1, 0.09, 0, 0.03, 0.12, 20));
  return parts;
}

/** A stack of written pages, the top one written on, and an inkwell with its quill. */
function writeupsModel(): Solid[] {
  const sheet = 0.03;
  const offsets = [0.02, -0.03, 0.03, -0.01, 0.01, 0];
  const top = offsets.length * sheet + 0.001;
  const lines: V3[][] = [0.16, 0.23, 0.3, 0.37, 0.44].map((f, i) => [
    [0.12, f, top],
    [i === 0 ? 0.62 : i === 4 ? 0.42 : 0.58, f, top],
  ]);
  return [
    ...offsets.map((dx, i) =>
      box(0.06 + dx, 0.68 + dx, 0.08 + Math.abs(dx), 0.52 - Math.abs(dx), i * sheet, (i + 1) * sheet, i === offsets.length - 1 ? 0.2 : i % 2 ? 0.02 : 0.08, 0, i === offsets.length - 1 ? lines : undefined)
    ),
    cylinder(0.84, 0.3, 0.09, 0, 0.15, -0.14),
    cylinder(0.84, 0.3, 0.055, 0.15, 0.2, -0.08),
    // The quill standing in the well, its feather toward you.
    panel(
      [
        [0.84, 0.3, 0.2],
        [0.8, 0.3, 0.42],
        [0.85, 0.3, 0.76],
        [0.95, 0.3, 0.5],
        [0.88, 0.3, 0.3],
      ],
      0.22
    ),
  ];
}

/** A trophy on a stepped base. */
function historyModel(): Solid[] {
  return [
    box(0.26, 0.74, 0.12, 0.5, 0, 0.08, -0.06),
    box(0.33, 0.67, 0.18, 0.44, 0.08, 0.14, 0.02),
    cylinder(0.5, 0.31, 0.04, 0.14, 0.3, 0.05),
    cylinder(0.5, 0.31, 0.09, 0.3, 0.35, 0.1),
    cylinder(0.5, 0.31, 0.14, 0.35, 0.47, 0.14),
    cylinder(0.5, 0.31, 0.18, 0.47, 0.62, 0.18),
    // Its handles.
    box(0.27, 0.31, 0.29, 0.33, 0.44, 0.58, 0.1),
    box(0.69, 0.73, 0.29, 0.33, 0.44, 0.58, 0.1),
  ];
}

/** Each button, in order (the write-ups first, the bench in the middle): what it's for, and what stands on the floor for it (see Solid). */
export const FLOOR_ACTIONS: { id: FloorAction; label: string; model: () => Solid[] }[] = [
  { id: "writeups", label: "Write-ups", model: writeupsModel },
  { id: "graph", label: "Score graph", model: graphModel },
  { id: "bench", label: "Bench", model: benchModel },
  { id: "payouts", label: "Payouts", model: payoutsModel },
  { id: "history", label: "League history", model: historyModel },
];

/** Each button's model, built once: they never change, only where they're seen from (see FloorButtons). */
const SOLIDS = FLOOR_ACTIONS.map((action) => action.model());

const SIN = Math.sin((FLOOR_TILT * Math.PI) / 180);
const COS = Math.cos((FLOOR_TILT * Math.PI) / 180);

/** Where on the screen the room's floor point (`across`, `d` back from the hinge) shows, `h` up off it — the hinge at screen y `hinge`. */
function standing(across: number, d: number, h: number, width: number, hinge: number): [number, number] {
  const toward = Math.min(d * SIN + h * COS, PERSPECTIVE_PX * 0.97);
  const s = PERSPECTIVE_PX / (PERSPECTIVE_PX - toward);
  return [width / 2 + across * s, hinge + (d * COS - h * SIN) * s];
}

/** A button's room, for its width: how tall it stands at most, how far back it goes, and the gap to the next. */
const BLOCK = { height: 0.78, thick: 0.58, gap: 0.16 };
/** The widest a button's face is drawn on the screen (px). */
const MOST_FACE_PX = 112;
/** How far in front of where its top would be level with the horizon a button stands (floor px): its top just shows. */
const CLEAR = 8;
/** How much of the buttons' reflection the floor shows under them, and the room left under that (px). */
const REFLECTION_SHOWN = 0.6;
const UNDER_PX = 8;
/** The horizon's lowest (a share of the screen's height), however short the buttons. */
const LOWEST_SHARE = 0.86;

/** The floor's buttons, standing in a row: how wide each is, how tall, how thick, the gap between, where their faces stand (floor px). */
export interface FloorButtonRow {
  /** Where the horizon is (a share of the screen's height) for the floor to show them, and no more. */
  share: number;
  width: number;
  height: number;
  thick: number;
  gap: number;
  depth: number;
}

/**
 * The floor's buttons as a row of them standing upright across it, as wide together as `span` (px, across the screen's
 * middle) allows: just in front of where their tops would rise past the horizon, so they never stand over what's above
 * it — and the horizon (`share`) just high enough over `bottom` (screen y) for the floor to show them and their
 * reflections: the room looked at as straight on as they allow. Or, with the horizon where it's to be (`fixedShare`),
 * as wide as the floor under it leaves room for.
 */
export function floorButtonRow(screenW: number, screenH: number, bottom: number, span: number, fixedShare?: number): FloorButtonRow {
  const n = FLOOR_ACTIONS.length;
  const units = n + (n - 1) * BLOCK.gap;
  const wanted = Math.min(span, units * MOST_FACE_PX);
  const depthFor = (w: number) => (w * BLOCK.height * SIN) / COS + w * BLOCK.thick + CLEAR;
  const scaleAt = (d: number) => PERSPECTIVE_PX / (PERSPECTIVE_PX - Math.min(d * SIN, PERSPECTIVE_PX * 0.97));
  // How far under the horizon the floor has to reach for buttons `w` wide, and as much of their reflections as shows.
  const belowFor = (w: number) => {
    const d = depthFor(w);
    const front = standing(0, d, 0, screenW, 0)[1];
    const reflected = standing(0, d, -w * BLOCK.height, screenW, 0)[1];
    return front + (reflected - front) * REFLECTION_SHOWN + UNDER_PX;
  };
  // With the horizon where it's to be (`fixedShare`), the floor under it as far as they can reach.
  const room = fixedShare === undefined ? Infinity : bottom - fixedShare * screenH;
  // As wide as fits: a wider button stands nearer, and so shows bigger still.
  let [lo, hi] = [2, 200];
  for (let i = 0; i < 40; i++) {
    const w = (lo + hi) / 2;
    if (depthFor(w) * SIN < PERSPECTIVE_PX * 0.9 && w * units * scaleAt(depthFor(w)) <= wanted && belowFor(w) <= room) lo = w;
    else hi = w;
  }
  const width = lo;
  const height = width * BLOCK.height;
  const depth = depthFor(width);
  const share = fixedShare ?? Math.min(LOWEST_SHARE, Math.max(HORIZON_SHARE, (bottom - belowFor(width)) / screenH));
  return { share, width, height, thick: width * BLOCK.thick, gap: width * BLOCK.gap, depth };
}

const path = (pts: [number, number][], close = true) => pts.map(([x, y], j) => `${j ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join("") + (close ? "Z" : "");

/** The light on the models: from above, a little from the front and the left (screen x right, y down, z toward you). */
const LIGHT = (() => {
  const [x, y, z] = [-0.35, -1, 0.55];
  const n = Math.hypot(x, y, z);
  return [x / n, y / n, z / n] as const;
})();

/** A face's fill, in the page's ink over its own color: lit as it faces the light, `tone` lighter (or darker). */
function shade(normal: readonly number[], tone: number): string {
  const facing = Math.max(0, normal[0] * LIGHT[0] + normal[1] * LIGHT[1] + normal[2] * LIGHT[2]);
  const pct = Math.min(60, Math.max(3, 7 + facing * 17 + tone * 30));
  return `color-mix(in srgb, var(--ink-primary) ${pct.toFixed(1)}%, var(--page))`;
}

type W3 = [number, number, number];
const sub = (a: W3, b: W3): W3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: W3, b: W3): W3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: W3, b: W3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mean = (pts: W3[]): W3 => {
  const n = pts.length;
  return [pts.reduce((s, p) => s + p[0], 0) / n, pts.reduce((s, p) => s + p[1], 0) / n, pts.reduce((s, p) => s + p[2], 0) / n];
};

/** A model's faces as they're drawn, back to front: each its outline on the screen and its fill, and lines on it. */
interface Drawn {
  faces: { d: string; fill: string; edge: boolean }[];
  decals: string[];
}

/**
 * Draws a model (see Solid) standing in its slot — `x0` its left edge across the floor (floor px from the screen's
 * middle), `front` how far back from the hinge its front is, `unit` floor px to the model's own unit — upright, or
 * (`mirrored`) as the floor reflects it. In the room's perspective: the room's 3D (x across, y down the screen from
 * the hinge, z toward you), you at z = PERSPECTIVE_PX. A closed solid's faces turned away from you are left out, and
 * the solids drawn farthest first.
 */
function drawModel(solids: Solid[], x0: number, front: number, unit: number, width: number, hinge: number, mirrored: boolean): Drawn {
  const world = ([x, f, y]: V3): W3 => {
    const across = x0 + x * unit;
    const d = front - f * unit;
    const h = (mirrored ? -y : y) * unit;
    return [across, d * COS - h * SIN, d * SIN + h * COS];
  };
  const screen = ([X, Y, Z]: W3): [number, number] => {
    const s = PERSPECTIVE_PX / (PERSPECTIVE_PX - Math.min(Z, PERSPECTIVE_PX * 0.97));
    return [width / 2 + X * s, hinge + Y * s];
  };
  const eye: W3 = [0, 0, PERSPECTIVE_PX];
  const placed = solids.map((solid) => {
    const faces = solid.faces.map((face) => face.map(world));
    return { solid, faces, center: mean(faces.flat()) };
  });
  placed.sort((a, b) => a.solid.layer - b.solid.layer || a.center[2] - b.center[2] || a.center[1] - b.center[1]);
  const drawn: Drawn = { faces: [], decals: [] };
  for (const { solid, faces, center } of placed) {
    for (const face of faces) {
      const mid = mean(face);
      let normal = cross(sub(face[1], face[0]), sub(face[2], face[0]));
      const len = Math.hypot(...normal) || 1;
      normal = [normal[0] / len, normal[1] / len, normal[2] / len];
      if (solid.closed) {
        // Facing out of the solid, and toward you — else it's hidden behind the rest of it.
        if (dot(normal, sub(mid, center)) < 0) normal = [-normal[0], -normal[1], -normal[2]];
        if (dot(normal, sub(eye, mid)) <= 0) continue;
      } else if (dot(normal, sub(eye, mid)) < 0) normal = [-normal[0], -normal[1], -normal[2]];
      // A round solid's sides are one surface: no edges between them (its top's still outlined).
      drawn.faces.push({ d: path(face.map(screen)), fill: shade(normal, solid.tone), edge: !solid.smooth || face === faces[0] });
    }
    for (const line of solid.decals ?? []) drawn.decals.push(path(line.map(world).map(screen), false));
  }
  return drawn;
}

/**
 * The League Room's buttons: a row of models standing on its floor (see floorButtonRow), each what it's for — a park
 * bench, two teams' bars of points, stacks of coins, written pages and a quill, a trophy — in the room's
 * perspective, lit from above, and reflected in the floor under them. Pointed at, lit up; pressed, they give a
 * little. Gone (`hidden`) while a panel's up over them.
 *
 * The room's still, so they're drawn once for the screen they're on — again only if its size changes. Nothing else
 * redraws them: pointing at one lights it by the browser alone (a CSS filter, no new drawing), and the page's own
 * changes pass them by (see FloorButtons' memo).
 */
export const FloorButtons = memo(
  FloorButtonsDrawn,
  (a, b) =>
    a.width === b.width &&
    a.height === b.height &&
    a.hidden === b.hidden &&
    a.only === b.only &&
    a.onPick === b.onPick &&
    a.row.share === b.row.share &&
    a.row.width === b.row.width &&
    a.row.height === b.row.height &&
    a.row.gap === b.row.gap &&
    a.row.depth === b.row.depth
);

function FloorButtonsDrawn({
  width,
  height,
  row,
  hidden,
  only,
  onPick,
}: {
  width: number;
  height: number;
  row: FloorButtonRow;
  hidden: boolean;
  /** Just this one, in the middle of the floor (see FloorButtonSwiper). */
  only?: FloorAction;
  onPick: (action: FloorAction) => void;
}) {
  const hinge = height * row.share;
  const { share, width: unit, gap, depth } = row;
  // Drawn once for the screen they're on.
  const slots = useMemo(() => {
    const shown = only ? FLOOR_ACTIONS.filter((a) => a.id === only) : FLOOR_ACTIONS;
    const n = shown.length;
    const total = n * unit + (n - 1) * gap;
    const at = height * share;
    return shown.map((action, k) => {
      const i = FLOOR_ACTIONS.indexOf(action);
      const x0 = -total / 2 + k * (unit + gap);
      const up = drawModel(SOLIDS[i], x0, depth, unit, width, at, false);
      const down = drawModel(SOLIDS[i], x0, depth, unit, width, at, true);
      // What's tapped: the slot's whole box, as it stands.
      const corners = ([0, 1] as const).flatMap((x) =>
        ([0, BLOCK.thick] as const).flatMap((f) => ([0, BLOCK.height] as const).map((y) => standing(x0 + x * unit, depth - f * unit, y * unit, width, at)))
      );
      const [xs, ys] = [corners.map((c) => c[0]), corners.map((c) => c[1])];
      const hit = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
      return { action, up, down, hit };
    });
  }, [width, height, share, unit, gap, depth, only]);
  const reflectTop = standing(0, row.depth, 0, width, hinge)[1];
  const reflectBottom = standing(0, row.depth, -row.height, width, hinge)[1];
  const fade = "floor-buttons-fade";
  const edge = { stroke: "var(--ink-primary)", strokeOpacity: 0.4, strokeWidth: 0.75, strokeLinejoin: "round" as const };
  // No edge: its own color round it, so no seam shows between it and the next.
  const seamless = (fill: string) => ({ stroke: fill, strokeWidth: 0.75, strokeLinejoin: "round" as const });
  return (
    <svg
      className={`pointer-events-none fixed inset-0 z-[3] h-full w-full transition-opacity duration-300 ${hidden ? "opacity-0" : ""}`}
      aria-hidden={hidden || undefined}
    >
      <defs>
        <linearGradient id={`${fade}-g`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={reflectTop} y2={reflectBottom}>
          <stop offset="0" stopColor="white" stopOpacity="0.3" />
          <stop offset="0.75" stopColor="white" stopOpacity="0" />
        </linearGradient>
        <mask id={fade} maskUnits="userSpaceOnUse" x="0" y="0" width={width} height={height}>
          <rect x="0" y={reflectTop} width={width} height={Math.max(0, reflectBottom - reflectTop)} fill={`url(#${fade}-g)`} />
        </mask>
      </defs>
      {/* Their reflections in the floor, upside down under them, fading out as they go. */}
      <g mask={`url(#${fade})`}>
        {slots.map(({ action, down }) => (
          <g key={action.id}>
            {down.faces.map((f, j) => (
              <path key={j} d={f.d} fill={f.fill} {...(f.edge ? edge : seamless(f.fill))} />
            ))}
          </g>
        ))}
      </g>
      {slots.map(({ action, up, hit }) => (
        <g
          key={action.id}
          role="button"
          tabIndex={hidden ? -1 : 0}
          aria-label={action.label}
          className={`group cursor-pointer outline-none ${hidden ? "" : "pointer-events-auto"}`}
          onClick={() => onPick(action.id)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" && e.key !== " ") return;
            e.preventDefault();
            onPick(action.id);
          }}
        >
          <title>{action.label}</title>
          {/* Its whole slot, to tap — outlined when it has the keyboard's focus. */}
          <rect x={hit.x} y={hit.y} width={hit.w} height={hit.h} fill="transparent" stroke="var(--ink-primary)" strokeOpacity={0} className="group-focus-visible:[stroke-opacity:0.6]" />
          {/* Pointed at, lit up (the browser's doing, nothing drawn again); pressed, it gives a little, down into the floor. */}
          <g className="transition-[transform,filter] duration-150 group-hover:[filter:brightness(1.35)] group-active:translate-y-[2px]">
            {up.faces.map((f, j) => (
              <path key={j} d={f.d} fill={f.fill} {...(f.edge ? edge : seamless(f.fill))} />
            ))}
            <g fill="none" stroke="var(--ink-primary)" strokeOpacity={0.55} strokeWidth={1} strokeLinecap="round">
              {up.decals.map((d, j) => (
                <path key={j} d={d} />
              ))}
            </g>
          </g>
        </g>
      ))}
    </svg>
  );
}

/**
 * The League Room's views one at a time, on a phone: swiped through — left for the next, right for the one before,
 * round from the last to the first — the page whose view it is (`page`) told on (`onPage`), as its button would open
 * it. A sideways swipe anywhere under the header and over the tab bar, whatever it starts over: what's there carries on
 * as it would (a list still scrolls), left alone only where something moves sideways itself (`data-no-swipe`, the
 * payouts' floor). Under the tab bar's buttons, a dot for each page, the one shown lit. From tablet width up (no tab
 * bar, no dots), the same with a mouse dragged sideways — and (`trackpad`) a trackpad's two-finger swipe.
 */
export function FloorPager({
  pages,
  page,
  onPage,
  hidden,
  floorBottom,
  trackpad = false,
}: {
  pages: number;
  page: number;
  onPage: (page: number) => void;
  /** No swiping, nor dots (a player's card is up). */
  hidden: boolean;
  /** Where the tab bar starts on the screen: swipes start above it. */
  floorBottom: number;
  /** A trackpad's two-finger swipe sideways steps too. */
  trackpad?: boolean;
}) {
  // The page and its handler as they are when a swipe ends (the listeners kept, not added again for each).
  const now = useRef({ page, onPage });
  useEffect(() => {
    now.current = { page, onPage };
  }, [page, onPage]);
  useEffect(() => {
    if (hidden) return;
    let start: { x: number; y: number; id: number } | null = null;
    const down = (e: PointerEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      if (e.clientY > floorBottom) return;
      if (target?.closest("a, input, select, textarea, [contenteditable='true'], header, nav, [data-no-swipe]")) return;
      start = { x: e.clientX, y: e.clientY, id: e.pointerId };
    };
    const up = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return;
      const [dx, dy] = [e.clientX - start.x, e.clientY - start.y];
      start = null;
      if (Math.abs(dx) < 36 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      now.current.onPage((now.current.page + (dx < 0 ? 1 : -1) + pages) % pages);
      // A swipe that ends on a button isn't a press of it (the click that follows, if any, swallowed).
      const swallow = (c: MouseEvent) => (c.stopPropagation(), c.preventDefault());
      window.addEventListener("click", swallow, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 300);
    };
    const cancel = (e: PointerEvent) => {
      if (start && e.pointerId === start.id) start = null;
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", cancel, true);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", cancel, true);
    };
  }, [hidden, floorBottom, pages]);
  // A trackpad's swipe: its sideways scrolling added up till it's far enough for a step — one a swipe, however long
  // it coasts (the next only once it's been still a moment). Not over anything that scrolls sideways itself.
  useEffect(() => {
    if (hidden || !trackpad) return;
    let sum = 0;
    let spent = false;
    let still = 0;
    const wheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) * 1.5) return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest("[data-no-swipe], input, textarea, select")) return;
      for (let el = target; el && el !== document.body; el = el.parentElement) {
        if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return;
      }
      window.clearTimeout(still);
      still = window.setTimeout(() => {
        sum = 0;
        spent = false;
      }, 280);
      if (spent) return;
      sum += e.deltaX;
      if (Math.abs(sum) < 90) return;
      spent = true;
      now.current.onPage((now.current.page + (sum > 0 ? 1 : -1) + pages) % pages);
    };
    window.addEventListener("wheel", wheel, { passive: true });
    return () => {
      window.removeEventListener("wheel", wheel);
      window.clearTimeout(still);
    };
  }, [hidden, trackpad, pages]);
  if (typeof document === "undefined") return null;
  return createPortal(
    // In the strip under the tab bar's buttons: over the home indicator, on a phone with one (its top 13px up the 34px
    // safe area, the buttons' row 21px up), or along the bar's own foot.
    <div
      aria-hidden
      className={`pointer-events-none fixed inset-x-0 z-[51] flex justify-center gap-1.5 transition-opacity duration-300 md:hidden ${hidden ? "opacity-0" : ""}`}
      style={{ bottom: "max(3px, calc(env(safe-area-inset-bottom) - 20px))" }}
    >
      {Array.from({ length: pages }, (_, i) => (
        <span key={i} className={`h-1.5 w-1.5 rounded-full ${i === page ? "bg-ink-primary" : "bg-[color-mix(in_srgb,var(--ink-primary)_25%,transparent)]"}`} />
      ))}
    </div>,
    document.body
  );
}

/** Each button's icon for the tiles (see ActionTiles): flat line drawings on a 24 px square, in the ink's color. */
const TILE_ICONS: Record<FloorAction, React.ReactNode> = {
  // A bench, side on: its back rail, its seat, its legs.
  bench: <path d="M5 6.5h14M5 6.5v6M19 6.5v6M3 12.5h18M6 12.5v6M18 12.5v6M5 9.5h14" />,
  // Two teams' points over the week: a line each, the other's fainter, on a pair of axes.
  graph: (
    <>
      <path d="M4 4v16h16" />
      <path d="M7 15.5l3.5-4 3 2.5 5-6.5" />
      <path d="M7 17.5l3.5-1.5 3 .5 5-3" strokeOpacity={0.45} />
    </>
  ),
  // A coin: the money paid out.
  payouts: (
    <>
      <circle cx={12} cy={12} r={8.5} />
      <path d="M14.6 9.4c-.5-.9-1.5-1.4-2.6-1.4-1.5 0-2.6.8-2.6 2s1.1 1.7 2.6 2 2.7.8 2.7 2.1-1.2 2-2.7 2c-1.2 0-2.2-.5-2.7-1.4M12 6.5v11" />
    </>
  ),
  // A page written on, a corner turned.
  writeups: <path d="M6.5 3.5h8l3.5 3.5v13.5H6.5zM14.5 3.5V7H18M9 11h6.5M9 14h6.5M9 17h4" />,
  // A trophy: the league's past winners.
  history: <path d="M8 4h8v5a4 4 0 0 1-8 0zM8 5.5H5.5a2.5 2.5 0 0 0 3 4.4M16 5.5h2.5a2.5 2.5 0 0 1-3 4.4M12 13v3.5M9 20h6M10 16.5h4V20h-4z" />,
};

/** A tile's name, where the button's own is too long for it. */
const TILE_LABEL: Partial<Record<FloorAction, string>> = { history: "History" };

/**
 * The League Room's buttons as small square tiles in a row that slides sideways (from laptop width up, across the
 * top of the right-hand column) — by a wheel or a trackpad over it, or dragged: each a flat line icon of what it's
 * for (a bench, two teams' lines of points, a coin, a written page, a trophy) over its name. The one whose panel's
 * up, filled in ink; pointed at, outlined.
 */
export function ActionTiles({
  active,
  onPick,
  only,
}: {
  active: FloorAction | null;
  onPick: (action: FloorAction) => void;
  /** Just these of the room's buttons (from tablet width up: the bench, the rest stepped through, see FloorArrows). */
  only?: FloorAction[];
}) {
  // Slid by the wheel (down, along it) and dragged — kept from the column it's in, which would scroll instead.
  const [row, setRow] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!row) return;
    let drag: { x: number; left: number; moved: boolean } | null = null;
    const wheel = (e: WheelEvent) => {
      if (row.scrollWidth <= row.clientWidth) return;
      e.preventDefault();
      e.stopPropagation();
      row.scrollLeft += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    };
    const down = (e: PointerEvent) => {
      e.stopPropagation();
      drag = { x: e.clientX, left: row.scrollLeft, moved: false };
    };
    const move = (e: PointerEvent) => {
      if (!drag) return;
      e.stopPropagation();
      if (Math.abs(e.clientX - drag.x) > 4) drag.moved = true;
      if (drag.moved) row.scrollLeft = drag.left - (e.clientX - drag.x);
    };
    const up = (e: PointerEvent) => {
      if (!drag) return;
      e.stopPropagation();
      // A drag isn't a press.
      if (drag.moved) row.addEventListener("click", (c) => (c.stopPropagation(), c.preventDefault()), { capture: true, once: true });
      drag = null;
    };
    row.addEventListener("wheel", wheel, { passive: false });
    row.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up, true);
    return () => {
      row.removeEventListener("wheel", wheel);
      row.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
    };
  }, [row]);
  return (
    <div ref={setRow} className="flex select-none gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="toolbar" aria-label="The league's room">
      {FLOOR_ACTIONS.filter((action) => !only || only.includes(action.id)).map((action) => {
        const on = active === action.id;
        return (
          <button
            key={action.id}
            type="button"
            aria-pressed={on}
            aria-label={action.label}
            title={action.label}
            onClick={() => onPick(action.id)}
            className={`flex h-14 min-w-[3.75rem] flex-1 basis-0 flex-col items-center justify-center gap-1 border px-1 transition-colors active:translate-y-px ${
              on
                ? "border-ink-primary bg-ink-primary text-page"
                : "border-[color-mix(in_srgb,var(--ink-primary)_22%,transparent)] text-ink-primary hover:border-[color-mix(in_srgb,var(--ink-primary)_60%,transparent)]"
            }`}
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              {TILE_ICONS[action.id]}
            </svg>
            <span className="w-full truncate text-center text-[0.5625rem] font-bold uppercase leading-tight tracking-wide">{TILE_LABEL[action.id] ?? action.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * The League Room's views stepped through from tablet width up (see FloorPager): an arrow at each outer edge of the
 * floor, halfway down it (`top`, its middle's screen y), the view it goes to named under it — the one before at the
 * left, the next at the right, round from the last to the first.
 */
export function FloorArrows({ labels, page, onPage, top, hidden = false }: { labels: string[]; page: number; onPage: (page: number) => void; top: number; hidden?: boolean }) {
  const n = labels.length;
  const arrow = (by: -1 | 1) => {
    const to = (page + by + n) % n;
    const Icon = by < 0 ? ChevronLeftIcon : ChevronRightIcon;
    return (
      <button
        type="button"
        onClick={() => onPage(to)}
        aria-label={`${by < 0 ? "Back to" : "On to"} ${labels[to]}`}
        title={labels[to]}
        className={`group fixed z-[7] flex w-20 -translate-y-1/2 flex-col items-center gap-1.5 ${by < 0 ? "left-2" : "right-2"}`}
        style={{ top }}
      >
        <span className="flex h-11 w-11 items-center justify-center border border-[color-mix(in_srgb,var(--ink-primary)_35%,transparent)] bg-page/60 text-ink-primary backdrop-blur-[2px] transition-[transform,border-color] group-hover:border-ink-primary group-active:scale-90">
          <Icon width={20} height={20} />
        </span>
        <span className="max-w-full truncate text-[0.5625rem] font-bold uppercase tracking-wide text-ink-muted transition-colors group-hover:text-ink-primary">{labels[to]}</span>
      </button>
    );
  };
  return (
    <div className={`transition-opacity duration-300 ${hidden ? "pointer-events-none opacity-0" : ""}`} inert={hidden}>
      {arrow(-1)}
      {arrow(1)}
    </div>
  );
}

/** A panel's ×, at the right of its title row. */
export function CloseButton({ onClose, label = "Close" }: { onClose: () => void; label?: string }) {
  return (
    <button
      type="button"
      onClick={onClose}
      aria-label={label}
      title={label}
      className="ml-auto flex h-7 w-7 shrink-0 items-center justify-center border border-ink-primary text-base font-bold leading-none text-ink-primary transition-transform active:scale-90"
    >
      ×
    </button>
  );
}

/** How long a panel takes to come up out of the floor, or go back down into it (ms). */
const RISE_MS = 450;

/**
 * A panel up out of the front of the room's floor, as the home page's Red Zone comes up: cut off at the line it comes up
 * out of (`bottom`, screen y), rising from under it to `top`, with no backing of its own, its title across its top —
 * and (`back`, from laptop width up, where the header has no back button of its own) a way back to the floor's buttons.
 * Sinks back down when it's closed (`open` null), then leaves.
 */
export function FrontPanel({
  open,
  title,
  top,
  bottom,
  className = "",
  left,
  width,
  back,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  top: number;
  bottom: number;
  className?: string;
  /** Across the screen: its left edge and width (px) — else `className` places it. */
  left?: number;
  width?: number;
  back?: () => void;
  /** Its × in the top right. */
  onClose?: () => void;
  children: React.ReactNode;
}) {
  // Up (or on its way), and drawn at all: kept drawn while it sinks.
  const [up, setUp] = useState(false);
  const [drawn, setDrawn] = useState(open);
  useEffect(() => {
    if (open) {
      const show = requestAnimationFrame(() => {
        setDrawn(true);
        requestAnimationFrame(() => setUp(true));
      });
      return () => cancelAnimationFrame(show);
    }
    const sink = requestAnimationFrame(() => setUp(false));
    const gone = window.setTimeout(() => setDrawn(false), RISE_MS);
    return () => {
      cancelAnimationFrame(sink);
      window.clearTimeout(gone);
    };
  }, [open]);
  if (!drawn && !open) return null;
  return (
    <div data-floor-ui className={`fixed z-[6] overflow-hidden ${className}`} style={{ top, height: Math.max(0, bottom - top), left, width }}>
      <section
        aria-label={title}
        className="flex h-full flex-col gap-2 transition-transform ease-out"
        style={{ transform: up ? "translateY(0)" : "translateY(100%)", transitionDuration: `${RISE_MS}ms` }}
      >
        <h2 className="flex shrink-0 items-center gap-1 text-xs font-bold uppercase tracking-wide text-ink-primary">
          {back ? (
            <button type="button" onClick={back} aria-label="Back" title="Back" className="-ml-1 flex h-6 w-6 items-center justify-center text-ink-secondary transition-colors hover:text-ink-primary">
              <ChevronLeftIcon width={16} height={16} />
            </button>
          ) : null}
          {title}
          {onClose ? <CloseButton onClose={onClose} label={`Close ${title}`} /> : null}
        </h2>
        <div className="min-h-0 flex-1">{children}</div>
      </section>
    </div>
  );
}
