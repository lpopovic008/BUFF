"use client";

import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/Card";
import { SectionTitle } from "@/components/ui/SectionTitle";
import { HeaderLeagueSwitcher } from "@/components/LeagueSwitcher";
import { AssetRow } from "@/components/AssetRow";
import { useConfig } from "@/hooks/useConfig";
import { useMyLeagues } from "@/hooks/useMyLeagues";
import { usePlayerMarks } from "@/hooks/usePlayerMarks";
import { useValuesView, valuesViewSetter } from "@/hooks/useValuesView";
import { useTradeMonitor } from "@/hooks/useTradeMonitor";
import { PlayerMark, visibleLeagues } from "@/lib/localStore";
import rawSnapshot from "@/data/player-values.json";
import { PlayerValue, PlayerValuesSnapshot, valueFor, valueGrade } from "@/lib/player-values";
import { teamOf } from "@/components/PlayerCard";
import { BLANK, columnFilter, FilterCell, sortsUp, statAppliesTo, TableSort, useTableScroll, ValueTableBody, ValueTableHead } from "@/components/ValueRows";
import { loadPlayerIdIndex } from "@/lib/players";
import { normalizeName } from "@/lib/name-match";
import { RoomCard, RoomColumn, WallRoom, useWideRoom } from "@/components/WallRoom";
import { getNFLState } from "@/lib/sleeper";
import { formatStat, loadSeasonStats, loadWeeklyStats, offeredMetrics, SeasonStats, StatMetric, statsForWeeks, weekRange, weekSpanLabel, WeeklyStats } from "@/lib/season-stats";
import { MonitorPlayer, Reason } from "@/lib/trade-monitor";
import { useProMember } from "@/lib/billing";
import { FloorColumn, FloorFilterOn, FloorRange, ValuesFloor } from "./ValuesFloor";

const snapshot = rawSnapshot as unknown as PlayerValuesSnapshot;

// QB/RB/WR/TE first (KTC's own order), then whatever else shows up
// (rookie picks in dynasty; kickers/DST in fantasy) alphabetically.
const POSITION_PRIORITY = ["QB", "RB", "WR", "TE"];
function positionSort(a: string, b: string): number {
  const ai = POSITION_PRIORITY.indexOf(a);
  const bi = POSITION_PRIORITY.indexOf(b);
  if (ai !== -1 || bi !== -1) return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
  return a.localeCompare(b);
}

interface Row {
  player: PlayerValue;
  /** Its KTC value as a grade, decimals and all (see valueGrade). */
  grade: number;
  rank: number;
}

// KTC's positions as Sleeper names them, for finding a player's photo.
const SLEEPER_POSITION: Record<string, string> = { PK: "K", DST: "DEF" };

/** How many players are listed at most. */
const MOST_CARDS = 300;

const ALL_PLAYERS = "all";

/** Where the horizon drops to for the floor's search and filters (its share of the room's height): from tablet width up, and on a phone. */
const WIDE_FLOOR_SHARE = 0.64;
const PHONE_FLOOR_SHARE = 0.6;

/** How a column's values sort in its list on the floor: positions in their order, numbers most first, else A to Z — blanks last. */
function optionSort(key: string, numeric: boolean) {
  return (a: string, b: string) => {
    const [ae, be] = [a === BLANK || a === "–", b === BLANK || b === "–"];
    if (ae || be) return ae === be ? a.localeCompare(b) : ae ? 1 : -1;
    if (key === "pos") return positionSort(a, b);
    if (numeric) return parseFloat(b.replace(/[^\d.-]/g, "")) - parseFloat(a.replace(/[^\d.-]/g, ""));
    return a.localeCompare(b);
  };
}

/** How many players each of a league's lists shows at most. */
const MOST_ASSETS = 15;

/**
 * Who to think about buying and selling in one of your leagues: to buy, the players you've marked to (on other teams
 * there), then its young stars and breakout candidates; to sell, the players on your team you've marked to, then
 * those aging out, falling in value or losing their role (see trade-monitor.ts) — each list through the filters
 * (`passes`), in order of the stat being looked at, where there's one.
 */
function LeagueAssets({
  leagueId,
  userId,
  passes,
  sortOf,
  statOf,
  onOpen,
}: {
  leagueId: string;
  userId: string | null;
  passes: (p: MonitorPlayer) => boolean;
  /** The stat being sorted by, for each — null with none. */
  sortOf: ((playerId: string) => number | null) | null;
  statOf: (playerId: string) => string | null;
  onOpen: (p: MonitorPlayer, numbers: { valueRank: number | null; dynasty: boolean }, season: number, scoring?: Record<string, number>) => void;
}) {
  const monitor = useTradeMonitor(leagueId, userId);
  const marks = usePlayerMarks();
  if (monitor === undefined) return <p className="py-6 text-center text-sm text-ink-secondary">Reading the league…</p>;
  if (monitor === null) return <p className="py-6 text-center text-sm text-ink-secondary">Couldn&rsquo;t load this league from Sleeper.</p>;
  const mine = monitor.teams.find((t) => t.mine);
  const ownerOf = new Map(monitor.teams.flatMap((t) => t.players.map((id) => [id, t] as const)));
  const standingOf = new Map(monitor.picture.map((s) => [s.rosterId, s]));
  const marked: Reason = { text: "You marked him", weight: 0 };
  type Listed = { player: MonitorPlayer; reasons: Reason[]; rosterId: number | null };
  const list = (entries: Listed[]) => {
    const seen = new Set<string>();
    const out = entries.filter((e) => (seen.has(e.player.id) ? false : (seen.add(e.player.id), passes(e.player))));
    if (sortOf) out.sort((a, b) => (sortOf(b.player.id) ?? -Infinity) - (sortOf(a.player.id) ?? -Infinity));
    return out.slice(0, MOST_ASSETS);
  };
  const markedFor = (mark: PlayerMark, onMine: boolean): Listed[] =>
    Object.entries(marks).flatMap(([id, m]) => {
      const player = monitor.players.get(id);
      const owner = ownerOf.get(id);
      if (m !== mark || !player || !owner || owner.mine !== onMine) return [];
      return [{ player, reasons: [marked], rosterId: owner.rosterId }];
    });
  const buy = list([
    ...markedFor("buy", false),
    ...monitor.stars.map((t) => ({ player: t.player, reasons: t.reasons, rosterId: t.rosterId })),
    ...monitor.breakouts.map((t) => ({ player: t.player, reasons: t.reasons, rosterId: t.rosterId })),
  ]);
  const sell = list([...markedFor("sell", true), ...monitor.sell.map((c) => ({ player: c.player, reasons: c.reasons, rosterId: mine?.rosterId ?? null }))]);
  const open = (p: MonitorPlayer) => onOpen(p, { valueRank: p.valueRank, dynasty: monitor.dynasty }, Number(monitor.season), monitor.scoring);
  const rows = (entries: Listed[], owners: boolean) => (
    <ul>
      {entries.map((e) => {
        const team = e.rosterId != null ? monitor.teams.find((t) => t.rosterId === e.rosterId) : undefined;
        return (
          <AssetRow
            key={e.player.id}
            player={e.player}
            reasons={e.reasons}
            onOpen={open}
            owner={owners && team ? { name: team.name, standing: standingOf.get(team.rosterId) } : undefined}
            stat={statOf(e.player.id)}
          />
        );
      })}
    </ul>
  );
  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col">
        <SectionTitle title="Buy" aside={`On other teams in ${monitor.leagueName}`} />
        {buy.length > 0 ? rows(buy, true) : <p className="py-4 text-center text-sm text-ink-secondary">Nobody to go after here right now — mark players you&rsquo;re interested in from their cards.</p>}
      </section>
      <section className="flex flex-col">
        <SectionTitle title="Sell" aside={monitor.dynasty ? "Your team" : "Your team · redraft"} />
        {sell.length > 0 ? rows(sell, false) : <p className="py-4 text-center text-sm text-ink-secondary">Nobody on your team to move right now — mark players you&rsquo;re looking to get rid of from their cards.</p>}
      </section>
    </div>
  );
}

/**
 * The values, in a room as the League Room is: the page itself never scrolls; the players stand on the back wall in a
 * table, its column titles at the top, scrolling on its own and reflected in the floor in front of it — or, for one of
 * your leagues (All players and the leagues picked in the page header), who to think about buying and selling there
 * (see LeagueAssets). And what they're searched and filtered by stands on the floor (see ValuesFloor): a column's
 * title tapped picks it, its sorting and its values to show or hide out on the floor (tapped again, it sorts).
 */
export default function ValuesPage() {
  const { config } = useConfig();
  const desktop = useWideRoom();
  // How the page was left, kept as it's changed and synced with the account, signed in (see ValuesView): the scoring;
  // each column's values hidden, and each number column's range (by the column's key: see columnFilter); what's
  // searched for; the table sorted by a stat, or by one of the player's own columns (rank, position, name, team) —
  // or, with neither, by value — and which way; and every player, or one of your leagues (by league id).
  const { listType, leagueFormat, tep, hidden, ranges, query, sortBy, order, pickedId, weeks } = useValuesView();
  const [setListType, setLeagueFormat, setTep, setHidden, setRanges, setQuery, setSortBy, setOrder, setPickedId, setWeeks] = useMemo(
    () =>
      [
        valuesViewSetter("listType"),
        valuesViewSetter("leagueFormat"),
        valuesViewSetter("tep"),
        valuesViewSetter("hidden"),
        valuesViewSetter("ranges"),
        valuesViewSetter("query"),
        valuesViewSetter("sortBy"),
        valuesViewSetter("order"),
        valuesViewSetter("pickedId"),
        valuesViewSetter("weeks"),
      ] as const,
    []
  );
  // The column picked in the table's head, its sorting and filtering out on the floor.
  const [pickedColumn, setPickedColumn] = useState<string | null>(null);
  // The filters picked lit in the neon's colors, for a Commish Pro member (see useProMember); else the tag's.
  const lit = useProMember() ? "neon" : "primary";
  const marks = usePlayerMarks();

  const leagueIds = useMemo(() => visibleLeagues(config.leagues).map((l) => l.leagueId), [config.leagues]);
  const myLeagues = useMyLeagues(leagueIds, config.sleeperUserId);

  const fullList = listType === "dynasty" ? snapshot.dynasty : snapshot.fantasy;

  const availablePositions = useMemo(
    () => Array.from(new Set(fullList.map((p) => p.position))).sort(positionSort),
    [fullList]
  );

  // Sleeper's ids for KTC's names, for their photos.
  const [idIndex, setIdIndex] = useState<Map<string, string>>(() => new Map());
  useEffect(() => {
    let cancelled = false;
    void loadPlayerIdIndex().then((idx) => {
      if (!cancelled) setIdIndex(idx);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const idOf = (player: PlayerValue) => idIndex.get(`${SLEEPER_POSITION[player.position] ?? player.position}-${normalizeName(player.name)}`) ?? null;

  // Every player's season so far, for the stat filters — fetched once they're on the page.
  const [seasonStats, setSeasonStats] = useState<SeasonStats | null | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    void loadSeasonStats().then((s) => {
      if (!cancelled) setSeasonStats(s);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  // The weeks the stats are over: the whole season, or a span of it — each week's stats fetched once one's picked,
  // and summed over it.
  const throughWeek = seasonStats?.throughWeek ?? null;
  const span = weekRange(weeks, throughWeek);
  const spanned = span !== null;
  const [weekly, setWeekly] = useState<WeeklyStats | null | undefined>(undefined);
  useEffect(() => {
    if (!spanned) return;
    let cancelled = false;
    void loadWeeklyStats().then((w) => {
      if (!cancelled) setWeekly(w);
    });
    return () => {
      cancelled = true;
    };
  }, [spanned]);
  const spanFrom = span?.from ?? null;
  const spanTo = span?.to ?? null;
  const stats = useMemo(
    () => (spanFrom !== null && spanTo !== null && weekly ? statsForWeeks(weekly, spanFrom, spanTo) : seasonStats),
    [spanFrom, spanTo, weekly, seasonStats]
  );
  // (The stats offered are the season's: a span of weeks has the same ones.)
  const metrics = useMemo(() => (seasonStats ? offeredMetrics(seasonStats) : []), [seasonStats]);
  const metricOf = (id: string) => metrics.find((m) => m.id === id);
  const sortMetric = sortBy ? (metricOf(sortBy) ?? null) : null;
  // The stat a league's lists show: the one sorted by, else the first one kept to a range.
  const rangedMetric = Object.keys(ranges).map(metricOf).find(Boolean) ?? null;
  const shownMetric = sortMetric ?? rangedMetric;
  const totalsOf = (playerId: string | null) => (playerId ? stats?.byPlayer.get(playerId) : undefined);
  const statValue = (metric: StatMetric | null, playerId: string | null) => {
    const t = totalsOf(playerId);
    return metric && t ? metric.of(t) : null;
  };
  const statOf = (playerId: string | null) => {
    const v = statValue(shownMetric, playerId);
    return shownMetric && v !== null ? `${formatStat(shownMetric, v)} ${shownMetric.short}` : null;
  };
  // Whether a player's through a column's filter: his entry in it not hidden, and his number in its range.
  // (`rangeOnly`: just its range — for its own list of values, which lists those it's hiding too.)
  const passesColumn = (key: string, cell: FilterCell, rangeOnly = false) => {
    const f = columnFilter(key, metrics);
    if (!f) return true;
    const off = hidden[key];
    if (!rangeOnly && off?.length && f.entry && off.includes(f.entry(cell))) return false;
    const r = ranges[key];
    if (r && f.number && (r.min !== null || r.max !== null)) {
      const v = f.number(cell);
      if (v === null || (r.min !== null && v < r.min) || (r.max !== null && v > r.max)) return false;
    }
    return true;
  };
  const filterKeys = [...new Set([...Object.keys(hidden), ...Object.keys(ranges)])];
  // Every player searched for, graded, and as each column's filter sees him.
  const graded = useMemo(() => {
    const q = query.trim().toLowerCase();
    return fullList
      .filter((p) => !q || p.name.toLowerCase().includes(q))
      .map((player) => {
        const grade = valueGrade(valueFor(player, leagueFormat, tep));
        return { player, grade, cell: { player, grade, totals: totalsOf(idOf(player)) } as FilterCell };
      });
    // (The stat helpers are the stats': listed above.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullList, query, leagueFormat, tep, idIndex, stats]);
  const rows = useMemo(
    () =>
      graded
        .filter((g) => filterKeys.every((k) => passesColumn(k, g.cell)))
        // Ranked by the grade's decimals too, so players tied on the whole grade keep KTC's order.
        .sort((a, b) => b.grade - a.grade)
        .map((g, i) => ({ player: g.player, grade: g.grade, rank: i + 1 })),
    // (The filters' helpers: listed above.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [graded, hidden, ranges, metrics]
  );

  // Each player's rank at his position by value, as the cards are valued (for his player card).
  const positionRanks = useMemo(() => {
    const ranks = new Map<PlayerValue, number>();
    const counts = new Map<string, number>();
    [...fullList]
      .sort((a, b) => valueFor(b, leagueFormat, tep) - valueFor(a, leagueFormat, tep))
      .forEach((p) => {
        const n = (counts.get(p.position) ?? 0) + 1;
        counts.set(p.position, n);
        ranks.set(p, n);
      });
    return ranks;
  }, [fullList, leagueFormat, tep]);

  // The table's order: by the stat or player column picked, either way — by value (most first) to start.
  const tableSort: TableSort = { key: sortBy ?? order.key ?? "value", asc: order.asc };
  const sortTable = (key: string) => {
    const asc = key === tableSort.key ? !tableSort.asc : sortsUp(key);
    const metric = metrics.some((m) => m.id === key);
    setSortBy(metric ? key : null);
    setOrder({ key: metric || key === "value" ? null : key, asc });
  };
  // Sorted from the floor: the column, one way or the other.
  const sortTo = (key: string, asc: boolean) => {
    const metric = metrics.some((m) => m.id === key);
    setSortBy(metric ? key : null);
    setOrder({ key: metric || key === "value" ? null : key, asc });
  };
  // A column's title tapped: picked — tapped again once it is, sorted.
  const pickColumn = (key: string) => (key === pickedColumn ? sortTable(key) : setPickedColumn(key));
  const sorted = useMemo(() => {
    const list = [...rows];
    const dir = tableSort.asc ? 1 : -1;
    const { key } = tableSort;
    if (sortMetric) {
      // A stat: those without any of it — or whose position it isn't one for (a receiver's few carries don't rank
      // him on yards a carry) — last, whichever way.
      const of = (p: PlayerValue) => (statAppliesTo(sortMetric.id, p.position) ? statValue(sortMetric, idOf(p)) : null);
      return list.sort((a, b) => {
        const [x, y] = [of(a.player), of(b.player)];
        if (x === null || y === null) return x === null ? (y === null ? 0 : 1) : -1;
        return (x - y) * dir;
      });
    }
    const positions = ["QB", "RB", "WR", "TE"];
    const posOf = (p: PlayerValue) => (positions.includes(p.position) ? positions.indexOf(p.position) : positions.length);
    const by: Record<string, (a: (typeof list)[number], b: (typeof list)[number]) => number> = {
      rank: (a, b) => a.rank - b.rank,
      value: (a, b) => a.grade - b.grade,
      pos: (a, b) => posOf(a.player) - posOf(b.player) || a.player.position.localeCompare(b.player.position) || (positionRanks.get(a.player) ?? 0) - (positionRanks.get(b.player) ?? 0),
      name: (a, b) => a.player.name.localeCompare(b.player.name),
    };
    if (key === "team") {
      // A free agent's (or a pick's) none, last whichever way.
      return list.sort((a, b) => {
        const [x, y] = [teamOf(a.player), teamOf(b.player)];
        if (!x || !y) return !x ? (!y ? a.rank - b.rank : 1) : -1;
        return x.localeCompare(y) * dir || a.rank - b.rank;
      });
    }
    return list.sort((a, b) => (by[key] ?? by.value)(a, b) * dir || a.rank - b.rank);
    // (The stat helpers are the filters' and stats': listed above.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, sortBy, order, positionRanks, stats, idIndex]);

  // The NFL's season now, which a player's card counts his career through.
  const [season, setSeason] = useState(() => new Date().getFullYear());
  useEffect(() => {
    let cancelled = false;
    void getNFLState().then((state) => {
      const year = Number(state?.season);
      if (!cancelled && year) setSeason(year);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  // The player whose card is up (see WallRoom's card), as the League Room's.
  const [card, setCard] = useState<RoomCard | null>(null);
  const openCard = (row: Row, playerId: string) => {
    const p = row.player;
    const position = SLEEPER_POSITION[p.position] ?? p.position;
    setCard({
      player: { playerId, name: p.name, position, team: teamOf(p) },
      numbers: { valueRank: positionRanks.get(p) ?? null, dynasty: listType === "dynasty", seasonRank: null, ppg: null, opponent: null, bye: false, defenseRank: null },
      season,
      // Opened on his value over time, in the values shown.
      startOn: "value",
      valueFormat: leagueFormat === "oneQB" ? "oneQB" : "superflex",
    });
  };
  const openAsset = (p: MonitorPlayer, numbers: { valueRank: number | null; dynasty: boolean }, leagueSeason: number, scoring?: Record<string, number>) =>
    setCard({
      player: { playerId: p.id, name: p.name, position: p.position, team: p.team },
      numbers: { ...numbers, seasonRank: null, ppg: null, opponent: null, bye: false, defenseRank: null },
      season: leagueSeason || season,
      scoring,
    });

  const hasData = snapshot.updatedAt !== null;
  const picked = myLeagues?.find((l) => l.leagueId === pickedId) ?? null;

  // All players and each of your leagues, to pick from: from laptop width up, a dropdown at the top of the left column.
  const roomLeagues = [{ leagueId: ALL_PLAYERS, name: "All players", logo: null }, ...(myLeagues ?? []).map((l) => ({ leagueId: l.leagueId, name: l.leagueName, logo: l.logo }))];

  // A column's values hidden or shown again, every one shown, or every one listed hidden; its range set.
  const toggleEntry = (key: string, value: string) =>
    setHidden((prev) => {
      const was = prev[key] ?? [];
      const next = was.includes(value) ? was.filter((v) => v !== value) : [...was, value];
      const { [key]: _gone, ...rest } = prev;
      void _gone;
      return next.length ? { ...rest, [key]: next } : rest;
    });
  const showAll = (key: string) =>
    setHidden((prev) => {
      const { [key]: _gone, ...rest } = prev;
      void _gone;
      return rest;
    });
  const setRange = (key: string, range: FloorRange) =>
    setRanges((prev) => {
      const { [key]: _gone, ...rest } = prev;
      void _gone;
      return range.min === null && range.max === null ? rest : { ...rest, [key]: range };
    });

  // The column picked, as the floor lays it out: for a league's lists (no table, so no column), its positions.
  const floorKey = picked ? "pos" : pickedColumn;
  const floorFilter = floorKey ? columnFilter(floorKey, metrics) : null;
  const floorColumn: FloorColumn | null =
    floorKey && floorFilter
      ? (() => {
          // Its values: those of the players every other filter (and its own range) lets through, and any it's
          // hiding, as a spreadsheet's filter lists them; a league's, every position there is.
          const values = picked
            ? availablePositions
            : floorFilter.entry
              ? [
                  ...new Set([
                    ...graded.filter((g) => filterKeys.every((k) => passesColumn(k, g.cell, k === floorKey))).map((g) => floorFilter.entry!(g.cell)),
                    ...(hidden[floorKey] ?? []),
                  ]),
                ].sort(optionSort(floorKey, !!floorFilter.number))
              : null;
          const off = hidden[floorKey] ?? [];
          const sortedHere = !picked && tableSort.key === floorKey ? (tableSort.asc ? "up" : "down") : null;
          return {
            key: floorKey,
            // (On a phone, a stat by its short name.)
            label: desktop ? floorFilter.label : (metricOf(floorKey)?.short ?? floorFilter.label),
            up: floorFilter.up,
            down: floorFilter.down,
            sorted: sortedHere,
            onSort: picked ? undefined : (up: boolean) => sortTo(floorKey, up),
            options: values?.map((value) => ({ value, shown: !off.includes(value) })),
            onToggle: (value: string) => toggleEntry(floorKey, value),
            onAll: () => showAll(floorKey),
            onNone: () => setHidden((prev) => ({ ...prev, [floorKey]: values ?? [] })),
            range: floorFilter.number && !picked ? (ranges[floorKey] ?? { min: null, max: null }) : undefined,
            onRange: floorFilter.number && !picked ? (range: FloorRange) => setRange(floorKey, range) : undefined,
            percent: floorFilter.percent,
          };
        })()
      : null;
  // What's filtered on, each to take off from the floor — the weeks the stats are over first, where they aren't the season's.
  const filtersOn: FloorFilterOn[] = [
    ...(span
      ? [
          {
            key: "weeks",
            label: weekly === null ? `${weekSpanLabel(weeks, throughWeek)}: not ready yet` : weekSpanLabel(weeks, throughWeek),
            onClear: () => setWeeks("season"),
          },
        ]
      : []),
    ...Object.entries(hidden).map(([key, off]) => ({
      key: `hide-${key}`,
      label: `${columnFilter(key, metrics)?.label ?? key}: ${off.length} hidden`,
      onClear: () => showAll(key),
    })),
    ...Object.entries(ranges).map(([key, r]) => {
      const name = metricOf(key)?.short ?? columnFilter(key, metrics)?.label ?? key;
      const range = r.min !== null && r.max !== null ? `${r.min}–${r.max}` : r.min !== null ? `≥ ${r.min}` : `≤ ${r.max}`;
      return { key: `range-${key}`, label: `${name} ${range}`, onClear: () => setRange(key, { min: null, max: null }) };
    }),
  ];

  // A league's players through the same filters: the search, the positions and the stats.
  const passesAsset = (p: MonitorPlayer) => {
    const q = query.trim().toLowerCase();
    if (q && !p.name.toLowerCase().includes(q)) return false;
    const cell = { player: { name: p.name, position: p.position }, grade: 0, totals: totalsOf(p.id) } as unknown as FilterCell;
    return filterKeys.filter((k) => k === "pos" || metricOf(k)).every((k) => passesColumn(k, cell));
  };
  // Every player as a row of the table (its head, with what they're valued as and how many, staying put over it —
  // see tableHead), or who to buy and sell in a league.
  const tableScroll = useTableScroll();
  const tableShown = !picked && hasData;
  const tableHead = tableShown ? <ValueTableHead metrics={metrics} sort={tableSort} wide={desktop} picked={pickedColumn} onPick={pickColumn} scroll={tableScroll.head} /> : null;
  const main = picked ? (
    <LeagueAssets
      key={picked.leagueId}
      leagueId={picked.leagueId}
      userId={config.sleeperUserId}
      passes={passesAsset}
      sortOf={sortMetric ? (id) => statValue(sortMetric, id) : null}
      statOf={statOf}
      onOpen={openAsset}
    />
  ) : !hasData ? (
    <Card className="p-8 text-center text-sm text-ink-secondary">Values haven&rsquo;t been fetched yet.</Card>
  ) : (
    <div className="flex flex-col gap-2">
      <ValueTableBody
        rows={sorted.slice(0, MOST_CARDS).map((row) => ({ ...row, positionRank: positionRanks.get(row.player) ?? null }))}
        idOf={idOf}
        onOpen={openCard}
        metrics={metrics}
        totalsOf={totalsOf}
        sort={tableSort}
        wide={desktop}
        picked={pickedColumn}
        marks={marks}
        scroll={tableScroll.body}
      />
      {rows.length > MOST_CARDS ? <p className="mt-1 text-xs text-ink-muted">Top {MOST_CARDS} of {rows.length}</p> : null}
    </div>
  );
  return (
    <>
      <WallRoom
        title="Values"
        card={card}
        onCloseCard={() => setCard(null)}
        floorShare={desktop ? WIDE_FLOOR_SHARE : PHONE_FLOOR_SHARE}
        floor={(room) => (
          <ValuesFloor
            room={room}
            wide={desktop}
            query={query}
            onQuery={setQuery}
            league={
              picked
                ? null
                : {
                    dynasty: listType === "dynasty",
                    onDynasty: (on) => setListType(on ? "dynasty" : "fantasy"),
                    superflex: leagueFormat === "superflex",
                    onSuperflex: (on) => setLeagueFormat(on ? "superflex" : "oneQB"),
                    tep: tep === "tep",
                    onTep: (on) => setTep(on ? "tep" : "standard"),
                    neon: lit === "neon",
                  }
            }
            weeks={throughWeek ? { span: span ? weeks : "season", throughWeek, onSpan: setWeeks } : null}
            column={floorColumn}
            onClose={picked ? undefined : () => setPickedColumn(null)}
            filters={filtersOn}
          />
        )}
      >
        {/* The players across the back wall, the table's column titles staying put at its top. */}
        <RoomColumn label={picked ? `${picked.leagueName}: who to buy and sell` : "Players"} className="flex-1" stage head={tableHead}>
          {main}
        </RoomColumn>
      </WallRoom>
      {/* All players and each of your leagues switched in the page header, as the League Room's leagues are — from
          tablet width up in its middle, the week over by your record. */}
      <HeaderLeagueSwitcher leagues={roomLeagues} selectedId={picked?.leagueId ?? ALL_PLAYERS} onSelect={setPickedId} center={desktop} />
    </>
  );
}
