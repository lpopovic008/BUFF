"use client";

import { useRef } from "react";
import { BRACKET, SlotView } from "@/lib/cfp-bracket";
import { floorAt, floorDepth, floorPoint, floorScale } from "@/lib/grid-room";
import { BOX_H, BOX_W, BRACKET_H, BRACKET_W, bracketLines, BracketViewport, SLOT_BOX } from "./BracketWall";

/** How far in from the floor's top and bottom, and the screen's sides, the map lies (px). */
const MARGIN_Y = 14;
const MARGIN_X = 16;
/** The widest the map's near edge is on the screen (px): on a wide screen a map, not the whole floor. */
const MAX_ACROSS = 560;
const LINES = bracketLines();

/**
 * Where the map of the bracket lies on the floor: across, how wide it is (floor px either side of the middle), and how
 * far back its far and near edges are — the bracket's own shape, its near edge as near as the floor's foot and as wide
 * as the screen lets it be, up to MAX_ACROSS (where the floor's least squashed by looking along it), reaching no further
 * back than the horizon.
 */
function mapPlace(width: number, height: number, share: number, bottom: number) {
  const horizon = floorDepth(height * share + MARGIN_Y, height, share);
  const aspect = BRACKET_W / BRACKET_H;
  const across = Math.min(width - 2 * MARGIN_X, MAX_ACROSS);
  const near = floorDepth(bottom - MARGIN_Y, height, share);
  const half = across / floorScale(near) / 2;
  const far = near - (2 * half) / aspect;
  // Too deep for the floor (a wide screen): narrower, its far edge at the horizon.
  return far >= horizon ? { far, near, half } : { far: horizon, near, half: (aspect * (near - horizon)) / 2 };
}

/**
 * The bracket drawn small on the floor, flat on it — every game's box and the lines between them, your picks' and the
 * live games' lit — with the part of it the wall shows now marked out on it. Pressed or dragged on, the wall's brought
 * round to that part (`onAim`, in the bracket's px).
 */
export function BracketFloorMap({
  room,
  slots,
  viewport,
  onAim,
}: {
  room: { width: number; height: number; share: number; bottom: number };
  slots: Map<string, SlotView>;
  viewport: BracketViewport | null;
  onAim: (x: number, y: number, smooth: boolean) => void;
}) {
  const { width, height, share, bottom } = room;
  const place = mapPlace(width, height, share, bottom);
  // A point of the bracket (its px) where it shows on the screen.
  const at = (x: number, y: number) => floorPoint(-place.half + (x / BRACKET_W) * 2 * place.half, place.far + (y / BRACKET_H) * (place.near - place.far), width, height, share);
  const quad = (x: number, y: number, w: number, h: number) =>
    [at(x, y), at(x + w, y), at(x + w, y + h), at(x, y + h)].map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`).join(" ");
  // A screen point back to the bracket's px.
  const toBracket = (clientX: number, clientY: number): [number, number] => {
    const [across, d] = floorAt(clientX, clientY, width, height, share);
    return [((across + place.half) / (2 * place.half)) * BRACKET_W, ((d - place.far) / (place.near - place.far)) * BRACKET_H];
  };
  const dragging = useRef(false);
  const aim = (e: React.PointerEvent, smooth: boolean) => {
    const [x, y] = toBracket(e.clientX, e.clientY);
    onAim(Math.max(0, Math.min(BRACKET_W, x)), Math.max(0, Math.min(BRACKET_H, y)), smooth);
  };
  return (
    <svg className="pointer-events-none fixed inset-0 z-10 h-full w-full" aria-hidden>
      {/* The map's own ground, faintly marked out on the floor. */}
      <polygon points={quad(0, 0, BRACKET_W, BRACKET_H)} fill="color-mix(in srgb, var(--page) 55%, transparent)" stroke="color-mix(in srgb, var(--ink-muted) 45%, transparent)" strokeWidth={1} />
      {LINES.map(([x1, y1, x2, y2], i) => {
        const [a, b] = [at(x1, y1), at(x2, y2)];
        return <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="var(--ink-muted)" strokeWidth={1} />;
      })}
      {BRACKET.map((slot) => {
        const view = slots.get(slot.id);
        const box = SLOT_BOX[slot.id];
        const live = view?.game?.state === "in";
        const picked = !!view?.pick;
        const color = view?.right === true ? "var(--status-good)" : view?.right === false ? "var(--status-critical)" : "var(--ink-primary)";
        return (
          <polygon
            key={slot.id}
            points={quad(box.x, box.cy - BOX_H / 2, BOX_W, BOX_H)}
            fill={picked || live ? `color-mix(in srgb, ${color} ${live ? 35 : 18}%, transparent)` : "color-mix(in srgb, var(--page) 70%, transparent)"}
            stroke={live ? "var(--ink-primary)" : "var(--ink-muted)"}
            strokeWidth={live ? 1.5 : 1}
          />
        );
      })}
      {viewport ? (
        // What the wall shows: lit, in a bright outline.
        <polygon
          points={quad(viewport.left, viewport.top, viewport.width, viewport.height)}
          fill="color-mix(in srgb, var(--ink-primary) 12%, transparent)"
          stroke="var(--ink-primary)"
          strokeWidth={2}
        />
      ) : null}
      {/* Where it's pressed and dragged on: the whole map. */}
      <polygon
        points={quad(0, 0, BRACKET_W, BRACKET_H)}
        fill="transparent"
        stroke="none"
        className="pointer-events-auto cursor-pointer touch-none"
        onPointerDown={(e) => {
          dragging.current = true;
          (e.target as Element).setPointerCapture(e.pointerId);
          aim(e, true);
        }}
        onPointerMove={(e) => dragging.current && aim(e, false)}
        onPointerUp={() => (dragging.current = false)}
        onPointerCancel={() => (dragging.current = false)}
      />
    </svg>
  );
}
