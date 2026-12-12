"use client";

import { useProAccess } from "@/lib/billing";
import { ProLocked } from "@/components/ProLocked";

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FAR_OPACITY, FULL_DEPTH_SHARE, HORIZON_OPACITY, LINE_OPACITY } from "@/components/FloorGrid";
import { FloorTitle } from "@/components/LeagueRoomStages";
import { PayoutLegend, PayoutTotals, boardData } from "@/components/MoneyBoard";
import { FloorRows, PAYOUT_CUBE_MOST, PayoutBoard } from "@/components/PayoutBoard";
import { PayoutGraphs } from "@/components/PayoutGraphs";
import { PayoutWall } from "@/components/PayoutWall";
import { useLeagueTeams } from "@/hooks/useLeagueTeams";
import { useAsItStands } from "@/hooks/useAsItStands";
import { FLOOR_TILT, floorDepth, floorScale, GRID_PX, HORIZON_SHARE, PERSPECTIVE_PX } from "@/lib/grid-room";
import { finishedWeeksOnly, loadLeagueSeason, LeagueSeason, startingPlan } from "@/lib/league-money";
import { savePayoutPlan } from "@/lib/localStore";
import { computePlanLedger, PayoutPlan } from "@/lib/payout-plan";

// The payouts as part of the League Room's floor. Opened, the room looks down at its floor; the payout board's cubes
// then rise up out of it, each row's in line with its team's name (see PayoutBoard), and then the board's words and
// amounts come in. Closed, it all goes back the way it came.
//
// The room's floor (grid-room.ts) is hinged at the horizon and laid back FLOOR_TILT under a perspective of
// PERSPECTIVE_PX. Looking down is that same floor swung up about its hinge to VIEW_TILT, the perspective easing to
// one for the board's size and the hinge rising to the top of the screen — the room's floor at the start, so nothing
// jumps. The board lies right where it'll be from the start (straight below, in the middle of the screen when it fits),
// so nothing slides across to it either.

/** How long the whole thing takes to come in (ms), and to go. */
const OPEN_MS = 3000;
const CLOSE_MS = 1400;
/** How far through coming in it's looked down — where it waits until the payouts have loaded. */
const LOOKED = 0.4;
/** How far through looking down (0 to 1) what's in the middle of the back wall starts to give way to the payouts'. */
const WALL_FADE_FROM = 0.55;
/** How far the floor's laid back from upright once it's looked down (the room's is FLOOR_TILT): angled well back,
 * not seen flat on. */
const VIEW_TILT = 60;
/** The perspective once it's looked down, for the board's depth (board px) — no weaker than the least. */
const PERSPECTIVE_PER_DEPTH = 1.5;
const LEAST_PERSPECTIVE = 700;
/** The widest the board's drawn (its own px, at its near edge) — wider screens leave floor either side of it. */
const BOARD_MOST_PX = 1000;
/** Kept to the bottom, how much bigger than its own size the board's drawn at most, where there's room. */
const MOST_FIT = 1.35;
/** The room's horizon below its title, once it's looked down (px) — and the room it leaves the floor above it. */
const UNDER_TITLE = 18;
const OVER_HINGE = 14;
/** The gap between the board's near edge and what's under it (px). */
const INFO_GAP = 16;
/** On the back wall (see FloorPayouts' `wallInfo`): the gap between its box and the floor's horizon under it, and the
 * most of the room the box takes. */
const WALL_INFO_GAP = 10;
/** Kept to the bottom: how far under the wall's box the floor's horizon is, and the board's headings under that (px). */
const HORIZON_UNDER_WALL = 6;
const HEADINGS_UNDER_HORIZON = 10;
const WALL_INFO_MOST = 0.34;

/** Left on the room's own floor (see FlatPayouts): how long the cubes take to rise (ms), and to go; the room left under
 * the front row (px); and how much of a week's square its biggest cube takes across. */
const FLAT_OPEN_MS = 1600;
const FLAT_CLOSE_MS = 900;
const FLAT_FOOT_GAP = 4;
const FLAT_CUBE_SHARE = 0.75;
/** What the payouts put in the room: each payout a cube in a table on the floor (see PayoutBoard); each team's winnings
 * so far a line graph on a plane of its own (see PayoutGraphs); or the weeks' cubes on the back wall, each team's bar
 * on the floor and the rules in the right-hand column (see PayoutWall). The others kept to come back to. */
const FLAT_SHOWS: "cubes" | "graphs" | "wall" = "wall";
/** The graphs: the back row's foot just in front of the horizon (floor px), and how tall the front row's plane stands
 * for the most anyone's won, a share of how much of the screen the floor takes. */
const GRAPH_BACK = 4;
const GRAPH_FRONT_SHARE = 1.6;

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** How the floor's seen: laid back `tilt` degrees under a perspective of `P` px, hinged at screen y `hinge`. */
interface Pose {
  tilt: number;
  P: number;
  hinge: number;
}

/** [screen x, screen y, scale] of floor point (`across`, `d` back from the hinge toward you), `h` up off it. */
function seen(pose: Pose, width: number, across: number, d: number, h = 0): [number, number, number] {
  const a = (pose.tilt * Math.PI) / 180;
  const down = d * Math.cos(a) - h * Math.sin(a);
  const toward = Math.min(d * Math.sin(a) + h * Math.cos(a), pose.P * 0.97);
  const s = pose.P / (pose.P - toward);
  return [width / 2 + across * s, pose.hinge + down * s, s];
}

/** How far back from the hinge the floor is at screen y `y` (null: above where the floor runs to). */
function depthAt(pose: Pose, y: number): number | null {
  const a = (pose.tilt * Math.PI) / 180;
  const below = y - pose.hinge;
  const under = Math.cos(a) * pose.P + below * Math.sin(a);
  return under > 1e-6 ? (below * pose.P) / under : null;
}


/** The season's payouts for a league, loaded once it's asked for — the last league's kept while the next one loads. */
function usePayouts(leagueId: string, wanted: boolean) {
  const [money, setMoney] = useState<{ leagueId: string; season: LeagueSeason } | null>(null);
  const [planned, setPlanned] = useState<{ leagueId: string; plan: PayoutPlan } | null>(null);
  useEffect(() => {
    if (!wanted) return;
    let cancelled = false;
    loadLeagueSeason(leagueId)
      .then((m) => {
        if (cancelled || !m) return;
        setMoney({ leagueId, season: m });
        setPlanned({ leagueId, plan: startingPlan(leagueId, m) });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [leagueId, wanted]);
  const asItStands = useAsItStands();
  const season = money?.season ?? null;
  const plan = planned?.plan ?? null;
  const shown = useMemo(() => (season && !asItStands ? finishedWeeksOnly(season) : season), [season, asItStands]);
  const ledger = useMemo(() => (shown && plan ? computePlanLedger(plan, shown.results) : null), [shown, plan]);
  const ready = money?.leagueId === leagueId && planned?.leagueId === leagueId && !!ledger;
  const onPlanChange = useCallback(
    (next: PayoutPlan) => {
      setPlanned({ leagueId, plan: next });
      savePayoutPlan(leagueId, next);
    },
    [leagueId]
  );
  return { shown, plan, ledger, ready, onPlanChange };
}

/**
 * The payouts as part of the room's floor, for league `leagueId` (see the top of this file): the board across `floor`
 * (screen px, its foot at `bottom`), its title at `title`, what's under it — the legend, the totals, the rules'
 * editor — on the floor in front of it. A drag (or a scroll) moves the floor along under you. While it's drawn the
 * room's own floor grid is put away (`onAway`), this drawing it instead.
 */
export function PayoutStage(props: PayoutStageProps) {
  // Commish Pro's (see pro.ts): without it, opened, a note saying so where its title would be.
  const { pro } = useProAccess();
  if (pro) return <PayoutStageInner {...props} />;
  return props.open ? (
    <div className="fixed z-[60]" style={{ top: props.title.top, left: props.title.left, width: props.title.width }}>
      <ProLocked what="Payouts" onClose={props.onClose} />
    </div>
  ) : null;
}

type PayoutStageProps = Parameters<typeof PayoutStageInner>[0];

function PayoutStageInner({
  open,
  leagueId,
  currentWeek,
  room,
  title,
  floor,
  back,
  atBottom,
  pans,
  onClose,
  onAway,
  onWall,
  from = HORIZON_SHARE,
  fromTilt = FLOOR_TILT,
  flat = false,
  side,
}: {
  open: boolean;
  leagueId: string;
  currentWeek: number | null;
  room: { width: number; height: number };
  title: { top: string; left: number; width: number };
  floor: { bottom: number; left: number; width: number };
  back?: boolean;
  /** The board and what's under it kept down at the floor's foot (see FloorPayouts). */
  atBottom?: boolean;
  /** Kept to the bottom on a narrow screen: the board as big as fills the floor top to foot, panned along sideways past
   * what fits across it, not made smaller to fit across. */
  pans?: boolean;
  onClose: () => void;
  onAway: (away: boolean) => void;
  /** Told, as it moves, how far down the back wall shows (`foot`, screen y: over the floor's horizon, and once it's
   * looked down, the board's headings standing up off it) for what else stands on the wall to come down to it, and how
   * far what's in the middle of the wall's given way to what the payouts put there (`fade`, 0 to 1) — null once it's put
   * away. */
  onWall?: (wall: { foot: number; fade: number } | null) => void;
  /** Where the room's horizon is to start from (and goes back to), as a share of its height. */
  from?: number;
  /** How far the room's floor is laid back to start from (and goes back to), in degrees. */
  fromTilt?: number;
  /** Left on the room's own floor, as it lies (see FlatPayouts): the cubes all that's on it, the whole of it theirs. */
  flat?: boolean;
  /** The right-hand column of the back wall (screen px), where the rules go with the weeks on the wall. */
  side?: { left: number; width: number };
}) {
  const { shown, plan, ledger, ready, onPlanChange } = usePayouts(leagueId, open);

  // How far in it is, 0 to 1, run toward where it's headed from wherever it is (so closing part way turns it back).
  const [p, setP] = useState(0);
  const now = useRef(0);
  useEffect(() => {
    // (Left on the room's floor, nothing to look down at: it waits where it starts until the payouts have loaded.)
    const target = open ? (ready ? 1 : flat ? 0.001 : LOOKED) : 0;
    const from = now.current;
    if (from === target) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ms = reduce ? 1 : (target > from ? (flat ? FLAT_OPEN_MS : OPEN_MS) : flat ? FLAT_CLOSE_MS : CLOSE_MS) * Math.abs(target - from);
    let raf = 0;
    let start: number | null = null;
    const tick = (t: number) => {
      start ??= t;
      const k = Math.min(1, (t - start) / ms);
      now.current = lerp(from, target, k);
      setP(now.current);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [open, ready, flat]);
  const drawn = open || p > 0;
  // (Left on the room's floor, its grid stays.)
  useEffect(() => {
    onAway(drawn && !flat);
  }, [drawn, flat, onAway]);
  useEffect(() => () => onAway(false), [onAway]);

  if (!drawn) return null;
  const data = shown && plan && ledger ? { season: shown, plan, ledger, onPlanChange } : null;
  if (flat)
    return (
      <FlatPayouts p={p} open={open} leagueId={leagueId} room={room} title={title} floor={floor} side={side} share={from} tilt={fromTilt} currentWeek={currentWeek} data={data} />
    );
  return (
    <FloorPayouts
      p={p}
      open={open}
      room={room}
      title={title}
      floor={floor}
      back={back}
      atBottom={atBottom}
      pans={pans}
      onClose={onClose}
      onWall={onWall}
      from={from}
      fromTilt={fromTilt}
      currentWeek={currentWeek}
      data={data}
    />
  );
}

type PayoutData = { season: LeagueSeason; plan: PayoutPlan; ledger: ReturnType<typeof computePlanLedger>; onPlanChange: (plan: PayoutPlan) => void };

/**
 * The payouts left on the room's own floor, as it lies on every other view (desktop): its grid the room's, nothing
 * swung up. Only the cubes are on it — no team names, no headings, no totals or nets — a row of them for each team, laid
 * out as a table on the floor: as wide as the floor shows at its foot (where it's widest on the screen, the floor's sides
 * out of sight further forward), narrowing back to the horizon, its back row right at the back of the floor, its cubes
 * standing up in front of the back wall. The legend, the totals and the rules' editor on the back wall under the title.
 */
function FlatPayouts({
  p,
  open,
  leagueId,
  room,
  title,
  floor,
  side,
  share,
  tilt,
  currentWeek,
  data,
}: {
  p: number;
  open: boolean;
  leagueId: string;
  room: { width: number; height: number };
  title: { top: string; left: number; width: number };
  floor: { bottom: number; left: number; width: number };
  side?: { left: number; width: number };
  share: number;
  tilt: number;
  currentWeek: number | null;
  data: PayoutData | null;
}) {
  const { width: RW, height: RH } = room;
  const rise = easeInOut(clamp01(p / 0.7));
  const labels = clamp01((p - 0.5) / 0.5);
  const live = labels > 0.5;
  const [stacked, setStacked] = useState(false);
  const board = data
    ? boardData({
        ledger: data.ledger,
        plan: data.plan,
        lastWeek: data.season.results.lastWeek,
        currentWeek,
        finishedThrough: data.season.finishedThrough,
        teamNames: data.season.teamNames,
      })
    : null;
  // Its tallest cube, once it's laid out (board px).
  const [tallest, setTallest] = useState(PAYOUT_CUBE_MOST);
  const onLayout = useCallback((_w: number, _d: number, over: number) => setTallest((was) => (over > 0 && Math.abs(was - over) > 0.01 ? over : was)), []);
  const count = board?.rows.length ?? 0;
  const horizon = RH * share;
  // The table's front row on the floor's foot, as wide (floor px) as the floor shows there.
  const front = useMemo(() => {
    const d = Math.max(0, floorDepth(floor.bottom - FLAT_FOOT_GAP, RH, share, tilt));
    const s = floorScale(d, tilt);
    return { d, s, width: floor.width / s, shift: (floor.left + floor.width / 2 - RW / 2) / s };
  }, [floor.bottom, floor.width, floor.left, RH, RW, share, tilt]);
  // The board's own width, for its biggest cubes to take FLAT_CUBE_SHARE of a week's square.
  const columns = board ? board.weeks.length + (board.hasSeason ? 1.5 : 0) : 1;
  const boardWidth = (columns * PAYOUT_CUBE_MOST) / FLAT_CUBE_SHARE;
  // Each board px `k` floor px, the board as wide as the table; each row's cubes with their fronts on its line, the
  // lines evenly back from the floor's foot to where the back row's tallest cube has its back at the horizon.
  const projector = useCallback(
    (bw: number, _depth: number, rows: FloorRows) => {
      const pose: Pose = { tilt, P: PERSPECTIVE_PX, hinge: horizon };
      const k = front.width / bw;
      const back = Math.min(front.d, tallest * k);
      const lineOf = (i: number) => (count > 1 ? back + ((front.d - back) * i) / (count - 1) : front.d);
      return (x: number, y: number, h = 0): [number, number, number] => {
        const i = Math.min(Math.max(0, count - 1), Math.max(0, Math.floor((y - rows.headerDepth) / rows.rowDepth)));
        const line = rows.headerDepth + (i + rows.front) * rows.rowDepth;
        const [sx, sy, sc] = seen(pose, RW, (x - bw / 2) * k + front.shift, lineOf(i) + (y - line) * k, h * k);
        return [sx, sy, sc * k];
      };
    },
    [tilt, horizon, front, tallest, count, RW]
  );
  // The board x straight ahead of you.
  const cameraX = useCallback((bw: number) => bw / 2 - front.shift / (front.width / bw), [front]);
  // The graphs: each row's line evenly back from the floor's foot to just in front of the horizon, on the floor as it
  // lies.
  const graphLines = useMemo(
    () => Array.from({ length: count }, (_, i) => (count > 1 ? GRAPH_BACK + ((front.d - GRAPH_BACK) * i) / (count - 1) : front.d)),
    [count, front.d]
  );
  const floorPoint = useCallback(
    (across: number, d: number, h: number) => seen({ tilt, P: PERSPECTIVE_PX, hinge: horizon }, RW, across, d, h),
    [tilt, horizon, RW]
  );
  const graphHeight = (GRAPH_FRONT_SHARE * Math.max(0, floor.bottom - horizon)) / front.s;
  // The weeks on the wall: each team's logo over its column, and how far back the floor is at a point on the screen.
  const wall = FLAT_SHOWS === "wall";
  const teams = useLeagueTeams(wall ? leagueId : null);
  const logos = useMemo(() => new Map((teams ?? []).map((t) => [t.rosterId, t.avatar])), [teams]);
  const depthAt = useCallback((y: number) => Math.max(0, floorDepth(y, RH, share, tilt)), [RH, share, tilt]);
  // The rules: with the weeks on the wall, in the right-hand column; else in the middle one, under the title.
  const rulesBox = wall && side ? side : { left: title.left, width: title.width };

  return (
    <>
      {data && board && wall ? (
        <PayoutWall
          rows={board.rows}
          weeks={board.weeks}
          hasSeason={board.hasSeason}
          regularSeasonWeeks={data.season.results.regularSeasonWeeks}
          logos={logos}
          wall={title}
          room={room}
          horizon={horizon}
          project={floorPoint}
          depthAt={depthAt}
          front={front.d}
          foot={floor.bottom}
          rise={rise}
          labels={labels}
        />
      ) : null}
      {/* In front of the back wall: the back row's cubes (or graphs) stand up over the horizon. */}
      <svg className="pointer-events-none fixed inset-0 z-[1] h-full w-full" aria-hidden={!data || undefined}>
        {wall ? null : data && board && FLAT_SHOWS === "graphs" ? (
          <PayoutGraphs
            rows={board.rows}
            weeks={board.weeks}
            hasSeason={board.hasSeason}
            project={floorPoint}
            lines={graphLines}
            left={front.shift - front.width / 2}
            width={front.width}
            height={graphHeight}
            rise={rise}
            labels={labels}
          />
        ) : data && board ? (
          <PayoutBoard
            rows={board.rows}
            weeks={board.weeks}
            regularSeasonWeeks={data.season.results.regularSeasonWeeks}
            hasSeason={board.hasSeason}
            stacked={stacked}
            onFloor={{ width: boardWidth, projector, cameraX, rise, labels, onLayout, bare: true }}
          />
        ) : null}
      </svg>
      {/* The legend, the totals and the rules' editor on the back wall under the title, down to just over the horizon,
          scrolling within it past what fits. */}
      {data ? (
        <div
          data-floor-ui
          className={`fixed z-[7] flex flex-col gap-4 overflow-y-auto overscroll-contain ${live ? "" : "pointer-events-none"}`}
          style={{
            top: title.top,
            left: rulesBox.left,
            width: rulesBox.width,
            maxHeight: `calc(${horizon - 2 * WALL_INFO_GAP}px - (${title.top}))`,
            opacity: labels,
            transform: `translateY(${(1 - labels) * 8}px)`,
          }}
          inert={!live}
        >
          <PayoutLegend ledger={data.ledger} plan={data.plan} regularSeasonWeeks={data.season.results.regularSeasonWeeks} narrow={wall && !!side} />
          <div className="border-t border-grid pt-3">
            <PayoutTotals season={data.season} plan={data.plan} ledger={data.ledger} stacked={stacked} onStack={FLAT_SHOWS === "cubes" ? () => setStacked((s) => !s) : undefined} onPlanChange={data.onPlanChange} />
          </div>
        </div>
      ) : open ? (
        <p className="fixed z-[6] text-sm text-ink-secondary" style={{ top: title.top, left: title.left, width: title.width }}>
          Loading payouts…
        </p>
      ) : null}
    </>
  );
}

function FloorPayouts({
  p,
  open,
  room,
  title,
  floor,
  back,
  atBottom = false,
  pans = false,
  onClose,
  onWall,
  from,
  fromTilt,
  currentWeek,
  data,
}: {
  p: number;
  open: boolean;
  room: { width: number; height: number };
  title: { top: string; left: number; width: number };
  floor: { bottom: number; left: number; width: number };
  back?: boolean;
  atBottom?: boolean;
  pans?: boolean;
  onClose: () => void;
  onWall?: (wall: { foot: number; fade: number } | null) => void;
  from: number;
  fromTilt: number;
  currentWeek: number | null;
  data: PayoutData | null;
}) {
  const id = useId().replace(/:/g, "");
  const { width: RW, height: RH } = room;
  // Each step in turn: looking down, the cubes rising up out of the floor, the words and amounts coming in.
  const look = easeInOut(clamp01(p / LOOKED));
  const rise = easeInOut(clamp01((p - 0.42) / 0.36));
  const labels = clamp01((p - 0.78) / 0.22);
  const titleIn = clamp01((p - 0.15) / 0.2);

  // Where the title ends on the screen: the room's horizon goes just under it.
  const [titleBox, setTitleBox] = useState<HTMLDivElement | null>(null);
  const [titleBottom, setTitleBottom] = useState(100);
  useLayoutEffect(() => {
    if (!titleBox) return;
    const measure = () => setTitleBottom(titleBox.getBoundingClientRect().bottom);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(titleBox);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [titleBox]);

  // The board's size, in its own px, once it's laid out; and what's under it, on the screen.
  const [layout, setLayout] = useState<{ W: number; depth: number; over: number }>({ W: Math.min(floor.width, BOARD_MOST_PX), depth: 500, over: 0 });
  const onLayout = useCallback(
    (W: number, depth: number, over: number) => setLayout((was) => (was.W === W && was.depth === depth && was.over === over ? was : { W, depth, over })),
    []
  );
  const [info, setInfo] = useState<HTMLDivElement | null>(null);
  const [infoH, setInfoH] = useState(0);
  useLayoutEffect(() => {
    if (!info) return;
    const measure = () => setInfoH(info.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(info);
    return () => observer.disconnect();
  }, [info]);

  // Looked down: laid back under a perspective for the board's size, hinged just under the title (from laptop width
  // up, under the wall's box) — the board drawn at the zoom (floor px per board px) that shows its near edge at its
  // own size.
  const { W, depth, over } = layout;
  const finalP = Math.max(LEAST_PERSPECTIVE, PERSPECTIVE_PER_DEPTH * depth);
  // Kept to the bottom (from laptop width up), what's under the board — the legend, the totals, the rules — stands on
  // the back wall instead, at the top of it, the floor's horizon right up against it, so the board's all that's on the
  // floor.
  const wallInfo = atBottom;
  const wallBottom = wallInfo ? titleBottom + (infoH > 0 ? infoH + WALL_INFO_GAP : 0) : titleBottom;
  const boardFoot = wallInfo ? floor.bottom : floor.bottom - infoH - INFO_GAP;
  // Laid back VIEW_TILT, the floor hinged at its horizon as the room's is — nothing of it behind that. On a phone, the
  // board's back edge on the hinge, its headings standing up off it (see PayoutBoard) in the room left for them under
  // the title, so the horizon's as near under that as they leave it. Kept to the bottom (`atBottom`), the horizon's
  // right under the wall's box and the board stands on the floor in front of it, its back edge as far in front of the
  // hinge as its headings need to stand on the floor too (`lead`, floor px) — made smaller to fit from there to the
  // floor's foot, and across the floor (unless it `pans`), bigger than its own size, too, where there's the room for it.
  const a = (VIEW_TILT * Math.PI) / 180;
  const [sin, cos] = [Math.sin(a), Math.cos(a)];
  const fullZoom = finalP / (finalP + depth * sin);
  const highest = atBottom ? wallBottom + HORIZON_UNDER_WALL : wallBottom + UNDER_TITLE + over * fullZoom * sin;
  // How far in front of the hinge a board at `zoom` stands for its headings to clear the horizon, and where on the
  // screen floor depth `d` shows.
  const leadAt = (zoom: number) => (atBottom ? (over * zoom * sin + HEADINGS_UNDER_HORIZON) / cos : 0);
  const floorY = (d: number) => highest + (d * cos * finalP) / (finalP - d * sin);
  let fit = 1;
  if (atBottom) {
    const fitsAt = (m: number) => {
      const z = fullZoom * m;
      const front = leadAt(z) + depth * z;
      const across = W * z * (finalP / (finalP - front * sin));
      return front * sin < finalP * 0.95 && floorY(front) <= boardFoot && (pans || across <= floor.width);
    };
    let [lo, hi] = [0.45, MOST_FIT];
    if (fitsAt(hi)) lo = hi;
    else for (let n = 0; n < 24; n++) [lo, hi] = fitsAt((lo + hi) / 2) ? [(lo + hi) / 2, hi] : [lo, (lo + hi) / 2];
    fit = lo;
  }
  const zoom = fullZoom * fit;
  const deep = depth * zoom;
  const lead = leadAt(zoom);
  const finalPose: Pose = { tilt: VIEW_TILT, P: finalP, hinge: highest };
  // How far down the wall reaches: to the top of the board's headings, standing up off the floor's horizon.
  const pose: Pose = { tilt: lerp(fromTilt, finalPose.tilt, look), P: lerp(PERSPECTIVE_PX, finalPose.P, look), hinge: lerp(RH * from, finalPose.hinge, look) };
  // The floor runs back as far as its horizon, its hinge — the room's at the start. (On a phone, looked down, it stops
  // just over it, the board's headings standing over the floor's back.)
  const clipTop = lerp(RH * from, atBottom ? finalPose.hinge : finalPose.hinge - OVER_HINGE, look);
  // What's on the back wall shows down to the floor's horizon as it swings up and back down — covered as it rises in
  // front of it, and uncovered again as it drops back — less, once it's looked down, the room the board's headings
  // stand in over it. What's in the middle of the wall gives way to the payouts' own as it comes to look down, and
  // comes back as it starts to look up again, before the horizon's dropped back far enough to show it.
  const headings = data && !atBottom ? over * zoom * sin : 0;
  const wallFoot = Math.round(clipTop - look * headings);
  const wallFade = clamp01((look - WALL_FADE_FROM) / (1 - WALL_FADE_FROM));
  useEffect(() => {
    onWall?.({ foot: wallFoot, fade: wallFade });
  }, [onWall, wallFoot, wallFade]);
  useEffect(() => () => onWall?.(null), [onWall]);

  // Where the board lies: straight below, in the middle of the screen, if it fits on `floor` at its near edge; else
  // from the floor's left (to be moved along).
  const near = finalPose.P / (finalPose.P - (lead + deep) * Math.sin((finalPose.tilt * Math.PI) / 180));
  const onScreen = W * zoom * near;
  const fits = onScreen <= floor.width;
  const home = fits ? 0 : (floor.left - RW / 2) / near + (W * zoom) / 2;

  // How far the floor's been moved under you (floor px): across, and back (pulled back, it's negative).
  // (It starts again from where the board first lies each time it opens: this is only drawn while it's open.)
  const [pan, setPan] = useState({ x: 0, d: 0 });
  const limits = useMemo(() => {
    const minX = fits ? 0 : -(onScreen - floor.width) / near;
    const want = depthAt(finalPose, floor.bottom - 8 - INFO_GAP - infoH);
    // Kept to the bottom, it's all on screen already: nothing to move it back for.
    const minD = atBottom ? 0 : want == null ? -deep : Math.max(-deep - 200, Math.min(0, want - deep));
    return { minX, minD };
    // finalPose is made fresh each render from the values listed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fits, onScreen, floor.width, floor.bottom, near, infoH, deep, finalPose.P, finalPose.hinge, atBottom]);
  const clampPan = useCallback(
    (x: number, d: number) => ({ x: Math.min(0, Math.max(limits.minX, x)), d: Math.min(0, Math.max(limits.minD, d)) }),
    [limits]
  );
  // Kept inside as the board or what's under it changes size. The floor's grid moves only as the floor's moved; the
  // board lies where it lies on it.
  const panned = clampPan(pan.x, pan.d);
  const offX = panned.x;
  const offD = panned.d;
  const boardX = home + offX;

  // A drag (or a scroll) moves the floor along with it: as far across as it went at the middle of the screen, and
  // as far back as that is on the floor there.
  const move = useCallback(
    (dx: number, dy: number) => {
      const mid = depthAt(finalPose, (finalPose.hinge + floor.bottom) / 2) ?? 0;
      const [, , s] = seen(finalPose, RW, 0, mid);
      const a = (finalPose.tilt * Math.PI) / 180;
      setPan((was) => clampPan(was.x + dx / s, was.d + dy / (Math.cos(a) * s * s)));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [clampPan, finalPose.P, finalPose.hinge, floor.bottom, RW]
  );
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button, input, select, textarea, a, label")) return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    move(e.clientX - d.x, e.clientY - d.y);
    drag.current = { id: d.id, x: e.clientX, y: e.clientY };
  };
  const onPointerUp = (e: React.PointerEvent) => {
    if (drag.current?.id === e.pointerId) drag.current = null;
  };
  const onWheel = (e: React.WheelEvent) => move(-e.deltaX, -e.deltaY);

  // The floor's grid, as the room's own (see FloorGrid) at the start, moved along with the board.
  const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  const wire = 1 / dpr;
  const snap = (y: number) => (Math.floor(y * dpr) + 0.5) / dpr;
  // Rows from the floor's foot back to its horizon, each square as deep as it's wide — never closer than a pixel apart,
  // while it's still looking down.
  const dBottom = depthAt(pose, RH) ?? 0;
  const rows: { y: number; first: boolean }[] = [];
  for (let n = Math.floor((dBottom - offD) / GRID_PX), last = Infinity; n > -2000; n--) {
    const d = n * GRID_PX + offD;
    const y = seen(pose, RW, 0, d)[1];
    if (y < clipTop || last - y < 1) break;
    rows.push({ y, first: Math.abs(d) < 1e-6 });
    last = y;
  }
  const dTop = depthAt(pose, Math.max(clipTop, rows.length ? rows[rows.length - 1].y : clipTop)) ?? -GRID_PX;
  // The columns, as many as cross the floor where the rows stop, run on from there to its foot.
  const sTop = Math.max(0.04, seen(pose, RW, 0, dTop)[2]);
  const columns: string[] = [];
  for (let k = Math.ceil((-RW / 2 / sTop - offX) / GRID_PX - 0.5); k <= Math.floor((RW / 2 / sTop - offX) / GRID_PX - 0.5); k++) {
    const across = (k + 0.5) * GRID_PX + offX;
    const [x1, y1] = seen(pose, RW, across, dTop);
    const [x2, y2] = seen(pose, RW, across, dBottom);
    columns.push(`M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}`);
  }
  // Faded toward the horizon as the room's floor is, the haze clearing as it looks down.
  const far = lerp(FAR_OPACITY, 1, look);
  const fullDepth = RH * FULL_DEPTH_SHARE;
  const fadeStops = Array.from({ length: 9 }, (_, i) => {
    const y = clipTop + ((RH - clipTop) * i) / 8;
    const d = depthAt(pose, y) ?? dTop;
    const opacity = Math.min(1, far + (1 - far) * (Math.max(0, d) / fullDepth));
    return { offset: i / 8, opacity: LINE_OPACITY * opacity };
  });
  const path =
    rows
      .filter((r) => !r.first)
      .map((r) => `M0 ${snap(r.y).toFixed(2)}H${RW}`)
      .join("") + columns.join("");
  const hingeRow = rows.find((r) => r.first);
  // The horizon, as faint as the room's at the start, as strong as the grid's lines once it's looked down.
  const horizonOpacity = lerp(HORIZON_OPACITY, LINE_OPACITY, look);

  const projector = useCallback(
    (bw: number) =>
      (x: number, y: number, h = 0): [number, number, number] => {
        const [sx, sy, s] = seen(pose, RW, (x - bw / 2) * zoom + boardX, y * zoom + lead + offD, h * zoom);
        return [sx, sy, s * zoom];
      },
    // A new one every frame it moves, as it should.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pose.tilt, pose.P, pose.hinge, boardX, offD, RW, zoom, lead]
  );
  const cameraX = useCallback((bw: number) => bw / 2 - boardX / zoom, [boardX, zoom]);
  const nearY = seen(pose, RW, 0, lead + deep + offD)[1];

  const [stacked, setStacked] = useState(false);
  const board = data
    ? boardData({
        ledger: data.ledger,
        plan: data.plan,
        lastWeek: data.season.results.lastWeek,
        currentWeek,
        finishedThrough: data.season.finishedThrough,
        teamNames: data.season.teamNames,
      })
    : null;
  const live = labels > 0.5;
  // What's under the board, as wide as it (in the middle, where it fits) or the floor.
  const infoWidth = fits ? Math.max(Math.min(floor.width, onScreen), Math.min(floor.width, 360)) : floor.width;
  const infoLeft = fits ? RW / 2 - infoWidth / 2 : floor.left;

  return (
    <>
      <svg className="pointer-events-none fixed inset-0 h-full w-full" style={{ zIndex: -1 }} aria-hidden={!data || undefined}>
        <defs>
          <clipPath id={`${id}-clip`}>
            <rect x={0} y={clipTop} width={RW} height={Math.max(0, RH - clipTop)} />
          </clipPath>
          <linearGradient id={`${id}-fade`} gradientUnits="userSpaceOnUse" x1="0" y1={clipTop} x2="0" y2={RH}>
            {fadeStops.map((s, i) => (
              <stop key={i} offset={s.offset} stopColor="var(--ink-primary)" stopOpacity={s.opacity} />
            ))}
          </linearGradient>
          <linearGradient id={`${id}-horizon`} gradientUnits="userSpaceOnUse" x1="0" x2={RW} y1="0" y2="0">
            <stop offset="0" stopColor="var(--ink-primary)" stopOpacity="0" />
            <stop offset="0.2" stopColor="var(--ink-primary)" stopOpacity={horizonOpacity} />
            <stop offset="0.8" stopColor="var(--ink-primary)" stopOpacity={horizonOpacity} />
            <stop offset="1" stopColor="var(--ink-primary)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {/* The light at the back of the room (see .grid-room), out of sight as the room looks down. */}
        <rect x={0} y={0} width={RW} height={RH} fill="var(--page)" opacity={look} />
        {/* The horizon, the floor's hinge: the room's at the start, the floor's own as it looks down. */}
        <line x1={0} x2={RW} y1={snap(clipTop)} y2={snap(clipTop)} stroke={`url(#${id}-horizon)`} strokeWidth={wire} />
        <g clipPath={`url(#${id}-clip)`}>
          <path d={path} stroke={`url(#${id}-fade)`} strokeWidth={wire} fill="none" />
          {hingeRow ? (
            <line x1={0} x2={RW} y1={snap(hingeRow.y)} y2={snap(hingeRow.y)} stroke="var(--ink-primary)" strokeOpacity={LINE_OPACITY * far} strokeWidth={wire} opacity={look} />
          ) : null}
        </g>
        {/* The board over the floor, unclipped: its headings stand up past the line it's hinged on. */}
        <g>
          {data && board ? (
            <PayoutBoard
              rows={board.rows}
              weeks={board.weeks}
              regularSeasonWeeks={data.season.results.regularSeasonWeeks}
              hasSeason={board.hasSeason}
              stacked={stacked}
              onFloor={{ width: Math.min(floor.width, BOARD_MOST_PX), projector, cameraX, rise, labels, onLayout }}
            />
          ) : null}
        </g>
      </svg>
      {/* Where a drag moves the floor along (a sideways one too: not swiping to another of the room's views). */}
      <div
        data-no-swipe
        className={`fixed z-[5] touch-none ${live ? "" : "pointer-events-none"}`}
        style={{ top: finalPose.hinge - OVER_HINGE, height: Math.max(0, floor.bottom - finalPose.hinge + OVER_HINGE), left: floor.left, width: floor.width }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
      />
      {/* Its title, with its way out (on a phone) — from laptop width up, none: the wall's box at the top of the wall,
          the floor's own Payouts button there beside it to put it away. (Its place kept, unseen, to measure from.) */}
      {/* Its title, with the way out — but for from laptop width up, where the floor's Payouts button puts it away (its
          place kept, unseen, to measure from). */}
      {wallInfo && !pans ? (
        <div className="pointer-events-none fixed h-0" style={{ top: title.top, left: title.left, width: title.width }} ref={setTitleBox} />
      ) : (
        <div data-floor-ui className="fixed z-[7]" style={{ top: title.top, left: title.left, width: title.width, opacity: titleIn }} ref={setTitleBox}>
          <FloorTitle title="Payouts" onClose={onClose} back={back} />
        </div>
      )}
      {/* Kept to the bottom (from laptop width up): the legend, the totals, the rules' editor on the back wall under the
          title, as wide as it, scrolling within it past what fits. */}
      {data && wallInfo ? (
        <div
          ref={setInfo}
          data-floor-ui
          className={`fixed z-[7] flex flex-col gap-4 overflow-y-auto overscroll-contain ${live ? "" : "pointer-events-none"}`}
          style={{ top: titleBottom, left: title.left, width: title.width, maxHeight: RH * WALL_INFO_MOST, opacity: labels, transform: `translateY(${(1 - labels) * 8}px)` }}
          inert={!live}
        >
          <PayoutLegend ledger={data.ledger} plan={data.plan} regularSeasonWeeks={data.season.results.regularSeasonWeeks} />
          <div className="border-t border-grid pt-3">
            <PayoutTotals
              season={data.season}
              plan={data.plan}
              ledger={data.ledger}
              stacked={stacked}
              onStack={() => setStacked((s) => !s)}
              onPlanChange={data.onPlanChange}
            />
          </div>
        </div>
      ) : null}
      {/* On the floor in front of the board (on a phone): the legend, the totals, the rules' editor — moved along with it. */}
      {data && !wallInfo ? (
        <div
          data-floor-ui
          data-no-swipe
          className={`fixed z-[6] overflow-hidden touch-none ${live ? "" : "pointer-events-none"}`}
          style={{ top: finalPose.hinge - OVER_HINGE, bottom: RH - floor.bottom, left: infoLeft, width: infoWidth, opacity: labels }}
          inert={!live}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onWheel={onWheel}
        >
          <div
            ref={setInfo}
            className="absolute inset-x-0 flex flex-col gap-4 bg-page/80 px-1 py-2 backdrop-blur-[2px]"
            style={{
              ...(atBottom ? { bottom: 0 } : { top: nearY + INFO_GAP - (finalPose.hinge - OVER_HINGE) }),
              transform: `translateY(${(1 - labels) * 8}px)`,
            }}
          >
            <PayoutLegend ledger={data.ledger} plan={data.plan} regularSeasonWeeks={data.season.results.regularSeasonWeeks} />
            <div className="border-t border-grid pt-3">
              <PayoutTotals
                season={data.season}
                plan={data.plan}
                ledger={data.ledger}
                stacked={stacked}
                onStack={() => setStacked((s) => !s)}
                onPlanChange={data.onPlanChange}
              />
            </div>
          </div>
        </div>
      ) : !data && open && p >= LOOKED - 0.001 ? (
        <p className="fixed z-[6] text-sm text-ink-secondary" style={{ top: finalPose.hinge + 8, left: floor.left, width: floor.width }}>
          Loading payouts…
        </p>
      ) : null}
    </>
  );
}
