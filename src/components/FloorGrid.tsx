"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { FLOOR_TILT, floorDepth, floorY, gridColumns, gridRows, HOME_CAMERA, HORIZON_SHARE } from "@/lib/grid-room";
import type { FloorCameraStore } from "@/lib/floor-camera";
import type { FloorTiltStore } from "@/lib/floor-tilt";
import { onFieldHoles } from "@/lib/field-holes";

// How strongly the grid's lines show, and how they fade toward the horizon: from FAR_OPACITY of that at the
// hinge to all of it FULL_DEPTH_SHARE of the screen's height back on the floor.
export const LINE_OPACITY = 0.22;
// The horizon: as faint as the grid's far end, which runs up to it, fading out toward the screen's sides.
export const HORIZON_OPACITY = LINE_OPACITY * 0.4;
export const FAR_OPACITY = 0.4;
export const FULL_DEPTH_SHARE = 0.6;
const FADE_STOPS = 8;
/** Narrower than this (px), the room's on a phone. */
const PHONE_PX = 768;

/**
 * A mask (`id`) fading what's on the floor back toward the horizon: whole from screen y `whole` down, as faint as `far`
 * at the horizon (the grid's far end, FAR_OPACITY, unless given).
 */
export function FloorFade({
  id,
  width,
  height,
  share,
  whole,
  far = FAR_OPACITY,
}: {
  id: string;
  width: number;
  height: number;
  share: number;
  whole: number;
  far?: number;
}) {
  const horizon = height * share;
  return (
    <>
      <linearGradient id={`${id}-fade`} gradientUnits="userSpaceOnUse" x1="0" y1={horizon} x2="0" y2={whole}>
        <stop offset="0" stopColor="white" stopOpacity={far} />
        <stop offset="1" stopColor="white" stopOpacity="1" />
      </linearGradient>
      <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width={width} height={height}>
        <rect x="0" y={horizon} width={width} height={height - horizon} fill={`url(#${id}-fade)`} />
      </mask>
    </>
  );
}

/**
 * The room's floor grid, drawn flat on the screen where its lines fall (see grid-room.ts) rather than painted on
 * the laid-back floor — so every line is a wire one device pixel wide, near or far, whatever the browser's zoom.
 * The horizon, then across, a line every grid square back from it; running back, lines meeting at the horizon's
 * middle, the screen's middle down the middle of a column of boxes. Fading toward the horizon, its far end as faint
 * as it. Moved and zoomed with the floor (`camera`, see floor-camera.ts), and laid back as far as it is (`tilt`, see
 * floor-tilt.ts).
 */
export function FloorGrid({
  share = HORIZON_SHARE,
  camera: store,
  tilt: tiltStore,
  hidden = false,
  away = false,
  holes,
}: {
  share?: number;
  camera?: FloorCameraStore;
  /** How far it's laid back, as it changes — as it lies, without one. */
  tilt?: FloorTiltStore;
  hidden?: boolean;
  /** Not drawn at all, the horizon too, at once: something else draws the floor for now (see LeagueRoomPayouts). */
  away?: boolean;
  /** The grid left out under the games' fields while they're out, round them (see DriveFields, field-holes). */
  holes?: boolean;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const camera = useFloorCamera(store).camera;
  const tilt = useSyncExternalStore(tiltStore?.subscribe ?? still, tiltStore?.get ?? (() => FLOOR_TILT), () => FLOOR_TILT);
  const [view, setView] = useState<{ width: number; height: number; dpr: number } | null>(null);
  // The fields' holes, set on the clip as they move (no render of the grid each frame of a swipe).
  const holesRef = useRef<SVGPathElement>(null);
  const ready = view !== null;
  useEffect(() => {
    if (!holes || !ready) return;
    return onFieldHoles((d) => holesRef.current?.setAttribute("d", d ?? "M-10000 -10000H20000V20000H-10000Z"));
  }, [holes, ready]);
  useEffect(() => {
    const svg = ref.current;
    if (!svg) return;
    const measure = () => setView({ width: svg.clientWidth, height: svg.clientHeight, dpr: window.devicePixelRatio || 1 });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(svg);
    // A browser zoom changes the device pixels per CSS pixel.
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  const lines = view
    ? {
        rows: gridRows(view.height, share, camera, tilt).filter((y) => y > view.height * share + 0.5),
        columns: gridColumns(view.width, view.height, share, camera, tilt),
      }
    : null;
  // One device pixel, and a row snapped to the middle of one, so it's a crisp wire.
  const wire = view ? 1 / view.dpr : 1;
  const snap = (y: number) => (view ? (Math.floor(y * view.dpr) + 0.5) / view.dpr : y);
  const horizon = view ? view.height * share : 0;
  // The horizon: a device pixel wide, as the grid's lines are — on a phone a whole CSS pixel, on a whole one, or on its
  // dense screen it's a hairline that all but vanishes.
  const phone = view ? view.width < PHONE_PX : false;
  const horizonWire = phone ? 1 : wire;
  const horizonY = phone ? Math.floor(horizon) + 0.5 : snap(horizon);
  const fullDepth = view ? view.height * FULL_DEPTH_SHARE : 1;
  const bottomDepth = view ? floorDepth(view.height, view.height, share, tilt) : 0;
  // Every line one shape, stroked with the fade back to the horizon: nothing made anew, or masked, as the floor moves.
  const d = lines
    ? lines.rows.map((y) => `M0 ${snap(y).toFixed(2)}H${view!.width}`).join("") +
      lines.columns.map((l) => `M${l.x1.toFixed(1)} ${l.y1.toFixed(1)}L${l.x2.toFixed(1)} ${l.y2.toFixed(1)}`).join("")
    : "";
  return (
    <svg ref={ref} className="absolute inset-0 h-full w-full" style={away ? { visibility: "hidden" } : undefined} aria-hidden>
      {view && lines ? (
        <>
          <defs>
            {/* The lines' fade, by how far back on the floor each point is (not how far up the screen). */}
            <linearGradient id="floor-grid-fade" gradientUnits="userSpaceOnUse" x1="0" y1={horizon} x2="0" y2={view.height}>
              {Array.from({ length: FADE_STOPS + 1 }, (_, i) => {
                const depth = (bottomDepth * i) / FADE_STOPS;
                const y = floorY(depth, view.height, share, tilt);
                const opacity = Math.min(1, FAR_OPACITY + (1 - FAR_OPACITY) * (depth / fullDepth));
                return <stop key={i} offset={(y - horizon) / (view.height - horizon)} stopColor="var(--ink-primary)" stopOpacity={LINE_OPACITY * opacity} />;
              })}
            </linearGradient>
          </defs>
          {holes ? (
            <clipPath id="floor-grid-holes" clipPathUnits="userSpaceOnUse">
              <path ref={holesRef} clipRule="evenodd" />
            </clipPath>
          ) : null}
          {/* Faded away while something else lines the floor (a play's field, see FloorPlay) — the horizon kept. */}
          <path
            d={d}
            stroke="url(#floor-grid-fade)"
            strokeWidth={wire}
            fill="none"
            clipPath={holes ? "url(#floor-grid-holes)" : undefined}
            className={`transition-opacity duration-300 ${hidden ? "opacity-0" : ""}`}
          />
          {/* The horizon over everything on the back wall (its columns, the write-ups — whatever runs down to it), as
              its own layer over the page: the room behind can't be over anything. Under what stands up out of the floor
              in front of it (the Red Zone, the floor's own panels), and the header. Faded out at either side. */}
          {createPortal(
            <div
              aria-hidden
              className="pointer-events-none fixed inset-x-0 z-[5]"
              style={{
                top: horizonY - horizonWire / 2,
                height: horizonWire,
                visibility: away ? "hidden" : undefined,
                background: `linear-gradient(to right, transparent, color-mix(in srgb, var(--ink-primary) ${HORIZON_OPACITY * 100}%, transparent) 20%, color-mix(in srgb, var(--ink-primary) ${HORIZON_OPACITY * 100}%, transparent) 80%, transparent)`,
              }}
            />,
            document.body
          )}
        </>
      ) : null}
    </svg>
  );
}

const AT_HOME = { camera: HOME_CAMERA, following: true };
const still = () => () => {};

/** The floor's camera, from its store — at home without one. */
export function useFloorCamera(store?: FloorCameraStore) {
  return useSyncExternalStore(store?.subscribe ?? still, store?.get ?? (() => AT_HOME), () => AT_HOME);
}
