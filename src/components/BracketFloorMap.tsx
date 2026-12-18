"use client";

import { useEffect, useRef, useState } from "react";
import { BRACKET, SlotView } from "@/lib/cfp-bracket";
import { floorAt, floorDepth, floorPointUp, floorScale } from "@/lib/grid-room";
import { BracketViewport, DEFAULT_LAYOUT, SlotBox } from "./BracketWall";

/** How far in from the floor's top and bottom, and the screen's sides, the bracket lies (px). */
const MARGIN_TOP = 12;
const MARGIN_BOTTOM = 10;
const MARGIN_X = 12;
/** How much bigger a game is stood up than lying flat; and the tallest it stands, of the floor's height on the screen. */
const POP = 1.15;
const TALLEST = 0.2;
/** How much of the floor between a game and the row behind it it may stand up over, on the screen. */
const ROOM_BEHIND = 0.85;
/** The widest the bracket is at the floor's near edge, against the floor's height on the screen: on a wide screen, not
 * stretched out across all of it. */
const WIDEST = 3;
/** How long a game takes to stand up off the floor, or lie back down (ms). */
const LIFT_MS = 280;
/** How much of a game has to be in view on the wall for it to stand up on the floor. */
const IN_VIEW_SHARE = 0.5;

/**
 * Where the bracket lies on the floor, in the floor's own px — so it runs back with the floor's grid: across, how wide it
 * is (either side of the middle) — as wide as the screen at the floor's foot (on a wide screen, WIDEST times the floor's
 * height) — and back, from just under the horizon to the floor's foot.
 */
function mapPlace(width: number, height: number, share: number, bottom: number) {
  const top = height * share + MARGIN_TOP;
  const foot = bottom - MARGIN_BOTTOM;
  const far = floorDepth(top, height, share);
  const near = floorDepth(foot, height, share);
  const half = Math.min(width / 2 - MARGIN_X, (WIDEST * (foot - top)) / 2) / floorScale(near);
  return { top, foot, far, near, half };
}

const ease = (t: number) => t * t * (3 - 2 * t);

/** How much of a game's box (in the bracket's px) the wall shows. */
function shareInView(box: SlotBox, view: BracketViewport): number {
  const [top, bottom] = [box.cy - box.row, box.cy + box.row];
  const across = Math.min(box.x + box.w, view.left + view.width) - Math.max(box.x, view.left);
  const down = Math.min(bottom, view.top + view.height) - Math.max(top, view.top);
  return across <= 0 || down <= 0 ? 0 : (across * down) / (box.w * 2 * box.row);
}

/**
 * How far each game's stood up (0 lying flat on the floor, 1 upright): easing toward up for those in `up`, down for the
 * rest.
 */
function useLift(up: Set<string>): Record<string, number> {
  const [lift, setLift] = useState<Record<string, number>>({});
  const now = useRef<Record<string, number>>({});
  const key = [...up].sort().join(",");
  const target = useRef(up);
  useEffect(() => {
    target.current = up;
  });
  useEffect(() => {
    let frame = 0;
    let last = performance.now();
    const step = (time: number) => {
      const by = Math.min(1, (time - last) / LIFT_MS);
      last = time;
      let moving = false;
      const next: Record<string, number> = {};
      for (const slot of BRACKET) {
        const to = target.current.has(slot.id) ? 1 : 0;
        const at = now.current[slot.id] ?? 0;
        const v = to > at ? Math.min(to, at + by) : Math.max(to, at - by);
        next[slot.id] = v;
        if (v !== to) moving = true;
      }
      now.current = next;
      setLift(next);
      frame = moving ? requestAnimationFrame(step) : 0;
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [key]);
  return lift;
}

/**
 * The whole bracket across the floor, lying on it — every game's box and the lines between them, your picks' and the
 * live games' lit. The games the wall shows now stand up off the floor, square to it, facing you, their teams on them.
 * Pressed or dragged on, the wall's brought round to that part (`onAim`, in the bracket's px).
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
  // The bracket as the wall has it laid out (its columns as wide as there), its px the floor's to place.
  const layout = viewport?.layout ?? DEFAULT_LAYOUT;
  const [bracketW, bracketH, slotBox] = [layout.width, layout.height, layout.boxes];
  // From one row of games to the next behind it, in the floor's px (one quarterfinal to the next).
  const rowStep = ((slotBox.QF2.cy - slotBox.QF1.cy) / bracketH) * (place.near - place.far);
  const acrossOf = (x: number) => -place.half + (x / bracketW) * 2 * place.half;
  const depthOf = (y: number) => place.far + (y / bracketH) * (place.near - place.far);
  // A point of the bracket (its px) where it shows on the screen, lying on the floor.
  const at = (x: number, y: number) => floorPointUp(acrossOf(x), depthOf(y), 0, width, height, share);
  const pts = (corners: [number, number][]) => corners.map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`).join(" ");
  // A screen point back to the bracket's px.
  const toBracket = (clientX: number, clientY: number): [number, number] => {
    const [across, d] = floorAt(clientX, clientY, width, height, share);
    return [((across + place.half) / (2 * place.half)) * bracketW, ((d - place.far) / (place.near - place.far)) * bracketH];
  };
  const dragging = useRef(false);
  const aim = (e: React.PointerEvent, smooth: boolean) => {
    const [x, y] = toBracket(e.clientX, e.clientY);
    onAim(Math.max(0, Math.min(bracketW, x)), Math.max(0, Math.min(bracketH, y)), smooth);
  };

  const up = new Set(viewport ? BRACKET.filter((s) => shareInView(slotBox[s.id], viewport) >= IN_VIEW_SHARE).map((s) => s.id) : []);
  const lift = useLift(up);
  // Flat ones first; then those standing, from the back forward — the nearer in front.
  const order = [...BRACKET].sort((a, b) => {
    const [la, lb] = [lift[a.id] ?? 0, lift[b.id] ?? 0];
    if ((la > 0) !== (lb > 0)) return la > 0 ? 1 : -1;
    return slotBox[a.id].cy - slotBox[b.id].cy;
  });

  return (
    <svg className="pointer-events-none fixed inset-0 z-10 h-full w-full" aria-hidden>
      {layout.lines.map(([x1, y1, x2, y2], i) => {
        const [a, b] = [at(x1, y1), at(x2, y2)];
        return <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="var(--ink-muted)" strokeWidth={1} />;
      })}
      {order.map((slot) => {
        const view = slots.get(slot.id);
        const box = slotBox[slot.id];
        const t = lift[slot.id] ?? 0;
        // Hinged at its near edge, rising till it stands square to the floor facing you, POP times bigger — as tall,
        // against its width, as it is on the wall: to TALLEST of the floor's height on the screen, and no taller than
        // the floor between it and the row of games behind it (all of them up at once, none hides another). A point `f`
        // of the way up from its near edge, at `x` across.
        const st = ease(t);
        const theta = (st * Math.PI) / 2;
        const base = depthOf(box.cy + box.row);
        const flatBack = base - depthOf(box.cy - box.row);
        const centre = acrossOf(box.x + box.w / 2);
        const grow = 1 + (POP - 1) * Math.sin(theta);
        const behind = floorPointUp(centre, base - rowStep, 0, width, height, share)[1];
        const [foot, perUp] = [floorPointUp(centre, base, 0, width, height, share)[1], floorPointUp(centre, base, 1, width, height, share)[1]];
        const tall = Math.min(
          ((2 * box.row * 2 * place.half) / bracketW) * POP,
          (TALLEST * (place.foot - place.top)) / floorScale(base),
          (ROOM_BEHIND * (foot - behind)) / Math.max(1e-6, foot - perUp)
        );
        const point = (x: number, f: number): [number, number] =>
          floorPointUp(centre + (acrossOf(x) - centre) * grow, base - f * flatBack * Math.cos(theta), f * tall * Math.sin(theta), width, height, share);
        const quad = (f0: number, f1: number) => pts([point(box.x, f0), point(box.x + box.w, f0), point(box.x + box.w, f1), point(box.x, f1)]);
        const live = view?.game?.state === "in";
        const standing = t > 0;
        const color = view?.right === true ? "var(--status-good)" : view?.right === false ? "var(--status-critical)" : "var(--ink-primary)";
        const ground = standing ? "color-mix(in srgb, var(--page) 90%, transparent)" : "color-mix(in srgb, var(--page) 70%, transparent)";
        // Its two teams, a row each: the far row (the first team) on top once it's up.
        const sides = (view?.sides ?? []).map((side, i) => {
          const team = side.actual ?? side.picked;
          const picked = !!team && view?.pick?.id === team.id;
          const [f0, f1] = i === 0 ? [0.5, 1] : [0, 0.5];
          return { team, picked, yours: !side.actual && !!side.picked, f0, f1 };
        });
        return (
          <g key={slot.id}>
            {sides.map((s, i) => (
              <polygon
                key={i}
                points={quad(s.f0, s.f1)}
                fill={s.picked || live ? `color-mix(in srgb, ${color} ${live ? 35 : 22}%, var(--page))` : ground}
                stroke="none"
              />
            ))}
            <polygon points={quad(0, 1)} fill="none" stroke={standing || live ? "var(--ink-primary)" : "var(--ink-muted)"} strokeWidth={standing ? 1.25 : live ? 1.5 : 1} />
            {standing ? <polyline points={pts([point(box.x, 0.5), point(box.x + box.w, 0.5)])} fill="none" stroke="var(--ink-muted)" strokeWidth={0.75} /> : null}
            {st > 0.6
              ? sides.map((s, i) => {
                  if (!s.team) return null;
                  // Upright, about a rectangle: its row's left, middle and height on the screen.
                  const [lx, top] = point(box.x, s.f1);
                  const [, foot] = point(box.x, s.f0);
                  const rowH = Math.abs(foot - top);
                  const size = rowH * 0.62;
                  const mid = (top + foot) / 2;
                  const fade = (st - 0.6) / 0.4;
                  if (size < 5) return null;
                  return (
                    <g key={`t${i}`} opacity={fade}>
                      {s.team.logo ? <image href={s.team.logo} x={lx + rowH * 0.25} y={mid - size / 2} width={size} height={size} preserveAspectRatio="xMidYMid meet" /> : null}
                      <text
                        x={lx + rowH * 0.25 + size + rowH * 0.22}
                        y={mid}
                        dominantBaseline="central"
                        fontSize={Math.min(12, rowH * 0.5)}
                        fontWeight={s.picked ? 800 : 600}
                        fill={s.yours ? "var(--ink-muted)" : "var(--ink-primary)"}
                        fontStyle={s.yours ? "italic" : undefined}
                        style={{ letterSpacing: "0.04em" }}
                      >
                        {s.team.abbr || s.team.name.slice(0, 4)}
                      </text>
                    </g>
                  );
                })
              : null}
          </g>
        );
      })}
      {/* Where it's pressed and dragged on: the whole floor the bracket lies across. */}
      <polygon
        points={pts([at(0, 0), at(bracketW, 0), at(bracketW, bracketH), at(0, bracketH)])}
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
