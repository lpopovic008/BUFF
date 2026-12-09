"use client";

import { useContext, useEffect, useMemo, useState } from "react";
import { type FloorTrade, TradeFloorContext } from "@/components/FloorTradeMove";
import { TimelineColumn } from "@/lib/roster-timeline";
import { TimelinePlayer } from "@/lib/league-trades";
import { AnalyzedTrade, tradeSideColors } from "@/lib/trades";
import { useProMember } from "@/lib/billing";
import { trackOffsets, tradeRosters } from "@/lib/trade-viewer";

// The room between two trades on the floor's timeline: never less than a dot and a bit, more by the log of the days
// between (see trackOffsets).
const TRACK_GAP_PX = { min: 22, perDoubling: 8 };

/** Most valuable first, then by id: the order each roster's pieces are put in on the floor. */
const byValue = (people: Map<string, TimelinePlayer>) => (a: string, b: string) =>
  (people.get(b)?.value ?? -1) - (people.get(a)?.value ?? -1) || a.localeCompare(b, undefined, { numeric: true });

/**
 * The league's trades, one at a time, on the room's floor (see TradeFloorContext, FloorTradeMove): the trade shown
 * (`shownId`, picked elsewhere — the card read in its column — else the latest) drawn between the trading teams'
 * rosters, the trades before and after it beside it, and a season's trades on a line behind them to pick from — each
 * picked there told to `onShow`. Nothing of it on the page itself.
 */
export function TradeViewer({
  timeline,
  people,
  teams,
  trades,
  shownId = null,
  onShow,
  valueAt,
  season = null,
}: {
  timeline: TimelineColumn[];
  people: Map<string, TimelinePlayer>;
  teams: { rosterId: number; name: string }[];
  trades: AnalyzedTrade[];
  /** The trade shown, picked from elsewhere (the cards scrolled through): told when one's picked on the floor. */
  shownId?: string | null;
  onShow?: (tradeId: string) => void;
  /** A player's or pick's value on a day — on the floor, each piece's as the trade was made. */
  valueAt?: (id: string, at: number) => number | null;
  /** The season the trades are filtered to: the floor's timeline shows it alone (else the shown trade's). */
  season?: string | null;
}) {
  // A column for each trade, oldest first — just after it, and the move it made.
  const columns = useMemo(() => timeline.filter((c) => c.kind === "trade" && c.move), [timeline]);
  const [ownPick, setOwnPick] = useState(columns.length - 1);
  // The trade shown from elsewhere, where it's on the timeline; else the one picked here.
  const shownAt = shownId != null ? columns.findIndex((c) => c.tradeId === shownId) : -1;
  const picked = shownAt >= 0 ? shownAt : ownPick;
  const column = columns[picked];

  const pick = (i: number) => {
    const next = Math.max(0, Math.min(columns.length - 1, i));
    setOwnPick(next);
    const id = columns[next]?.tradeId;
    if (id) onShow?.(id);
  };

  // The floor's timeline: one season's trades — the one filtered to, else the shown trade's — spaced among themselves;
  // a swipe steps through them, on into the next season or the last where none's filtered to.
  const seasonOf = (c: TimelineColumn) => trades.find((t) => t.id === c.tradeId)?.season ?? String(new Date(c.at).getFullYear());
  const inSeasonOf = () => {
    const shown = season ?? (column ? seasonOf(column) : "");
    return { shown, inSeason: columns.flatMap((c, i) => (seasonOf(c) === shown ? [{ c, i }] : [])) };
  };
  // Where a swipe the way `by` goes from the trade shown: its column, or null where there's none that way.
  const stepFrom = (by: 1 | -1): number | null => {
    if (season === null) return picked + by >= 0 && picked + by < columns.length ? picked + by : null;
    const { inSeason } = inSeasonOf();
    const at = inSeason.findIndex(({ i }) => i === picked);
    const next = at < 0 ? (by > 0 ? 0 : inSeason.length - 1) : at + by;
    return next >= 0 && next < inSeason.length ? inSeason[next].i : null;
  };
  const floorSeason = () => {
    const { shown, inSeason } = inSeasonOf();
    const spaced = trackOffsets(inSeason.map(({ c }) => c.at), TRACK_GAP_PX);
    return {
      season: shown,
      trades: inSeason.map(({ c }, k) => ({ at: c.at, offset: spaced[k] })),
      picked: inSeason.findIndex(({ i }) => i === picked),
      onPick: (k: number) => pick(inSeason[k].i),
      onStep: (by: 1 | -1) => {
        const next = stepFrom(by);
        if (next !== null) pick(next);
      },
    };
  };
  // A trade on the room's floor, as the trade left the rosters: each piece's value as the trade was made; each team's
  // color, as the trade's card has it (a Commish Pro member's own in the neon, see tradeSideColors).
  const member = useProMember();
  const floorTrade = (i: number | null): FloorTrade | null => {
    const c = i === null ? undefined : columns[i];
    if (!c?.tradeId || !c.move) return null;
    const t = trades.find((x) => x.id === c.tradeId);
    return {
      key: c.tradeId,
      // Its teams in the order the trade's card above has them, left to right.
      rosters: (() => {
        const order = (t?.sides ?? []).map((side) => side.rosterId);
        const at = (rosterId: number) => (order.includes(rosterId) ? order.indexOf(rosterId) : order.length);
        return [...tradeRosters(c)].sort((a, b) => at(a.rosterId) - at(b.rosterId));
      })(),
      moved: new Set(c.move.adds.map(([id]) => id)),
      people,
      order: byValue(people),
      teamName: (rosterId) => teams.find((x) => x.rosterId === rosterId)?.name ?? `Team ${rosterId}`,
      // What changed hands at what the trade's card has it worth then (a pick by where in its round it was thought to
      // fall, as its chart reads it), the rest at what it was worth that day (a pick at its round's middle).
      valueOf: (() => {
        const then = new Map((t?.sides ?? []).flatMap((side) => side.got.flatMap((a) => (a.id && a.then != null ? [[a.id, a.then] as const] : []))));
        return (id: string) => then.get(id) ?? (valueAt ? valueAt(id, c.at) : (people.get(id)?.value ?? null));
      })(),
      colors: (() => {
        const sides = t?.sides ?? [];
        const colors = tradeSideColors(sides, member);
        return new Map(sides.map((side, k) => [side.rosterId, colors[k]]));
      })(),
    };
  };
  // On the room's floor: the trade shown, and the ones a swipe either way would go to (drawn beside it, where there's room).
  const toFloor = useContext(TradeFloorContext);
  const tradeKey = column?.tradeId ?? null;
  useEffect(() => {
    const shown = floorTrade(picked);
    if (!toFloor || !shown) return;
    toFloor({ ...shown, before: floorTrade(stepFrom(-1)), after: floorTrade(stepFrom(1)), timeline: floorSeason() });
    // (The column's the trade's: its key says when it's another. Drawn again once it's known whether you're a member.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toFloor, tradeKey, people, teams, season, member]);
  useEffect(() => (toFloor ? () => toFloor(null) : undefined), [toFloor]);

  return null;
}
