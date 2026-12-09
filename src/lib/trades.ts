// A league's trades, all time, weighed in KeepTradeCut dynasty value: what
// each side got, what it was worth when the trade was made and what it's
// worth now, and each side's haul week by week since — for the values page's
// trade analyzer. Pure: the fetching lives in hooks/useLeagueTrades.ts.

import { pickId } from "./roster-timeline";
import { SleeperMatchup, SleeperTransaction } from "./sleeper";
import { DAY_MS, dayOf, gridDay, ValueHistory, ValueSeries, valueOn } from "./value-history";

/** One season's trades, with each team's name that season. */
export interface TradeSeason {
  season: string;
  teamNames: Map<number, string>;
  /** Your roster that season, if you were in the league. */
  myRosterId: number | null;
  trades: SleeperTransaction[];
  /** Its regular season's matchups, a week to an entry (week 1 first): what its standings at a trade are read from. */
  results?: SleeperMatchup[][];
}

/** Where in its round a pick's thought to fall — KTC values each round's early, middle and late picks apart. */
export type PickTier = "Early" | "Mid" | "Late";

/**
 * The standings after week `through` of a regular season (`results`, a week to an entry): each roster's place, 1 the
 * best — by wins (a tie half of one), then points. A week whose games haven't been played (no points either side)
 * doesn't count. Empty with no game played.
 */
export function standingsThrough(results: SleeperMatchup[][], through: number): Map<number, number> {
  const wins = new Map<number, number>();
  const points = new Map<number, number>();
  let played = false;
  for (const week of results.slice(0, Math.max(0, through))) {
    const byMatchup = new Map<number, SleeperMatchup[]>();
    for (const m of week) {
      if (!wins.has(m.roster_id)) wins.set(m.roster_id, 0);
      if (m.matchup_id == null) continue;
      byMatchup.set(m.matchup_id, [...(byMatchup.get(m.matchup_id) ?? []), m]);
    }
    for (const pair of byMatchup.values()) {
      if (pair.length !== 2 || (pair[0].points ?? 0) + (pair[1].points ?? 0) <= 0) continue;
      played = true;
      const [a, b] = pair;
      for (const m of pair) points.set(m.roster_id, (points.get(m.roster_id) ?? 0) + (m.points ?? 0));
      const [wa, wb] = a.points > b.points ? [1, 0] : a.points < b.points ? [0, 1] : [0.5, 0.5];
      wins.set(a.roster_id, (wins.get(a.roster_id) ?? 0) + wa);
      wins.set(b.roster_id, (wins.get(b.roster_id) ?? 0) + wb);
    }
  }
  if (!played) return new Map();
  const order = [...wins.keys()].sort((a, b) => (wins.get(b)! - wins.get(a)!) || ((points.get(b) ?? 0) - (points.get(a) ?? 0)));
  return new Map(order.map((rosterId, i) => [rosterId, i + 1]));
}

/**
 * A team's pick tier from its place in the standings (1 the best) of `teams`: the worst third early, the best third
 * late, the rest in the middle — a third as many places as it rounds to (in ten teams, three each end, four between).
 */
export function pickTier(place: number, teams: number): PickTier {
  const third = Math.round(teams / 3);
  return place > teams - third ? "Early" : place <= third ? "Late" : "Mid";
}

/** One of a season's drafts: when it was, and the player each team's pick in each round became. */
export interface DraftResult {
  /** When it started (ms). */
  at: number;
  /** By `${round}-${original roster id}`. */
  players: Map<string, string>;
}

/**
 * Each side of a trade's color, in its sides' order — its team's name, the lines of what it got, its totals, and
 * the arcs of what it got on the room's floor: the room's ink (white, or black in light mode), then its accent cyan (the
 * ranks'), then quieter ones for a third and a fourth.
 */
export const TRADE_SIDE_COLORS = ["var(--ink-primary)", "var(--accent)", "var(--ink-muted)", "var(--series-7)"];

/** A side in the neon's pink, cyan and green (see tradeSideColors) — not a CSS color: drawn as neon.ts paints it. */
export const NEON_SIDE = "neon";

/**
 * Each side of a trade's color, in its sides' order (see TRADE_SIDE_COLORS). For a Commish Pro member, the lead side —
 * yours, when you're in it, else the first — in the neon (NEON_SIDE), and the rest the room's ink (white, or black in
 * light mode), then the quieter ones.
 */
export function tradeSideColors(sides: Pick<TradeSide, "mine">[], member: boolean): string[] {
  if (!member) return sides.map((_, k) => TRADE_SIDE_COLORS[k % TRADE_SIDE_COLORS.length]);
  const lead = Math.max(0, sides.findIndex((s) => s.mine));
  const rest = ["var(--ink-primary)", "var(--ink-muted)", "var(--series-7)"];
  let next = 0;
  return sides.map((_, k) => (k === lead ? NEON_SIDE : rest[next++ % rest.length]));
}

export interface TradeAsset {
  /** Who or what it is among the league's players: the player's Sleeper id, or the pick's (see pickId). */
  id?: string;
  /** The player's name, or the pick's: "2027 1st". */
  label: string;
  position: string | null;
  /** A pick's original team, when it isn't the team trading it away. */
  pickOf?: string;
  /**
   * Who a pick became, once it's been drafted: their value when drafted (their first from the draft on) and
   * now — null where KTC doesn't list them — and the day the pick turned into them (`at`).
   */
  became?: { name: string; position: string | null; drafted: number | null; now: number | null; at?: number };
  /** A drafted pick's own value at its draft — what it was worth when it was used. */
  atDraft?: number | null;
  /** `atDraft` read off its round's trend. */
  atDraftEstimated?: boolean;
  /** Value when the trade was made — null with nothing to go by. */
  then: number | null;
  /**
   * `then` estimated: a pick KTC had no value for on the day, read off its round's trend (see pickTrends) — or,
   * with none, what it became, the drafted player's first value.
   */
  thenEstimated: boolean;
  now: number | null;
  /** `now` read off its round's trend — a pick KTC doesn't list. */
  nowEstimated: boolean;
  /**
   * Its value each week from the trade to now (the trade's side's path's days) — a pick's, then from its draft
   * on whoever it became — null where there's nothing to go by, and whether each is estimated (see `then`).
   */
  path: { day: number; value: number | null; estimated: boolean }[];
}

/**
 * A side's pieces as their lines on a chart of their values: pieces that are the same — the same name (two of a
 * year's 2nds), worth the same every week then to now, and none of them a pick that's become someone — one line,
 * named for how many ("2× 2027 2nd"); the rest as they are, in the order they came.
 */
export function chartPieces(got: TradeAsset[]): TradeAsset[] {
  const groups: { asset: TradeAsset; count: number }[] = [];
  const same = (a: TradeAsset, b: TradeAsset) =>
    !a.became &&
    !b.became &&
    a.label === b.label &&
    a.then === b.then &&
    a.now === b.now &&
    a.path.length === b.path.length &&
    a.path.every((p, i) => p.day === b.path[i].day && p.value === b.path[i].value);
  for (const asset of got) {
    const group = groups.find((g) => same(g.asset, asset));
    if (group) group.count++;
    else groups.push({ asset, count: 1 });
  }
  return groups.map(({ asset, count }) => (count > 1 ? { ...asset, label: `${count}× ${asset.label}` } : asset));
}

/** A round's pick value against time: `a + b × years before the draft`. */
export interface PickTrend {
  a: number;
  b: number;
}

const YEAR_DAYS = 365.25;
/** How many years on a pick KTC has no value for looks for the same pick in a later year (see analyzeTrades). */
const LATER_YEARS = 5;

/** The same date `years` later, as a day. */
function yearsOn(day: number, years: number): number {
  const date = new Date(day * DAY_MS);
  date.setUTCFullYear(date.getUTCFullYear() + years);
  return dayOf(date.getTime());
}

/** The last day of a season's NFL draft: the Saturday after April's fourth Thursday (it opens that Thursday). */
export function nflDraftDay(season: string): number {
  const april1 = new Date(Date.UTC(Number(season), 3, 1));
  const firstThursday = 1 + ((4 - april1.getUTCDay() + 7) % 7);
  return dayOf(Date.UTC(Number(season), 3, firstThursday + 21 + 2));
}

/** The day a season's rookie draft is taken to be when it isn't known: May 1. */
function assumedDraftDay(season: string): number {
  return dayOf(Date.UTC(Number(season), 4, 1));
}

/**
 * Each round's trend — picks gain value steadily as their draft comes closer — fitted (least squares) through
 * every value KTC has given that round's mid pick, any season, against how long before the draft it was.
 */
export function pickTrends(history: ValueHistory, superflex: boolean): Map<number, PickTrend> {
  const points = new Map<number, [number, number][]>();
  for (const s of Object.values(history.players)) {
    const m = /^(\d{4}) Mid (\d+)/.exec(s.n);
    if (s.p !== "RDP" || !m) continue;
    const round = Number(m[2]);
    const draft = assumedDraftDay(m[1]);
    (superflex ? s.sf : s.q).forEach((v, i) => {
      const before = (draft - gridDay(history, i)) / YEAR_DAYS;
      if (v != null && before >= 0) points.set(round, [...(points.get(round) ?? []), [before, v]]);
    });
  }
  const out = new Map<number, PickTrend>();
  for (const [round, xy] of points) {
    if (xy.length < 2) continue;
    const n = xy.length;
    const mx = xy.reduce((t, [x]) => t + x, 0) / n;
    const my = xy.reduce((t, [, y]) => t + y, 0) / n;
    const sxx = xy.reduce((t, [x]) => t + (x - mx) ** 2, 0);
    const b = sxx > 0 ? xy.reduce((t, [x, y]) => t + (x - mx) * (y - my), 0) / sxx : 0;
    out.set(round, { a: my - b * mx, b });
  }
  return out;
}

export interface TradeSide {
  rosterId: number;
  team: string;
  /** Your team. */
  mine: boolean;
  got: TradeAsset[];
  /** FAAB dollars received. */
  faab: number;
  /**
   * What it got, added up, when traded and now — before any added value. Each piece counts at its whole grade
   * (to the hundred below, as it's shown), so the totals add up to what's on screen; so does `added`. (Not `path`,
   * which is plotted: see there.)
   */
  then: number;
  now: number;
  /** The value it was due on top of its plain total when traded (see addedValues), held from then on — 0 for the other side. */
  added: number;
  /**
   * The fantasy points its players have scored since the trade, added up — every regular-season week of the league's
   * from the trade's week on, wherever they've been rostered, a pick's from whoever it became (to the hundredth).
   */
  points: number;
  /** Those points a week: over the regular-season weeks played since the trade (to the hundredth) — null before one has been. */
  perWeek: number | null;
  /** The haul's value, added value and all, at each week since the trade, its last point now — every piece at its
   * exact value (the decimals of its grade and all), as the chart's plotted, not the whole grades shown. */
  path: { day: number; value: number }[];
}

/*
 * How a trade's two sides compare — KeepTradeCut's trade calculator's "Value Adjustment", as its code works it
 * out: each piece counts for processed(v) = v × (0.1·(v ÷ 10,099)^1.4 + 0.7·(v ÷ (1.05 × top))^1.25 + 0.2),
 * where top is the trade's best piece, so the best pieces count for far more than the rest. The side whose
 * processed pieces add up to more is ahead by the value of a player whose processed value is the difference
 * (evenValue), and the added value goes to whichever side needs it for the plain totals to say the same.
 */
const KTC_TOP = 10099;

/** A piece's value as KTC weighs it in a trade whose best piece is `top`. */
export function processedValue(v: number, top: number): number {
  return (0.1 * Math.pow(v / KTC_TOP, 1.4) + 0.7 * Math.pow(v / (1.05 * top), 1.25) + 0.2) * v;
}

/** The value of a player whose processed value is `diff` — what one side is ahead by (KTC's solveForX, by Newton). */
export function evenValue(diff: number, top: number): number {
  let x = 5 * diff;
  for (let i = 0; i < 20; i++) {
    const slope = (0.24 * Math.pow(x, 1.4)) / Math.pow(KTC_TOP, 1.4) + (1.575 * Math.pow(x, 1.25)) / (Math.pow(1.05, 1.25) * Math.pow(top, 1.25)) + 0.2;
    const next = x - (processedValue(x, top) - diff) / slope;
    if (Math.abs(next - x) < 1e-8) return Math.round(next);
    x = next;
  }
  return Math.round(x);
}

/**
 * The value each side is due on top of its plain total, as KTC's trade calculator gives it — one side's, the
 * other's 0. None for one piece for one, or when it's under 3.3% of the two totals together (KTC doesn't show it).
 */
export function addedValues(a: number[], b: number[]): [number, number] {
  const top = Math.max(0, ...a, ...b);
  if (a.length + b.length <= 2 || top <= 0) return [0, 0];
  const sum = (vs: number[], f: (v: number) => number) => vs.reduce((t, v) => t + f(v), 0);
  const [ra, rb] = [sum(a, (v) => processedValue(v, top)), sum(b, (v) => processedValue(v, top))];
  const [ta, tb] = [sum(a, (v) => v), sum(b, (v) => v)];
  // The side ahead by processed value is ahead by `even` once added value's in: lead is what it needs on top.
  const even = evenValue(Math.abs(ra - rb), top);
  const lead = ra >= rb ? even - (ta - tb) : -(even - (tb - ta));
  if (!Number.isFinite(lead) || Math.abs(lead) < 0.033 * (ta + tb)) return [0, 0];
  return lead > 0 ? [lead, 0] : [0, -lead];
}

export interface AnalyzedTrade {
  id: string;
  /** When it went through (ms). */
  at: number;
  season: string;
  sides: TradeSide[];
  /** How far apart the sides were when the trade was made (see tradeGap). */
  then: TradeGap;
  /** How far apart the sides are now. */
  gap: TradeGap;
  /** The farthest apart they've been, any week since the trade or now, and on what day. */
  widest: TradeGap & { day: number };
}

/** How far apart a trade's sides are: the best haul less the worst, added value and all, and whose is the best. */
export interface TradeGap {
  gap: number;
  /** The roster ahead — null when they're level. */
  ahead: number | null;
}

/** The gap between a trade's sides at their paths' `i`th point (see TradeSide.path). */
export function tradeGap(sides: TradeSide[], i: number): TradeGap {
  const values = sides.map((s) => s.path[i]?.value ?? 0);
  const top = Math.max(...values);
  const gap = top - Math.min(...values);
  return { gap, ahead: gap > 0 ? sides[values.indexOf(top)].rosterId : null };
}

/** A trade's gap when made (its paths' first point), now (their last) and at its widest, earliest first on a tie. */
export function tradeGaps(sides: TradeSide[]): { then: TradeGap; gap: TradeGap; widest: TradeGap & { day: number } } {
  const points = sides[0]?.path.length ?? 0;
  let widest = { gap: 0, ahead: null as number | null, day: sides[0]?.path[0]?.day ?? 0 };
  for (let i = 0; i < points; i++) {
    const g = tradeGap(sides, i);
    if (g.gap > widest.gap) widest = { ...g, day: sides[0].path[i].day };
  }
  return { then: tradeGap(sides, 0), gap: tradeGap(sides, points - 1), widest };
}

/** The ways the trade analyzer's trades can be ordered. */
export const TRADE_SORTS = [
  { id: "newest", label: "Newest" },
  { id: "oldest", label: "Oldest" },
  { id: "gap", label: "Biggest gap now" },
  { id: "widest", label: "Biggest gap ever" },
  { id: "closest", label: "Closest now" },
  { id: "size", label: "Biggest trade" },
  { id: "pieces", label: "Most pieces" },
] as const;
export type TradeSort = (typeof TRADE_SORTS)[number]["id"];

export interface TradeFilter {
  /** A season, or null for all. */
  season: string | null;
  /** A team slot (roster id — the same slot season to season, whoever's had it), or null for every team's. */
  team: number | null;
  /** A player, by name — the trades they were in, as themselves or as the pick that became them — or null for anyone's. */
  player: string | null;
  sort: TradeSort;
}

/** Whether a piece is `player`: them, or a pick that became them. */
export function isPlayer(asset: TradeAsset, player: string): boolean {
  return asset.label === player || asset.became?.name === player;
}

/** Every player the trades moved, as themselves or as a pick that became them, A to Z. */
export function tradedPlayers(trades: AnalyzedTrade[]): string[] {
  const names = new Set<string>();
  for (const t of trades)
    for (const side of t.sides)
      for (const asset of side.got) {
        if (asset.position !== "PICK") names.add(asset.label);
        if (asset.became) names.add(asset.became.name);
      }
  return [...names].sort((a, b) => a.localeCompare(b));
}

/** A stop on a player's way round the league (see playerRoute): the team they went to, and the pick they went as, if one. */
export interface RouteStop {
  rosterId: number;
  team: string;
  /** Traded as a pick that became them: the pick ("2025 1st"). */
  asPick: string | null;
  at: number;
}

/**
 * Where a player's been traded, oldest first: the team that first traded them away (in a two-team trade — in a
 * bigger one, who gave them isn't known), then each team that got them — as themselves, or as the pick that
 * became them.
 */
export function playerRoute(trades: AnalyzedTrade[], player: string): { from: { rosterId: number; team: string } | null; stops: RouteStop[] } {
  const moves = trades
    .flatMap((t) =>
      t.sides.flatMap((side) =>
        side.got.filter((a) => isPlayer(a, player)).map((a) => ({ trade: t, side, asPick: a.label === player ? null : a.label }))
      )
    )
    .sort((a, b) => a.trade.at - b.trade.at);
  const first = moves[0];
  const giver = first && first.trade.sides.length === 2 ? first.trade.sides.find((s) => s !== first.side) : undefined;
  return {
    from: giver ? { rosterId: giver.rosterId, team: giver.team } : null,
    stops: moves.map((m) => ({ rosterId: m.side.rosterId, team: m.side.team, asPick: m.asPick, at: m.trade.at })),
  };
}

/** The trades that match a filter, in its order. */
export function filterTrades(trades: AnalyzedTrade[], filter: TradeFilter): AnalyzedTrade[] {
  const size = (t: AnalyzedTrade) => t.sides.reduce((total, s) => total + s.then + s.added, 0);
  const pieces = (t: AnalyzedTrade) => t.sides.reduce((total, s) => total + s.got.length, 0);
  const key: Record<TradeSort, (t: AnalyzedTrade) => number> = {
    newest: (t) => t.at,
    oldest: (t) => -t.at,
    gap: (t) => t.gap.gap,
    widest: (t) => t.widest.gap,
    closest: (t) => -t.gap.gap,
    size,
    pieces,
  };
  return trades
    .filter((t) => filter.season === null || t.season === filter.season)
    .filter((t) => filter.team === null || t.sides.some((s) => s.rosterId === filter.team))
    .filter((t) => filter.player === null || t.sides.some((s) => s.got.some((a) => isPlayer(a, filter.player!))))
    // Best first; newest first among equals.
    .sort((a, b) => key[filter.sort](b) - key[filter.sort](a) || b.at - a.at);
}

/** A value at its whole grade, as the trade analyzer shows and adds it up: to the hundred below. */
export function wholeGrade(value: number): number {
  return Math.floor(value / 100) * 100;
}

/** Sleeper's details for a player id: name and position. */
export type PlayerInfo = Map<string, { name: string; position: string | null }>;

function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
}

/**
 * Every trade, newest first, weighed in superflex or 1QB values. `bySleeperId` is each player's KTC series by
 * Sleeper id; picks are KTC's "{season} {Early|Mid|Late} {round}" until drafted — early, middle or late in the round by
 * where its original team stood when it was traded (see pickTier; middle with nothing to go by) — then whoever they
 * became.
 */
export function analyzeTrades(
  seasons: TradeSeason[],
  /** Each season's drafts, newest first: a pick's is the newest that has it (a startup and a rookie draft can share a season; an empty one can sit beside the real one). */
  drafts: Map<string, DraftResult[]>,
  history: ValueHistory,
  bySleeperId: Map<string, ValueSeries>,
  players: PlayerInfo,
  superflex: boolean,
  now = Date.now()
): AnalyzedTrade[] {
  const today = dayOf(now);
  const trends = pickTrends(history, superflex);
  const pickSeries = new Map<string, ValueSeries>();
  for (const s of Object.values(history.players)) if (s.p === "RDP") pickSeries.set(s.n, s);
  const on = (series: ValueSeries | undefined, day: number) => (series ? valueOn(history, series, superflex, day) : null);
  // A series' first value, for a pick weighed at what it became.
  const first = (series: ValueSeries | undefined) => (series ? ((superflex ? series.sf : series.q).find((v) => v != null) ?? null) : null);
  // A series' first value on or after a day — a drafted player's value as a rookie.
  const firstFrom = (series: ValueSeries | undefined, day: number) => {
    if (!series) return null;
    const values = superflex ? series.sf : series.q;
    for (let i = Math.max(0, Math.ceil((day - history.from) / history.step)); i < values.length; i++) if (values[i] != null) return values[i];
    return null;
  };

  // Each season's regular-season weeks (week 1 first), each player's points that week, wherever he was rostered.
  const weekPoints = seasons.map(({ results }) =>
    (results ?? []).map((week) => {
      const points = new Map<string, number>();
      for (const m of week) for (const [id, p] of Object.entries(m.players_points ?? {})) points.set(id, (points.get(id) ?? 0) + (p || 0));
      return points;
    })
  );
  // A player's points from a season's (`seasonAt`, newest first) week `week` on: the rest of that season and every
  // season since.
  // How many of those weeks have been played (any points scored in them).
  const weeksSince = (seasonAt: number, week: number) => {
    let played = 0;
    weekPoints.forEach((weeks, at) => {
      if (at > seasonAt) return;
      weeks.forEach((points, i) => {
        if ((at < seasonAt || i + 1 >= week) && [...points.values()].some((p) => p !== 0)) played++;
      });
    });
    return played;
  };
  const pointsSince = (seasonAt: number, week: number, playerId: string) => {
    let total = 0;
    weekPoints.forEach((weeks, at) => {
      if (at > seasonAt) return;
      weeks.forEach((points, i) => {
        if (at < seasonAt || i + 1 >= week) total += points.get(playerId) ?? 0;
      });
    });
    return total;
  };

  const out: AnalyzedTrade[] = [];
  for (const [seasonAt, { season, teamNames, myRosterId, trades, results }] of seasons.entries()) {
    // The standings a trade's picks are read against: the season's as they were going into its week — or, before a
    // game's been played (the offseason), how the season before finished.
    const before = seasons[seasonAt + 1]?.results;
    const standingsAt = (week: number) => {
      const now = results ? standingsThrough(results, week - 1) : new Map<number, number>();
      return now.size > 0 ? now : before ? standingsThrough(before, before.length) : now;
    };
    for (const t of trades) {
      if (t.type !== "trade" || t.status !== "complete") continue;
      const day = dayOf(t.created);
      const standings = standingsAt(t.leg ?? 0);
      // Where in its round each pick's thought to fall, from its original team's place then — null without one.
      const tierOf = (rosterId: number): PickTier | null => {
        const place = standings.get(rosterId);
        return place === undefined ? null : pickTier(place, standings.size);
      };
      // Each asset: how it's shown, its value on a day, and whether that's estimated.
      const assets = new Map<number, { asset: TradeAsset; on: (d: number) => number | null; estimated: (d: number) => boolean }[]>();
      const add = (rosterId: number, asset: TradeAsset, valueOnDay: (d: number) => number | null, estimated: (d: number) => boolean = () => false) => {
        assets.set(rosterId, [...(assets.get(rosterId) ?? []), { asset, on: valueOnDay, estimated }]);
      };
      // Each side's fantasy points since the trade: its players', and whoever its picks became.
      const scored = new Map<number, number>();
      const score = (rosterId: number, playerId: string) => scored.set(rosterId, (scored.get(rosterId) ?? 0) + pointsSince(seasonAt, Math.max(1, t.leg ?? 1), playerId));
      for (const [playerId, rosterId] of Object.entries(t.adds ?? {})) {
        score(rosterId, playerId);
        const series = bySleeperId.get(playerId);
        const info = players.get(playerId);
        add(
          rosterId,
          { id: playerId, label: info?.name ?? series?.n ?? `Player ${playerId}`, position: info?.position ?? series?.p ?? null, then: on(series, day), thenEstimated: false, now: on(series, today), nowEstimated: false, path: [] },
          (d) => on(series, d)
        );
      }
      for (const pick of t.draft_picks ?? []) {
        // KTC's values for the pick's tier in its round — or, without one (or a tier it hasn't), its middle pick's. Named
        // for its tier only where the standings said.
        const placed = tierOf(pick.roster_id);
        const tier = placed ?? "Mid";
        const tierSeries = (year: string | number) =>
          pickSeries.get(`${year} ${tier} ${ordinal(pick.round)}`) ?? pickSeries.get(`${year} Mid ${ordinal(pick.round)}`);
        const series = tierSeries(pick.season);
        const key = `${pick.round}-${pick.roster_id}`;
        const seasonDrafts = drafts.get(pick.season) ?? [];
        const draft = seasonDrafts.find((d) => d.players.has(key)) ?? seasonDrafts[0];
        const drafted = draft?.players.get(key);
        if (drafted) score(pick.owner_id, drafted);
        const player = drafted ? bySleeperId.get(drafted) : undefined;
        const draftDay = draft ? dayOf(draft.at) : assumedDraftDay(pick.season);
        // A drafted pick turns into whoever it became once the NFL has drafted them — before the league's own draft
        // when that's later, as KTC moves on from the pick to the rookies then.
        const becomes = drafted ? Math.min(draftDay, nflDraftDay(pick.season)) : draftDay;
        // Before its draft and with no value from KTC that day (KTC drops a pick once it's drafted, history and all):
        // a later year's same pick as long before its own draft — a 2026 1st in February 2024 reads as a 2028 1st
        // read in February 2026 — the nearest year KTC has a value for then; or, with none, its round's trend.
        const trend = trends.get(pick.round);
        const later = (d: number) => {
          for (let k = 1; k <= LATER_YEARS; k++) {
            const shifted = yearsOn(d, k);
            if (shifted > today) break;
            const value = on(tierSeries(Number(pick.season) + k), shifted);
            if (value !== null) return value;
          }
          return null;
        };
        // Its own KTC values, from the first to the last — held from the last (once KTC has dropped it) to its draft.
        const own = series ? (superflex ? series.sf : series.q) : [];
        const firstAt = own.findIndex((v) => v != null);
        const lastAt = own.findLastIndex((v) => v != null);
        const ownOn = (d: number) => {
          if (firstAt < 0 || d < gridDay(history, firstAt)) return null;
          return d > gridDay(history, lastAt) ? own[lastAt] : on(series, d);
        };
        // Before its own values begin: read off a later year's pick or the trend, scaled to meet its first value, so
        // the line runs on unbroken.
        const readOff = (d: number) => later(d) ?? (trend ? Math.max(0, trend.a + (trend.b * (draftDay - d)) / YEAR_DAYS) : null);
        const meet = firstAt >= 0 ? own[firstAt]! / (readOff(gridDay(history, firstAt)) || own[firstAt]!) : 1;
        const estimate = (d: number) => {
          const value = d >= becomes ? null : readOff(d);
          return value === null ? null : Math.round(value * meet);
        };
        // A pick until it becomes a player, steady, then whoever it became.
        const known = (d: number) => (d >= becomes ? (drafted ? on(player, d) : null) : ownOn(d));
        const pickOn = (d: number) => known(d) ?? estimate(d);
        const thenValue = pickOn(day);
        // No trend for its round: what it became, held until it has a value of its own.
        const standIn = thenValue === null && player ? first(player) : null;
        const valueOnDay = (d: number) => pickOn(d) ?? (d < becomes ? standIn : null);
        const info = drafted ? players.get(drafted) : undefined;
        add(
          pick.owner_id,
          {
            id: pickId(pick.season, pick.round, pick.roster_id),
            label: `${pick.season} ${placed ? `${placed} ` : ""}${ordinal(pick.round)}`,
            position: "PICK",
            pickOf: pick.roster_id !== pick.previous_owner_id ? teamNames.get(pick.roster_id) : undefined,
            became: drafted
              ? {
                  name: info?.name ?? player?.n ?? `Player ${drafted}`,
                  position: info?.position ?? player?.p ?? null,
                  drafted: firstFrom(player, becomes),
                  now: on(player, today),
                  at: becomes,
                }
              : undefined,
            atDraft: drafted ? pickOn(becomes - 1) : undefined,
            atDraftEstimated: drafted ? known(becomes - 1) === null : undefined,
            then: thenValue ?? standIn,
            thenEstimated: known(day) === null && (thenValue ?? standIn) !== null,
            now: pickOn(today),
            nowEstimated: known(today) === null && pickOn(today) !== null,
            path: [],
          },
          valueOnDay,
          (d) => known(d) === null && valueOnDay(d) !== null
        );
      }
      const faab = new Map<number, number>();
      for (const w of t.waiver_budget ?? []) faab.set(w.receiver, (faab.get(w.receiver) ?? 0) + w.amount);

      // The day it was made (its values then, as the totals read them), each week since, and today — so every line starts
      // at what its piece was worth when traded (one made today has just the one point, see TradeChart).
      const days: number[] = day < today ? [day] : [];
      for (let i = Math.max(0, Math.floor((day - history.from) / history.step) + 1); gridDay(history, i) < today; i++) days.push(gridDay(history, i));
      days.push(today);
      for (const entries of assets.values()) for (const a of entries) a.asset.path = days.map((d) => ({ day: d, value: a.on(d), estimated: a.estimated(d) }));

      // Each side's pieces' values.
      const piecesOf = (rosterId: number, value: (a: { asset: TradeAsset; on: (d: number) => number | null }) => number | null) =>
        (assets.get(rosterId) ?? []).map((a) => value(a) ?? 0);
      // A two-team trade's added value for one side as it was traded (see addedValues), held from then on so the
      // trade's lopsidedness since shows; none in a trade among three or more.
      const added = (rosterId: number) => {
        if (t.roster_ids.length !== 2) return 0;
        const other = t.roster_ids.find((r) => r !== rosterId)!;
        return addedValues(piecesOf(rosterId, (a) => a.asset.then), piecesOf(other, (a) => a.asset.then))[0];
      };
      const weeksPlayed = weeksSince(seasonAt, Math.max(1, t.leg ?? 1));
      const sides: TradeSide[] = t.roster_ids.map((rosterId) => {
        const got = assets.get(rosterId) ?? [];
        const exactExtra = added(rosterId);
        const extra = wholeGrade(exactExtra);
        const sum = (pick: (a: (typeof got)[number]) => number | null) => got.reduce((total, a) => total + wholeGrade(pick(a) ?? 0), 0);
        const exactSum = (pick: (a: (typeof got)[number]) => number | null) => got.reduce((total, a) => total + (pick(a) ?? 0), 0);
        return {
          rosterId,
          team: teamNames.get(rosterId) ?? `Team ${rosterId}`,
          mine: rosterId === myRosterId,
          got: got.map((a) => a.asset).sort((a, b) => (b.now ?? 0) - (a.now ?? 0)),
          faab: faab.get(rosterId) ?? 0,
          then: sum((a) => a.asset.then),
          now: sum((a) => a.asset.now),
          added: extra,
          points: Math.round((scored.get(rosterId) ?? 0) * 100) / 100,
          perWeek: weeksPlayed > 0 ? Math.round(((scored.get(rosterId) ?? 0) / weeksPlayed) * 100) / 100 : null,
          path: days.map((d) => ({ day: d, value: exactSum((a) => a.on(d)) + exactExtra })),
        };
      });
      out.push({ id: t.transaction_id, at: t.created, season, sides, ...tradeGaps(sides) });
    }
  }
  return out.sort((a, b) => b.at - a.at);
}
