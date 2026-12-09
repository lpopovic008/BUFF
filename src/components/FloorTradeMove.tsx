"use client";

import { PickFaceIcon } from "@/components/ui/Icon";
import { createContext, useId, useRef, useState } from "react";
import { PICK, TimelinePlayer } from "@/lib/league-trades";
import { floorDepth, floorPoint, floorScale, GRID_PX } from "@/lib/grid-room";
import type { TradeRoster } from "@/lib/trade-viewer";
import { nflLogoUrl } from "@/lib/nfl-logos";
import { playerPhotoUrl } from "@/lib/sleeper";
import { POSITION_COLOR_VAR } from "@/lib/position-colors";
import { shownGrade, valueGrade } from "@/lib/player-values";
import { NEON_SIDE } from "@/lib/trades";
import { inkClass, inkColor } from "@/lib/neon";
import { playSound } from "@/lib/sound";

/** A trade drawn on the room's floor (see FloorTradeMove): the rosters it changed, and what moved. */
export interface FloorTrade {
  /** Which trade it is. */
  key: string;
  rosters: TradeRoster[];
  moved: Set<string>;
  people: Map<string, TimelinePlayer>;
  /** The order each roster's put in. */
  order: (a: string, b: string) => number;
  teamName: (rosterId: number) => string;
  /** Each piece's value as the trade was made — what it's placed by (else its value now). */
  valueOf?: (id: string) => number | null;
  /** Each team's color, by roster id: its name, and the lines of what it got (NEON_SIDE: in the neon, see neon.ts). */
  colors?: Map<number, string>;
}

/**
 * The trade shown on the room's floor (see FloorTradeMove), the trades either side of it — drawn beside it where the
 * floor's wide enough — and the league's trades on a line across the floor's back to pick from.
 */
export interface FloorMove extends FloorTrade {
  /** The trade before it and the one after (as a swipe steps), where there's one. */
  before?: FloorTrade | null;
  after?: FloorTrade | null;
  /** Every trade on a line across the floor's back, by when (`offset`, as the timeline spaces them), to pick from. */
  timeline?: {
    /** The season shown — one at a time — named at the line's left end. */
    season: string;
    trades: { at: number; offset: number }[];
    /** The one shown, among them (-1, none of them). */
    picked: number;
    onPick: (i: number) => void;
    /** A swipe across the floor: the next trade (1) or the last (-1) — on into the next season or the last, where it goes. */
    onStep: (by: 1 | -1) => void;
  };
}

/**
 * Where a trade viewer puts the trade it shows, for the room it stands in to draw on its floor — none, where there's
 * no floor for it (and the viewer shows the rosters itself).
 */
export const TradeFloorContext = createContext<((move: FloorMove | null) => void) | null>(null);

/** A piece that stays put: a dot this big (px, nearest you); one that moved, a dot this big, its photo this wide beside
 * it — as big as a player's photo on his card. However far back, a dot's never drawn smaller than DOT_LEAST_PX, so the
 * back of the floor's are seen. */
const DOT_PX = 12;
const MOVED_DOT_PX = 15;
const DOT_LEAST_PX = 6;
/** A dot's size, `px` nearest you, drawn at scale `s`. */
const dotSize = (px: number, s: number) => Math.max(DOT_LEAST_PX * (px / DOT_PX), px * s);
const FACE_PX = 210;
/** How far out from its dot a moved piece's photo stands, toward its diagram's edge (px, nearest you), past half its
 * width — a pick's (from laptop width up) a step further out again, a share of its photo's width, to tell it apart. */
const FACE_OUT_PX = 10;
const PICK_OUT_SHARE = 0.55;
/**
 * How far back a piece stands, by how much less it's worth than the trade's most valuable piece (any team's): so much
 * further for each doubling of the grade points between them (as the timeline spaces trades by the time between them,
 * see trackOffsets) — every column on that one scale — and at least `min` behind the one in front of it in its own
 * column, so two of about the same value don't sit on each other.
 */
const VALUE_GAP = { min: 0.12, perDoubling: 1 };
/** The timeline of trades across the floor's back — taken off for now, the whole floor the trade's. */
const TIMELINE_SHOWN = false;
/** How wide a diagram has to be for the photos to be drawn full size (px); narrower, they're drawn that much smaller,
 * down to so much of it. */
const FACE_FULL_WIDTH_PX = 1000;
const FACE_LEAST_SHARE = 0.6;

/** A photo's reflection in the floor: strongest at its foot, gone a little way down. */
const REFLECTION_FADE = "linear-gradient(to top, rgba(0, 0, 0, 0.35), transparent 75%)";
/** A photo's edges faded away, so the player stands free of its picture's own background (as on his card, see PlayerDossier). */
const PHOTO_FADE = "radial-gradient(ellipse 72% 78% at 50% 46%, #000 62%, transparent 100%)";
/** How wide a screen has to be for the trades either side of the one shown to be drawn beside it (px): a laptop's. */
const SIDES_FROM_PX = 1024;
/** Where the trade's drawn across a wide floor: in the middle, so much of the screen's width. */
const MIDDLE_SHARE = 0.6;
/** How faint a trade drawn beside the one shown would be. */
const SIDE_OPACITY = 0.45;

type FloorRoom = { width: number; height: number; share: number; bottom: number };
/** Part of the screen's width a diagram's drawn across (px). */
type Slot = { left: number; width: number };

/**
 * The trade shown on the room's floor (see TradeDiagram), its columns the floor's whole depth, front to back — the trades
 * either side of it, and the league's trades on a line across the floor's back (see FloorTimeline), taken off for now
 * (TIMELINE_SHOWN). A swipe across the floor steps to the next trade or the last. `room`: the screen it's on, its
 * horizon `share` of the way down, the floor's front edge at screen y `bottom`.
 */
export function FloorTradeMove({ move, room }: { move: FloorMove; room: FloorRoom }) {
  const { width, height, share, bottom } = room;
  const horizon = height * share;
  const floor = bottom - horizon;
  // The timeline at the floor's back, just in front of the back wall (while it's shown); the diagram from there — or,
  // without it, from just in front of the back wall — to near the front of the floor, its teams' names under their
  // columns' front ends.
  const timelineDepth = floorDepth(horizon + floor * 0.08, height, share);
  const depths = {
    back: floorDepth(horizon + floor * (TIMELINE_SHOWN ? 0.24 : 0.05), height, share),
    front: floorDepth(bottom - Math.max(34, floor * 0.1), height, share),
  };
  const wide = width >= SIDES_FROM_PX;
  const middle: Slot = wide ? { left: (width * (1 - MIDDLE_SHARE)) / 2, width: width * MIDDLE_SHARE } : { left: 0, width };
  return (
    <div className="pointer-events-none fixed inset-0">
      {move.timeline ? <FloorTimeline timeline={move.timeline} depth={timelineDepth} room={room} rail={TIMELINE_SHOWN} /> : null}
      <TradeDiagram trade={move} room={room} depths={depths} slot={middle} wide={wide} />
    </div>
  );
}

/**
 * A trade drawn on the room's floor, across `slot` of the screen: each of the trading teams' lineups — as the trade
 * left them — a column running from the front of the floor (`depths.front`) to the back (`depths.back`), side by side
 * across it (its name at its front end), each piece a dot in its position's color, evenly spaced down its column in
 * its order — the most valuable nearest you. Each that changed hands has his photo standing up out of the floor out
 * beside his new team's column, toward the diagram's edge (see PieceFace) — level with his dot where there's room,
 * spread evenly down the column where they'd crowd — named with what he was worth then just off his head, reflected
 * in the floor; a dashed ring marks the place he left, and a line along the floor, in the color of the team that got
 * him, runs from it to where he landed. Drawn as it is, nothing moving. `faint`: one beside the trade shown.
 */
function TradeDiagram({
  trade,
  room,
  depths,
  slot,
  faint = false,
  wide = false,
}: {
  trade: FloorTrade;
  room: FloorRoom;
  depths: { back: number; front: number };
  slot: Slot;
  faint?: boolean;
  /** From laptop width up: its columns a little further apart, and a pick's photo a step further out. */
  wide?: boolean;
}) {
  const { width, height, share } = room;
  const { back, front } = depths;
  const { rosters, moved, people, order, teamName } = trade;
  const n = Math.max(1, rosters.length);
  const before = rosters.map((r) => [...r.before].sort(order));
  const after = rosters.map((r) => [...r.after].sort(order));
  const all = [...new Set(rosters.flatMap((r) => [...r.before, ...r.after]))];
  const valueOf = trade.valueOf ?? ((id: string) => people.get(id)?.value ?? null);
  const values = new Map(all.map((id) => [id, valueOf(id)]));
  const teamColor = (rosterId: number) => trade.colors?.get(rosterId) ?? "var(--ink-primary)";
  const neonId = `floor-line-${useId().replace(/:/g, "")}`;
  // A line in a team's color coming in from nothing: see-through at its start (`x1`, `y1`), the color whole at its end —
  // one color along it (a member's own team's, the neon's cyan: not the neon's whole run).
  const fadeLines: { id: string; color: string; x1: number; y1: number; x2: number; y2: number }[] = [];
  const fadeIn = (color: string, key: string, x1: number, y1: number, x2: number, y2: number) => {
    const id = `${neonId}-fade-${key}`;
    fadeLines.push({ id, color, x1, y1, x2, y2 });
    return `url(#${id})`;
  };

  const nearest = floorScale(front);
  // Its middle across the floor, and each team's column on one of the floor's own grid lines running back: two teams on
  // the middle two, either side of the middle; more, on each next one out.
  const mid = (slot.left + slot.width / 2 - width / 2) / nearest;
  const laneX = (lane: number) => mid + (lane - Math.floor(n / 2) + 0.5) * GRID_PX;
  // `t` of the way from the front of a column to its back, on the floor.
  const pointAt = (lane: number, t: number) => {
    const d = front - t * (front - back);
    const [x, y] = floorPoint(laneX(lane), d, width, height, share);
    return { x, y, d, s: floorScale(d) / nearest };
  };
  // Each piece's place down its column: as far back as how much less it's worth than the trade's most valuable piece
  // says — every column on that one scale (see VALUE_GAP), so where a piece stands says the same in either, the most
  // valuable of them all at the front and the furthest back of any at the floor's back — and in its column's order, at
  // least a little behind the one in front of it.
  const gradeOf = (id: string) => {
    const v = values.get(id);
    return v != null ? valueGrade(v) : 0;
  };
  const top = Math.max(0, ...all.map(gradeOf));
  const offsetsOf = (list: string[]) => {
    const out = new Map<string, number>();
    let last = -Infinity;
    for (const id of list) {
      const at = Math.max(VALUE_GAP.perDoubling * Math.log2(1 + Math.max(0, top - gradeOf(id))), last + VALUE_GAP.min);
      out.set(id, at);
      last = at;
    }
    return out;
  };
  const offsets = [...before, ...after].map(offsetsOf);
  const longest = Math.max(1e-9, ...offsets.flatMap((o) => [...o.values()]));
  const offsetIn = new Map<string[], Map<string, number>>([...before, ...after].map((list, i) => [list, offsets[i]]));
  const place = (lane: number, list: string[], id: string) => pointAt(lane, (offsetIn.get(list)?.get(id) ?? 0) / longest);
  const spots = new Map<string, ReturnType<typeof place>>();
  after.forEach((list, lane) => list.forEach((id) => spots.set(id, place(lane, list, id))));
  const colorOf = (id: string) => (people.get(id)?.position === PICK ? "var(--ink-muted)" : (POSITION_COLOR_VAR[people.get(id)?.position ?? ""] ?? "var(--ink-muted)"));
  // Each column's ends: its line along the floor, and its name at its front end.
  const lanes = rosters.map((r, lane) => ({
    rosterId: r.rosterId,
    from: floorPoint(laneX(lane), back, width, height, share),
    to: floorPoint(laneX(lane), front, width, height, share),
  }));
  // How far apart the columns' front ends are (px), side by side.
  const laneGap = lanes.length > 1 ? Math.abs(lanes[1].to[0] - lanes[0].to[0]) : 0;
  // Nearer pieces in front of farther ones.
  const drawOrder = [...spots.keys()].sort((a, b) => spots.get(a)!.d - spots.get(b)!.d);
  // Which way is out, for each column: toward its diagram's nearer edge (the middle one, if there's one, to the right).
  const outward = (lane: number) => (laneX(lane) < mid ? -1 : 1);
  // Each moved piece's photo out beside its column, level with its dot (as big as its diagram's width lets it be —
  // smaller on a phone), toward the diagram's nearer edge — a pick's, from laptop width up, a step further out — and
  // kept on the screen.
  const faceScale = Math.min(1, Math.max(FACE_LEAST_SHARE, slot.width / FACE_FULL_WIDTH_PX));
  const faces = new Map<string, { x: number; y: number; s: number }>();
  after.forEach((list, lane) => {
    for (const id of list) {
      const at = spots.get(id);
      if (!moved.has(id) || !at) continue;
      const size = FACE_PX * faceScale * at.s;
      const pickOut = wide && people.get(id)?.position === PICK ? size * PICK_OUT_SHARE : 0;
      const x = at.x + outward(lane) * (size * 0.5 + FACE_OUT_PX * faceScale * at.s + pickOut);
      faces.set(id, { x: Math.min(slot.left + slot.width - size / 2, Math.max(slot.left + size / 2, x)), y: at.y, s: at.s });
    }
  });

  return (
    <div className="absolute inset-0" style={faint ? { opacity: SIDE_OPACITY } : undefined} aria-hidden={faint || undefined}>
      <svg className="absolute inset-0 h-full w-full overflow-visible">
        {/* Each team's column, a faint line along the floor in its color. */}
        {lanes.map((lane) => (
          <line
            key={`lane-${lane.rosterId}`}
            x1={lane.from[0]}
            y1={lane.from[1]}
            x2={lane.to[0]}
            y2={lane.to[1]}
            stroke={teamColor(lane.rosterId) === NEON_SIDE ? "var(--pro-cyan)" : teamColor(lane.rosterId)}
            strokeOpacity={0.35}
            strokeWidth={1}
          />
        ))}
        {/* The places left by what changed hands, and the line along the floor from each to where it landed. */}
        {before.flatMap((list, lane) =>
          list.map((id) => {
            if (!moved.has(id)) return null;
            const from = place(lane, list, id);
            const toLane = after.findIndex((l) => l.includes(id));
            const to = toLane >= 0 ? place(toLane, after[toLane], id) : null;
            // In the color of the team that got it: none at all where it left, full where it landed.
            const lineColor = toLane >= 0 ? teamColor(rosters[toLane].rosterId) : colorOf(id);
            const dot = dotSize(MOVED_DOT_PX, from.s);
            return (
              <g key={`open-${id}`}>
                {/* Its place kept, but nothing in it: a wire-thin outline of its dot (no dot left behind to read as a
                    second of it). */}
                <ellipse cx={from.x} cy={from.y} rx={dot / 2} ry={(dot * 0.55) / 2} fill="none" stroke="var(--ink-muted)" strokeWidth={0.6} />
                {to ? (
                  <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke={fadeIn(lineColor, `moved${id}`, from.x, from.y, to.x, to.y)} strokeWidth={1.75} />
                ) : null}
              </g>
            );
          })
        )}
        {/* Each moved piece's line, from none of its color where it left to all of it where it landed. */}
        {fadeLines.length > 0 ? (
          <defs>
            {fadeLines.map((g) => (
              <linearGradient key={g.id} id={g.id} gradientUnits="userSpaceOnUse" x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2}>
                {[0, 1].map((offset) => ({ offset, color: g.color === NEON_SIDE ? "var(--pro-cyan)" : g.color })).map((s) => (
                  <stop key={s.offset} offset={s.offset} stopColor={s.color} stopOpacity={s.offset} />
                ))}
              </linearGradient>
            ))}
          </defs>
        ) : null}
      </svg>
      {/* Each team's name under its column's front end — no wider than the gap to the next column, so they never run
          into each other. */}
      {lanes.map((lane) => (
        <span
          key={lane.rosterId}
          className={`absolute -translate-x-1/2 truncate whitespace-nowrap text-[0.6875rem] font-extrabold uppercase tracking-wide ${inkClass(teamColor(lane.rosterId))}`}
          style={{ left: lane.to[0], top: lane.to[1] + 8, color: inkColor(teamColor(lane.rosterId)), maxWidth: laneGap > 0 ? Math.min(slot.width * 0.4, laneGap - 8) : slot.width * 0.4 }}
        >
          {teamName(lane.rosterId)}
        </span>
      ))}
      {drawOrder.map((id) => {
        const at = spots.get(id)!;
        const person = people.get(id);
        const dot = dotSize(moved.has(id) ? MOVED_DOT_PX : DOT_PX, at.s);
        return (
          <div
            key={id}
            className="absolute left-0 top-0"
            style={{ transform: `translate(${at.x}px, ${at.y}px)` }}
            title={`${person?.name ?? id}${values.get(id) != null ? ` · ${shownGrade(valueGrade(values.get(id)!))} then` : ""}`}
          >
            {/* Its dot on its column's line, flattened as the floor is. */}
            <span className="absolute block -translate-x-1/2 -translate-y-1/2 rounded-[50%]" style={{ width: dot, height: dot * 0.55, background: colorOf(id) }} />
          </div>
        );
      })}
      {/* Each moved piece's photo out beside its dot, nearer ones in front. */}
      {[...faces].sort(([, a], [, b]) => a.y - b.y).map(([id, face]) => (
        <div key={`face-${id}`} className="absolute left-0 top-0" style={{ transform: `translate(${face.x}px, ${face.y}px)` }}>
          <PieceFace id={id} person={people.get(id)} scale={face.s * faceScale} />
        </div>
      ))}
    </div>
  );
}

/**
 * A piece that changes hands, standing up out of the floor beside its dot as he stands on his player card, as big: his
 * photo, no frame round it, its edges faded away (his team's logo where there's no photo; a pick's, a ring) — no name,
 * just him — reflected in the floor under it, faint and fading away from its foot.
 */
function PieceFace({ id, person, scale }: { id: string; person: TimelinePlayer | undefined; scale: number }) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const w = FACE_PX * scale;
  const h = w * 1.15;
  const pick = person?.position === PICK;
  const face = (reflected: boolean) => (
    <div className="relative" style={{ width: w, height: h }} aria-hidden={reflected || undefined}>
      {pick ? (
        <span className="absolute inset-x-[12%] bottom-[4%] block aspect-square overflow-hidden rounded-full border-2 border-ink-muted text-ink-secondary">
          <PickFaceIcon />
        </span>
      ) : (
        <>
          {/* No logo behind his photo — just standing in for it where there's no photo. */}
          {photoFailed && person?.team ? (
            // eslint-disable-next-line @next/next/no-img-element -- a static SVG on a static export
            <img src={nflLogoUrl(person.team)} alt="" className="absolute inset-x-[6%] bottom-0 h-[80%] w-[88%] object-contain object-bottom opacity-90" />
          ) : null}
          {photoFailed ? null : (
            // eslint-disable-next-line @next/next/no-img-element -- a remote Sleeper photo on a static export
            <img
              src={playerPhotoUrl(id)}
              alt=""
              onError={() => setPhotoFailed(true)}
              className="absolute inset-x-0 bottom-0 h-[96%] w-full object-contain object-bottom"
              style={{ maskImage: PHOTO_FADE, WebkitMaskImage: PHOTO_FADE }}
            />
          )}
        </>
      )}
    </div>
  );
  return (
    <>
      {/* Standing on the floor: its foot level with its dot, everything above it. */}
      <div className="absolute bottom-0 left-0" style={{ transform: "translateX(-50%)" }}>
        {face(false)}
      </div>
      {/* Its reflection: the same turned over about its foot, fading away from it. */}
      <div className="absolute bottom-0 left-0" style={{ transform: "translateX(-50%) scaleY(-1)", transformOrigin: "bottom center" }}>
        <div style={{ maskImage: REFLECTION_FADE, WebkitMaskImage: REFLECTION_FADE }}>
          {face(true)}
        </div>
      </div>
    </>
  );
}

const dateLabel = (at: number) => new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

/** How far a finger goes sideways across the floor before it's a swipe to the next trade, or the last (px). */
const SWIPE_PX = 40;
/** How tall a trade's pin stands up off the timeline (px) — the one shown, taller. */
const PIN_PX = 14;
const PIN_SHOWN_PX = 24;
/** How deep the timeline's rail is on the floor (floor px), and how high it stands off it (px). */
const RAIL_DEPTH = 3;
const RAIL_HIGH_PX = 2;

/**
 * A season's trades — one at a time — on a rail across the back of the floor, `depth` px back, nearly as wide as the
 * screen: each a pin standing up off it, spaced by when (as the timeline spaces them, see trackOffsets), the one shown
 * taller and filled in, its date beside its head — reflected in the floor as everything standing on it is — and the
 * season named under the rail's left end. Each picked by a tap, and the next or the last by a swipe across the floor;
 * any other tap on the floor told to `onTapAt` (its screen x). Without its `rail` (taken off the floor for now), just
 * the swipe.
 */
function FloorTimeline({
  timeline,
  depth,
  room,
  onTapAt,
  rail = true,
}: {
  timeline: NonNullable<FloorMove["timeline"]>;
  depth: number;
  room: FloorRoom;
  onTapAt?: (x: number) => void;
  rail?: boolean;
}) {
  const id = useId().replace(/:/g, "");
  const { width, height, share, bottom } = room;
  const { trades, picked, onPick, onStep, season } = timeline;
  const span = (width * 0.94) / floorScale(depth);
  const horizon = height * share;
  // A swipe across the floor: left for the next trade, right for the last.
  const swipe = useRef<{ x: number; y: number; id: number } | null>(null);
  const last = trades.at(-1)?.offset ?? 0;
  const at = (offset: number) => floorPoint(last > 0 ? -span / 2 + (offset / last) * span : 0, depth, width, height, share);
  const [l, r] = [floorPoint(-span / 2, depth, width, height, share), floorPoint(span / 2, depth, width, height, share)];
  // The rail's top: from its front edge on the floor back to its back edge, raised off the floor.
  const [lb, rb] = [floorPoint(-span / 2, depth - RAIL_DEPTH, width, height, share), floorPoint(span / 2, depth - RAIL_DEPTH, width, height, share)];
  const pts = (ps: [number, number][]) => ps.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const railTop = pts([[l[0], l[1] - RAIL_HIGH_PX], [r[0], r[1] - RAIL_HIGH_PX], [rb[0], rb[1] - RAIL_HIGH_PX], [lb[0], lb[1] - RAIL_HIGH_PX]]);
  const railFront = pts([[l[0], l[1]], [r[0], r[1]], [r[0], r[1] - RAIL_HIGH_PX], [l[0], l[1] - RAIL_HIGH_PX]]);
  // The pins, standing up off the rail's top.
  const pins = trades.map((t, i) => {
    const [x, y] = at(t.offset);
    const shown = i === picked;
    return { i, x, y: y - RAIL_HIGH_PX, tall: shown ? PIN_SHOWN_PX : PIN_PX, head: shown ? 4.5 : 3, shown, label: dateLabel(t.at) };
  });
  const drawPin = (p: (typeof pins)[number]) => (
      <g key={p.i}>
        <line x1={p.x} y1={p.y} x2={p.x} y2={p.y - p.tall} stroke="var(--ink-primary)" strokeOpacity={p.shown ? 0.9 : 0.5} strokeWidth={p.shown ? 1.5 : 1} />
        <circle
          cx={p.x}
          cy={p.y - p.tall}
          r={p.head}
          fill={p.shown ? "var(--ink-primary)" : "var(--page)"}
          stroke="var(--ink-primary)"
          strokeOpacity={p.shown ? 1 : 0.7}
          strokeWidth={1}
        />
      </g>
  );
  const railY = Math.max(l[1], r[1]);
  const shownPin = pins.find((p) => p.shown);
  return (
    <>
      <div
        className="pointer-events-auto absolute inset-x-0 touch-none"
        style={{ top: horizon, height: Math.max(0, bottom - horizon) }}
        onPointerDown={(e) => {
          swipe.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
          // Its end heard here wherever the finger's lifted, off the floor and all.
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerUp={(e) => {
          const from = swipe.current;
          swipe.current = null;
          if (!from || from.id !== e.pointerId) return;
          const [dx, dy] = [e.clientX - from.x, e.clientY - from.y];
          if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return onTapAt?.(e.clientX);
          if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(dy)) return;
          playSound("swipe", { dir: dx < 0 ? 1 : -1 });
          onStep(dx < 0 ? 1 : -1);
        }}
        onPointerCancel={() => (swipe.current = null)}
      />
      {rail ? (
      <>
      <svg className="absolute inset-0 h-full w-full overflow-visible">
        <defs>
          <linearGradient id={`${id}-fade`} gradientUnits="userSpaceOnUse" x1="0" y1={railY} x2="0" y2={railY + PIN_SHOWN_PX + 6}>
            <stop offset="0" stopColor="white" stopOpacity="1" />
            <stop offset="1" stopColor="white" stopOpacity="0" />
          </linearGradient>
          <mask id={`${id}-mask`} maskUnits="userSpaceOnUse" x={0} y={railY} width={width} height={PIN_SHOWN_PX + 12}>
            <rect x={0} y={railY} width={width} height={PIN_SHOWN_PX + 12} fill={`url(#${id}-fade)`} />
          </mask>
        </defs>
        {/* Its pins' reflection in the floor, turned over about the rail and fading away from it. */}
        <g mask={`url(#${id}-mask)`} opacity={0.25} aria-hidden>
          {pins.map((p) => (
            <g key={`m${p.i}`} transform={`matrix(1 0 0 -1 0 ${2 * (p.y + RAIL_HIGH_PX)})`}>
              {drawPin(p)}
            </g>
          ))}
        </g>
        <polygon points={railTop} fill="var(--ink-primary)" fillOpacity={0.18} />
        <polygon points={railFront} fill="var(--ink-primary)" fillOpacity={0.4} />
        {pins.map(drawPin)}
      </svg>
      {/* The season, under the rail's left end. */}
      <span className="absolute text-[0.625rem] font-bold uppercase tracking-wide tabular-nums text-ink-muted" style={{ left: l[0], top: l[1] + 4, textShadow: "0 0 3px var(--page)" }}>
        {season} season
      </span>
      {pins.map((p) => (
        <button
          key={p.i}
          type="button"
          onClick={() => onPick(p.i)}
          aria-label={`Trade of ${p.label}`}
          aria-current={p.shown || undefined}
          title={p.label}
          className="pointer-events-auto absolute w-5 -translate-x-1/2 cursor-pointer"
          style={{ left: p.x, top: p.y - p.tall - 8, height: p.tall + 12 }}
        />
      ))}
      {shownPin ? (
        <span
          // Beside its head, on the side toward the middle near the right end, so it's never cut off by the screen's edge.
          className={`absolute -translate-y-1/2 whitespace-nowrap bg-[var(--map-tag)] px-1 text-[0.5625rem] font-bold uppercase leading-[1.35] text-[var(--map-tag-ink)] ${shownPin.x > width * 0.8 ? "-translate-x-full" : ""}`}
          style={{ left: shownPin.x + (shownPin.x > width * 0.8 ? -1 : 1) * (shownPin.head + 5), top: shownPin.y - shownPin.tall }}
        >
          {shownPin.label}
        </span>
      ) : null}
      </>
      ) : null}
    </>
  );
}
