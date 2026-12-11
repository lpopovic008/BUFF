"use client";

import { createContext, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ResolvedMatchupGame, ResolvedSlot } from "@/hooks/useLeagueMatchupCarousel";
import { HeadToHeadBadge, PointsRankBadges, RecordText, StreakBadge, TeamNameLabel } from "@/components/DashboardMatchupCard";
import { AllTimeRecord, headToHeadAsItStands, headToHeadKey, useAllTimeHeadToHead } from "@/hooks/useAllTimeHeadToHead";
import { PendingMatchups } from "@/hooks/useAsItStands";
import { TeamStanding } from "@/lib/league-data";
import { MatchupRows } from "@/components/LeagueTicker";
import { PlayerHeadshot } from "@/components/PlayerHeadshot";
import { startMatchupDrag } from "@/lib/matchup-drag";
import { nflLogoUrl } from "@/lib/nfl-logos";
import { abbreviateFirstName, formatPoints } from "@/lib/format";
import { getHomeView, saveHomeView } from "@/lib/localStore";
import { ResolvedPlayer } from "@/lib/players";
import { LineupNumbers, PlayerCareer } from "@/components/PlayerCareer";
import type { CareerStage } from "@/components/FloorCareer";
import { Select } from "@/components/ui/Dropdown";

/**
 * How a starter's points read, by player id: "pre" before they've played (a dash), "good" on pace for
 * their projection (or, game over, beating it), "bad" behind it, null with nothing to measure against.
 */
export type LineTone = "pre" | "good" | "bad" | null;
const EMPTY_TONES = new Map<string, LineTone>();
const LineToneContext = createContext<Map<string, LineTone>>(EMPTY_TONES);

/**
 * What a starter's second line says, by player id: the team they're playing this week (null not known yet, or
 * on a bye), that defense's rank against their position (1 the fewest points allowed) and how many it allows as a
 * share of the way from the position's stingiest defense to its most generous (0 to 1), and their projected points.
 */
export interface LineNote {
  opponent: string | null;
  bye: boolean;
  rank: number | null;
  share: number | null;
  projected: number | null;
  /** His game so far this week in a few words (see statLine) — empty before his game starts, or with nothing to show. */
  stats: string;
}
const EMPTY_NOTES = new Map<string, LineNote>();
const LineNoteContext = createContext<Map<string, LineNote>>(EMPTY_NOTES);

/**
 * Where a player's career card comes up out of the floor (see PlayerCareer's `stage`) — the League Room's; null, over
 * the page.
 */
export const CareerStageContext = createContext<CareerStage | null>(null);

/** Opens a player's career card (see PlayerCareer), with what their lineup numbers mean — null where there's none to open. */
const PlayerCardContext = createContext<((player: ResolvedPlayer, numbers: LineupNumbers) => void) | null>(null);
/** Told on the window as a card's opened (by whichever MatchupProviders opened it), so any other one goes. */
const CARD_OPENED = "buff:player-card-opened";

/** A starter's photo or name, opening their career card when tapped — what their numbers in the lineup mean first. */
/** What a player's numbers in the lineup are (see PlayerCareer's LineupNumbers) — from inside MatchupProviders. */
export function useLineupNumbers(): (resolved: ResolvedSlot) => LineupNumbers {
  const notes = useContext(LineNoteContext);
  const dynasty = useContext(DynastyContext);
  return (resolved) => {
    const note = resolved.player ? notes.get(resolved.player.playerId) : undefined;
    return {
      valueRank: resolved.valueRank,
      dynasty,
      seasonRank: resolved.seasonRank,
      ppg: resolved.ppg,
      opponent: note?.opponent ?? null,
      bye: note?.bye ?? false,
      defenseRank: note?.rank ?? null,
      opponentColor: note?.share != null ? matchupColor(note.share) : undefined,
    };
  };
}

/** Each lineup player's note (opponent, bye, matchup, projection — see LineNote), by player id — from inside
 * MatchupProviders. */
export function useLineNoteOf(): (playerId: string) => LineNote | undefined {
  const notes = useContext(LineNoteContext);
  return (playerId) => notes.get(playerId);
}

function OpensCareer({ resolved, className = "", children }: { resolved: ResolvedSlot; className?: string; children: React.ReactNode }) {
  const open = useContext(PlayerCardContext);
  const numbersOf = useLineupNumbers();
  const player = resolved.player;
  if (!open || !player) return <>{children}</>;
  const numbers = numbersOf(resolved);
  return (
    <button type="button" onClick={() => open(player, numbers)} title={`${player.name}'s career`} className={`cursor-pointer text-inherit ${className}`}>
      {children}
    </button>
  );
}

// A defense's colors, toughest to easiest.
const MATCHUP_STOPS = ["var(--status-critical)", "var(--status-warning)", "var(--status-good)"];

/**
 * A defense as a color by how many points it allows — not its rank, so defenses that allow about as many look
 * alike and a gap between them shows: a straight gradient from red for the stingiest through yellow to green for
 * the most generous.
 */
function matchupColor(share: number): string {
  const span = Math.min(1, Math.max(0, share)) * (MATCHUP_STOPS.length - 1);
  const i = Math.min(MATCHUP_STOPS.length - 2, Math.floor(span));
  return `color-mix(in oklab, ${MATCHUP_STOPS[i + 1]} ${Math.round((span - i) * 100)}%, ${MATCHUP_STOPS[i]})`;
}

/**
 * A starter's points in the lineup: a dash before they've played; green on pace, red behind — their projection under
 * them, small. On the League page (`FullNamesContext`), as big as his name beside them.
 */
function SlotPoints({ resolved, align }: { resolved: ResolvedSlot; align: "left" | "right" }) {
  const full = useContext(FullNamesContext);
  const tone = useContext(LineToneContext).get(resolved.player?.playerId ?? "");
  const projected = useContext(LineNoteContext).get(resolved.player?.playerId ?? "")?.projected ?? null;
  const notYet = tone === "pre" && resolved.livePoints === 0;
  const color = tone === "good" ? "text-status-good" : tone === "bad" ? "text-status-critical" : "text-ink-secondary";
  return (
    <span className={`flex flex-col tabular-nums ${align === "right" ? "items-end" : "items-start"}`}>
      <span className={`${full ? NAME_TEXT_FULL : ROW_TEXT} font-bold leading-tight ${notYet ? "text-ink-muted" : color}`}>{notYet ? "–" : formatPoints(resolved.livePoints)}</span>
      <span className={`${NOTE_TEXT} text-ink-muted`} title="Projected">
        {projected !== null ? formatPoints(projected) : "\u00a0"}
      </span>
    </span>
  );
}

/** The team a starter's playing, colored by how that defense ranks against their position, the rank beside it — or BYE. */
function OpponentNote({ playerId }: { playerId: string }) {
  const note = useContext(LineNoteContext).get(playerId);
  if (note?.bye) return <span className="text-ink-muted">BYE</span>;
  if (!note?.opponent) return null;
  return (
    <span
      className="whitespace-nowrap font-semibold"
      style={note.share !== null ? { color: matchupColor(note.share) } : undefined}
      title={note.rank !== null ? `${note.opponent}'s defense: ${note.rank} against the position (1 allows the fewest points)` : undefined}
    >
      {note.opponent}
      {note.rank !== null ? ` (${note.rank})` : ""}
    </span>
  );
}

/** Whether the league's a dynasty league, for what the starters' value ranks are by. */
const DynastyContext = createContext(false);

/** Each team's live projected total, by roster (see liveProjection) — none until the projections load. */
const ProjectedContext = createContext<Map<number, number> | null>(null);

/** A team's projected total, small, on its name's line (over its score). */
function Projected({ rosterId, align }: { rosterId: number; align: "left" | "right" }) {
  const projected = useContext(ProjectedContext)?.get(rosterId);
  if (projected === undefined) return null;
  return (
    <span
      className={`shrink-0 text-[0.6875rem] font-normal tabular-nums opacity-70 ${align === "right" ? "text-right" : "text-left"}`}
      title="Projected: Sleeper's pregame projections, with each player's actual points once their game is over"
    >
      {formatPoints(projected)}
    </span>
  );
}

// Sleeper's own slot code — abbreviate the one that's spelled out.
function slotLabel(slot: string): string {
  return slot === "SUPER_FLEX" ? "SF" : slot;
}

// Fixed column widths so every row's headshot/name/points line up. On a
// phone this is only ~150px wide per side, so names go through
// abbreviateFirstName ("Josh Allen" -> "J. Allen") there, and from sm up the
// columns widen and show the full name. All rem, so it scales with the fluid
// root. Mirrored left-to-right for the "their" side, which reads
// right-to-left (points nearest the middle, headshot on the outside).
const MY_ROW_COLS = "grid-cols-[1.875rem_minmax(0,1fr)_1.75rem] sm:grid-cols-[2.125rem_minmax(0,1fr)_2.5rem]";
const THEIR_ROW_COLS = "grid-cols-[1.75rem_minmax(0,1fr)_1.875rem] sm:grid-cols-[2.5rem_minmax(0,1fr)_2.125rem]";
// On the League page (see FullNamesContext), the points column wide enough for "102.40" as big as the names.
const MY_ROW_COLS_FULL = "grid-cols-[1.875rem_minmax(0,1fr)_2.125rem] sm:grid-cols-[2.125rem_minmax(0,1fr)_2.875rem]";
const THEIR_ROW_COLS_FULL = "grid-cols-[2.125rem_minmax(0,1fr)_1.875rem] sm:grid-cols-[2.875rem_minmax(0,1fr)_2.125rem]";
// The middle column fits the widest slot label (FLEX) in bold, and no more; every slot box fills it.
const SLOT_COLS = "grid-cols-[1fr_1.5rem_1fr] sm:grid-cols-[1fr_1.8rem_1fr]";
const ROW_TEXT = "text-[0.6875rem] sm:text-[0.8125rem]";
// A starter's name written out in full (see FullNamesContext — the League page's lineups and bench): bigger than the
// row's text, so the name stands out from the numbers around it.
const NAME_TEXT_FULL = "text-[0.8125rem] sm:text-[0.9375rem]";
// A starter's second line, under their name and points: smaller, set tight, so the two lines take about the photo's height.
const NOTE_TEXT = "text-[0.5625rem] leading-none sm:text-[0.625rem] sm:leading-none";

/** Whether starters' names are written out in full on a phone too (see PlayerName). */
const FullNamesContext = createContext(false);

/** "J. Allen" on a phone, "Josh Allen" from sm up — or "Josh Allen" everywhere (`FullNamesContext`). */
function PlayerName({ name }: { name: string }) {
  const full = useContext(FullNamesContext);
  if (full) return <>{name}</>;
  return (
    <>
      <span className="sm:hidden">{abbreviateFirstName(name)}</span>
      <span className="hidden sm:inline">{name}</span>
    </>
  );
}

/**
 * A starter's photo, square (see PlayerHeadshot), bigger than their row — spilling into the gaps above and below it,
 * never making the row taller. A defense, its team's logo.
 */
function SlotPhoto({ player }: { player: ResolvedPlayer }) {
  const sizeClass = "h-[1.875rem] w-[1.875rem] sm:h-[2.125rem] sm:w-[2.125rem]";
  if (player.position === "DEF") {
    const team = player.team ?? player.playerId;
    return (
      <span className="-my-1 flex justify-center">
        <span className={`relative shrink-0 ${sizeClass}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={nflLogoUrl(team)} alt="" loading="lazy" className="absolute inset-[10%] h-[80%] w-[80%] object-contain" />
        </span>
      </span>
    );
  }
  return (
    <span className="-my-1 flex justify-center">
      <PlayerHeadshot playerId={player.playerId} sizeClass={sizeClass} square domed />
    </span>
  );
}

/**
 * The player's name, and under it, from the outside in, each in a column lined up with every other row's: their rank at their position by KTC value (dynasty in
 * a dynasty league, redraft otherwise), by this season's points, their points a game this season, and who
 * they're playing (see OpponentNote).
 */
function RankedName({ resolved, align }: { resolved: ResolvedSlot; align: "left" | "right" }) {
  const { player, valueRank, seasonRank, ppg } = resolved;
  // Written out in full (the League page), a little bigger on a phone too (his game's stats a row of their own, under
  // all this: see SlotStats).
  const full = useContext(FullNamesContext);
  const nameText = full ? NAME_TEXT_FULL : ROW_TEXT;
  // Each in a column of its own width, kept even when it's empty, so every row's line up — the numbers centered in
  // the column.
  const pieces = [
    <span key="value" className="w-[3ch] shrink-0 text-center text-accent" title={valueRank ? `${player!.position}${valueRank} by trade value` : undefined}>
      {valueRank ?? ""}
    </span>,
    <span key="season" className="w-[3ch] shrink-0 text-center text-accent-2" title={seasonRank ? `${player!.position}${seasonRank} by points this season` : undefined}>
      {seasonRank ?? ""}
    </span>,
    <span key="ppg" className="w-[4ch] shrink-0 text-center text-ink-muted" title={ppg !== null ? "Points per game this season" : undefined}>
      {ppg !== null ? ppg.toFixed(1) : ""}
    </span>,
    <OpponentNote key="opponent" playerId={player!.playerId} />,
  ];
  return (
    <span className={`flex min-w-0 flex-col ${align === "right" ? "items-end" : "items-start"}`}>
      <OpensCareer resolved={resolved} className={`block max-w-full truncate ${nameText} font-bold leading-tight text-ink-primary hover:underline ${align === "right" ? "text-right" : "text-left"}`}>
        <PlayerName name={player!.name} />
      </OpensCareer>
      {/* Kept a line tall even with nothing on it. */}
      <span className={`flex min-h-[1em] max-w-full gap-1 overflow-hidden whitespace-nowrap font-semibold tabular-nums ${NOTE_TEXT}`}>
        {align === "right" ? pieces.reverse() : pieces}
      </span>
    </span>
  );
}

/**
 * A starter's game this week in a few words (see statLine), on the League page (`FullNamesContext`): a third row of
 * his, under his name and numbers, running on under his points and projection where it needs the room — kept a line
 * tall before his game, or with none, so rows don't jump. `className`: the columns it spans.
 */
function SlotStats({ resolved, align, className }: { resolved: ResolvedSlot; align: "left" | "right"; className: string }) {
  const full = useContext(FullNamesContext);
  const stats = useContext(LineNoteContext).get(resolved.player?.playerId ?? "")?.stats ?? "";
  if (!full) return null;
  return (
    <span
      className={`${className} block min-h-[1em] min-w-0 truncate whitespace-nowrap font-semibold tabular-nums text-ink-secondary ${NOTE_TEXT} ${align === "right" ? "text-right" : "text-left"}`}
      title={stats || undefined}
    >
      {stats}
    </span>
  );
}

function MySlotPlayer({ resolved }: { resolved: ResolvedSlot }) {
  const full = useContext(FullNamesContext);
  const cols = full ? MY_ROW_COLS_FULL : MY_ROW_COLS;
  if (!resolved.player) {
    return (
      <div className={`grid ${cols} items-center gap-0.5 sm:gap-1 ${full ? NAME_TEXT_FULL : ROW_TEXT} text-ink-muted`}>
        <span />
        <span>Empty</span>
        <span />
      </div>
    );
  }
  return (
    // (No gap between its rows: the stats under it sit as close as its name and numbers do — see SlotStats.)
    <div className={`grid ${cols} items-center gap-x-0.5 sm:gap-x-1`}>
      <OpensCareer resolved={resolved}>
        <SlotPhoto player={resolved.player} />
      </OpensCareer>
      <RankedName resolved={resolved} align="left" />
      <SlotPoints resolved={resolved} align="right" />
      <SlotStats resolved={resolved} align="left" className="col-span-2 col-start-2" />
    </div>
  );
}

function TheirSlotPlayer({ resolved }: { resolved: ResolvedSlot }) {
  const full = useContext(FullNamesContext);
  const cols = full ? THEIR_ROW_COLS_FULL : THEIR_ROW_COLS;
  if (!resolved.player) {
    return (
      <div className={`grid ${cols} items-center gap-0.5 sm:gap-1 ${full ? NAME_TEXT_FULL : ROW_TEXT} text-ink-muted`}>
        <span />
        <span className="text-right">Empty</span>
        <span />
      </div>
    );
  }
  return (
    // (No gap between its rows: the stats under it sit as close as its name and numbers do — see SlotStats.)
    <div className={`grid ${cols} items-center gap-x-0.5 sm:gap-x-1`}>
      <SlotPoints resolved={resolved} align="left" />
      <RankedName resolved={resolved} align="right" />
      <OpensCareer resolved={resolved}>
        <SlotPhoto player={resolved.player} />
      </OpensCareer>
      <SlotStats resolved={resolved} align="right" className="col-span-2 col-start-1" />
    </div>
  );
}

/** A player laid out as the right-hand side's starters are — points, then his name and numbers, his photo at the right
 * edge — for a list beside the lineups (the bench's, see RoomBench). From inside MatchupProviders. */
export function LineupPlayerRow({ resolved }: { resolved: ResolvedSlot }) {
  return <TheirSlotPlayer resolved={resolved} />;
}

function SlotRow({ slot, my, their }: { slot: string; my: ResolvedSlot; their: ResolvedSlot | undefined }) {
  return (
    <div data-lineup-row className={`grid ${SLOT_COLS} items-center gap-1 sm:gap-2`}>
      <MySlotPlayer resolved={my} />
      {/* Every box the same width — the column's, which fits FLEX and no more. Outlined in its own text color, every slot alike. */}
      <span className="justify-self-stretch border border-current py-px text-center text-[0.625rem] font-bold uppercase leading-tight text-ink-primary sm:text-[0.6875rem]">
        {slotLabel(slot)}
      </span>
      {their ? <TheirSlotPlayer resolved={their} /> : <div />}
    </div>
  );
}

type MatchupTeam = ResolvedMatchupGame["teams"][number];

/** Every position the league's lineups can start — the bench's columns. */
const NO_POSITIONS: string[] = [];
const PositionsContext = createContext<string[]>(NO_POSITIONS);

/**
 * The bench's sorts: each a label and how to order two players (best first), given their second line's note.
 * Players with nothing to sort by go last.
 */
const BENCH_SORTS: { id: string; label: (dynasty: boolean) => string; key: (s: ResolvedSlot, note: LineNote | undefined) => number | null }[] = [
  { id: "projected", label: () => "Projected", key: (_, note) => note?.projected ?? null },
  // Easiest first: the defense allowing the position the most.
  { id: "matchup", label: () => "Matchup", key: (_, note) => note?.share ?? null },
  { id: "ppg", label: () => "Points per game", key: (s) => s.ppg },
  { id: "points", label: () => "Points", key: (s) => s.livePoints },
  { id: "season", label: () => "Season rank", key: (s) => (s.seasonRank === null ? null : -s.seasonRank) },
  { id: "value", label: (dynasty) => `${dynasty ? "Dynasty" : "Redraft"} rank`, key: (s) => (s.valueRank === null ? null : -s.valueRank) },
];

/** The fewest bench players a row fits across, and the narrowest one can be (rem) for its numbers to show whole — as many fit as can. */
const BENCH_FIT = { phone: { least: 2, min: 9 }, wide: { least: 2, min: 12.5 } };

/**
 * Your bench, under your lineup: a row for each position the league can start (and any other a bench player
 * plays), its players side by side to swipe through, sorted as picked (most projected first unless another's
 * chosen), each laid out as a starter is, every number alike. Every player in a row shows whole: two across on a
 * phone, three or as many more as fit wider.
 */
export function Bench({ bench }: { bench: ResolvedSlot[] }) {
  const leaguePositions = useContext(PositionsContext);
  const notes = useContext(LineNoteContext);
  const dynasty = useContext(DynastyContext);
  const [sortId, setSortId] = useState(() => getHomeView().benchSort ?? "projected");
  const sort = BENCH_SORTS.find((s) => s.id === sortId) ?? BENCH_SORTS[0];
  // Each player's width, so a whole number of them fill the row exactly — measured off the first row.
  const stripRef = useRef<HTMLDivElement>(null);
  const [cardWidth, setCardWidth] = useState<number | null>(null);
  const hasBench = bench.length > 0;
  useEffect(() => {
    const el = stripRef.current;
    if (!el) return;
    const fit = () => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
      const { least, min } = window.matchMedia("(min-width: 640px)").matches ? BENCH_FIT.wide : BENCH_FIT.phone;
      const n = Math.max(least, Math.floor((el.clientWidth + gap) / (min * rem + gap)));
      setCardWidth(Math.floor((el.clientWidth - (n - 1) * gap) / n));
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasBench]);
  if (!hasBench) return null;
  const positions = [...new Set([...leaguePositions, ...bench.map((s) => s.player!.position)])];
  const keyOf = (s: ResolvedSlot) => sort.key(s, notes.get(s.player!.playerId)) ?? -Infinity;
  const pick = (id: string) => {
    setSortId(id);
    saveHomeView({ benchSort: id });
  };
  return (
    <div className="flex flex-col gap-2.5 border-t border-border pt-2.5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[0.625rem] font-bold uppercase tracking-wide text-ink-muted sm:text-[0.6875rem]">Bench</p>
        <span className="flex items-center gap-1 text-[0.625rem] font-bold uppercase tracking-wide text-ink-muted sm:text-[0.6875rem]">
          Sort
          <Select
            aria-label="Sort the bench"
            value={sort.id}
            onChange={pick}
            options={BENCH_SORTS.map((s) => ({ value: s.id, label: s.label(dynasty) }))}
            align="end"
            className="border border-ink-primary bg-page px-1 py-px font-bold uppercase text-ink-primary"
          />
        </span>
      </div>
      {positions.map((position, row) => {
        const players = bench.filter((s) => s.player!.position === position).sort((a, b) => keyOf(b) - keyOf(a));
        return (
          // On a phone the position sits over its row, so two players fit across whole; wider, beside it.
          <div key={position} className="flex flex-col gap-1 sm:grid sm:grid-cols-[1.8rem_minmax(0,1fr)] sm:items-center sm:gap-4">
            <span className="w-[1.5rem] border border-current py-px text-center text-[0.625rem] font-bold uppercase leading-tight text-ink-primary sm:w-auto sm:text-[0.6875rem]">
              {position}
            </span>
            {/* Room above and below for the photos, which spill past their rows; no scrollbar, it's swiped — the
                last player snapping to the end, so the row swipes all the way to them. */}
            <div
              ref={row === 0 ? stripRef : undefined}
              className="-my-1 flex snap-x snap-mandatory gap-2 overflow-x-auto py-1 [scrollbar-width:none] sm:gap-4 [&::-webkit-scrollbar]:hidden"
            >
              {players.length === 0 ? <span className={`text-ink-muted ${ROW_TEXT}`}>–</span> : null}
              {players.map((s, i) => (
                <div
                  key={s.player!.playerId}
                  className={`shrink-0 ${i === players.length - 1 ? "snap-end" : "snap-start"} ${cardWidth === null ? "basis-1/2 sm:basis-1/3" : ""}`}
                  style={cardWidth === null ? undefined : { width: cardWidth }}
                >
                  <MySlotPlayer resolved={s} />
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * The matchup's header, laid on the lineup's own grid: each team's line
 * (rank, name, record, streak — the league boxes' format) over its score, and
 * each score sitting right over its column of player points, the all-time
 * head-to-head record at the outside edges with PF/PA ranks just inside —
 * all on one highlighted block, like a map tag.
 */
function MatchupHeader({
  leagueId,
  left,
  right,
  standings,
  headToHead,
}: {
  leagueId: string;
  left: MatchupTeam;
  right: MatchupTeam | undefined;
  standings: Map<number, TeamStanding>;
  /** Each side's all-time record against the other, by roster — absent until it's loaded. */
  headToHead: Map<number, AllTimeRecord> | null;
}) {
  const label = (t: MatchupTeam, align: "left" | "right") => (
    <TeamNameLabel
      name={t.teamName}
      standing={standings.get(t.rosterId) ?? {}}
      align={align}
      href={`/team?league=${leagueId}&roster=${t.rosterId}`}
      onTag
      stackOnPhone
    />
  );
  // The all-time head-to-head record at the outside edge, then PF/PA just inside it.
  const badges = (t: MatchupTeam, side: "left" | "right") => {
    const pf = <PointsRankBadges pointsRanks={standings.get(t.rosterId)?.pointsRanks} leagueSize={standings.size} onTag />;
    const rec = right ? headToHead?.get(t.rosterId) : undefined;
    const h2h = rec ? <HeadToHeadBadge wins={rec.wins} losses={rec.losses} onTag /> : null;
    return (
      <span className="flex items-baseline gap-1 lg:gap-2">
        {side === "left" ? h2h : pf}
        {side === "left" ? pf : h2h}
      </span>
    );
  };
  return (
    <div className="flex flex-col gap-1.5 bg-[var(--title-plate)] px-2 py-2 text-[var(--map-tag-ink)]">
      {/* Each name with its projected total right over the score, on a line that's there anyway: the name's
          own, or on a phone (where the name sits over its rank and record) the rank and record's. */}
      <div className={`grid ${SLOT_COLS} items-start gap-1 sm:gap-2`}>
        <div className="flex min-w-0 items-baseline-last justify-between gap-2 sm:items-baseline">
          <div className="min-w-0">{label(left, "left")}</div>
          <Projected rosterId={left.rosterId} align="right" />
        </div>
        <span />
        {right ? (
          <div className="flex min-w-0 items-baseline-last justify-between gap-2 sm:items-baseline">
            <Projected rosterId={right.rosterId} align="left" />
            <div className="min-w-0">{label(right, "right")}</div>
          </div>
        ) : (
          <div />
        )}
      </div>
      <div className={`grid ${SLOT_COLS} items-baseline gap-1 text-[0.9375rem] font-semibold tabular-nums sm:gap-2 sm:text-lg`}>
        <span className="flex items-baseline justify-between gap-1 lg:gap-2">
          {badges(left, "left")}
          {formatPoints(left.points)}
        </span>
        <span />
        {right ? (
          <span className="flex items-baseline justify-between gap-1 lg:gap-2">
            {formatPoints(right.points)}
            {badges(right, "right")}
          </span>
        ) : (
          <span />
        )}
      </div>
    </div>
  );
}

/**
 * The matchup's header outlined rather than lit (the League Room's): each team's rank and name on top, against its
 * edge, the all-time head-to-head (the left team's) between them in the middle; under each name, innermost, its score
 * over its projected total — right over its column of player points, as each starter's projection is under their
 * points — its PF over its PA against the header's edge, as far apart as the score and projection, and its record and
 * streak, as big as the score, beside them with a little room between.
 */
function OutlinedMatchupHeader({
  left,
  right,
  standings,
  headToHead,
}: {
  /** Taken as MatchupHeader's is, though its names lead nowhere. */
  leagueId: string;
  left: MatchupTeam;
  right: MatchupTeam | undefined;
  standings: Map<number, TeamStanding>;
  headToHead: Map<number, AllTimeRecord> | null;
}) {
  const rec = right ? headToHead?.get(left.rosterId) : undefined;
  // Its rank on the left of its name, whichever side it's on — clear of the head-to-head in the middle.
  const name = (t: MatchupTeam, side: "left" | "right") => {
    const rank = standings.get(t.rosterId)?.rank;
    return (
      // Against the header's edge (kept clear of the head-to-head in the middle).
      <span className={`flex min-w-0 items-baseline gap-1.5 ${side === "right" ? "justify-end pl-3" : "pr-3"}`}>
        {rank != null ? <span className="shrink-0 text-xs font-bold tabular-nums text-accent">{rank}</span> : null}
        {/* Just its name: not a way to its roster (that's to come elsewhere). */}
        <span className="min-w-0 truncate text-sm font-bold text-ink-primary sm:text-base">{t.teamName}</span>
      </span>
    );
  };
  const below = (t: MatchupTeam, side: "left" | "right") => {
    const { record, streak, pointsRanks } = standings.get(t.rosterId) ?? {};
    const l = side === "left";
    // Its PF over its PA against the header's edge, as far apart as its score and projection are.
    const ranks = (
      <span className="flex flex-col gap-1 leading-none [&>*]:leading-none">
        <PointsRankBadges pointsRanks={pointsRanks} leagueSize={standings.size} only="for" />
        <PointsRankBadges pointsRanks={pointsRanks} leagueSize={standings.size} only="against" />
      </span>
    );
    // Its score over its projection, innermost.
    const score = (
      <span className={`flex flex-col tabular-nums ${l ? "items-end" : "items-start"}`}>
        <span className="text-[0.9375rem] font-semibold leading-none text-ink-primary sm:text-lg sm:leading-none">{formatPoints(t.points)}</span>
        <span className="mt-0.5 flex min-h-[1.1em] leading-none [&>*]:leading-none">
          <Projected rosterId={t.rosterId} align={l ? "right" : "left"} />
        </span>
      </span>
    );
    // Its record and streak as big as its score, beside its PF and PA with a little room between.
    const standing = (
      <span className="flex items-center gap-1.5">
        {record ? (
          <span className="whitespace-nowrap text-[0.9375rem] font-bold tabular-nums text-ink-primary sm:text-lg">
            <RecordText wins={record.wins} losses={record.losses} ties={record.ties} />
          </span>
        ) : null}
        <StreakBadge streak={streak} large />
      </span>
    );
    return l ? (
      <div className="grid grid-cols-[auto_auto_minmax(0,1fr)_auto] items-center gap-x-2">
        {ranks}
        <span className="pl-4">{standing}</span>
        <span />
        {score}
      </div>
    ) : (
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-x-2">
        {score}
        <span />
        <span className="pr-4">{standing}</span>
        {ranks}
      </div>
    );
  };
  return (
    // (On a phone, set close: room on the back wall's kept for the lineups.)
    <div className="flex flex-col border border-ink-primary px-2 py-0.5 sm:py-1.5">
      <div className={`grid ${SLOT_COLS} items-baseline gap-1 max-sm:leading-tight sm:gap-2`}>
        {name(left, "left")}
        <span className="justify-self-center">{rec ? <HeadToHeadBadge wins={rec.wins} losses={rec.losses} className="text-xs sm:text-sm" /> : null}</span>
        {right ? name(right, "right") : <span />}
      </div>
      <div className={`grid ${SLOT_COLS} gap-1 max-sm:-mt-0.5 sm:gap-2`}>
        {below(left, "left")}
        <span />
        {right ? below(right, "right") : <div />}
      </div>
    </div>
  );
}

/** Every line of a matchup in brief (see BriefMatchupHeader), one size. */
const BRIEF_TEXT = "text-[0.6875rem] sm:text-xs";

/**
 * A matchup in brief, in two lines (the League Room's, with its write-ups up): each team's rank and name against its
 * edge, the all-time head-to-head in the middle; under each, its PF and PA side by side against the edge, its
 * projected total innermost, and its record and streak halfway between — all one size, in the full header's colors.
 */
function BriefMatchupHeader({
  left,
  right,
  standings,
  headToHead,
}: {
  left: MatchupTeam;
  right: MatchupTeam | undefined;
  standings: Map<number, TeamStanding>;
  headToHead: Map<number, AllTimeRecord> | null;
}) {
  const projected = useContext(ProjectedContext);
  const rec = right ? headToHead?.get(left.rosterId) : undefined;
  const name = (t: MatchupTeam, side: "left" | "right") => {
    const rank = standings.get(t.rosterId)?.rank;
    return (
      <span className={`flex min-w-0 items-baseline gap-1.5 ${side === "right" ? "justify-end pl-3" : "pr-3"}`}>
        {rank != null ? <span className="shrink-0 font-bold tabular-nums text-accent">{rank}</span> : null}
        <span className="min-w-0 truncate font-bold text-ink-primary">{t.teamName}</span>
      </span>
    );
  };
  const below = (t: MatchupTeam, side: "left" | "right") => {
    const { record, streak, pointsRanks } = standings.get(t.rosterId) ?? {};
    const total = projected?.get(t.rosterId);
    // From the edge in: PF and PA, the record and streak, the projected total — evenly apart.
    const pieces = [
      <span key="ranks" className="flex">
        <PointsRankBadges pointsRanks={pointsRanks} leagueSize={standings.size} sizeClass={BRIEF_TEXT} />
      </span>,
      <span key="standing" className="flex items-baseline gap-1">
        {record ? (
          <span className="whitespace-nowrap font-bold tabular-nums text-ink-primary">
            <RecordText wins={record.wins} losses={record.losses} ties={record.ties} />
          </span>
        ) : null}
        <StreakBadge streak={streak} sizeClass={BRIEF_TEXT} />
      </span>,
      <span key="projected" className="tabular-nums text-ink-primary opacity-70" title="Projected">
        {total !== undefined ? formatPoints(total) : ""}
      </span>,
    ];
    return <div className="flex min-w-0 items-baseline justify-between gap-2">{side === "left" ? pieces : pieces.reverse()}</div>;
  };
  return (
    <div className={`flex flex-col gap-0.5 border border-ink-primary px-2 py-1 leading-tight ${BRIEF_TEXT}`}>
      <div className={`grid ${SLOT_COLS} items-baseline gap-1 sm:gap-2`}>
        {name(left, "left")}
        <span className="justify-self-center">{rec ? <HeadToHeadBadge wins={rec.wins} losses={rec.losses} className={BRIEF_TEXT} /> : null}</span>
        {right ? name(right, "right") : <span />}
      </div>
      <div className={`grid ${SLOT_COLS} gap-1 sm:gap-2`}>
        {below(left, "left")}
        <span />
        {right ? below(right, "right") : <div />}
      </div>
    </div>
  );
}

/** Every matchup of the week in brief (see BriefMatchupHeader), yours on top — the League Room's, with its write-ups up. */
export function BriefMatchups({
  games,
  myRosterId,
  standings,
  owners,
  allTime,
}: {
  games: ResolvedMatchupGame[];
  myRosterId: number | null;
  standings: Map<number, TeamStanding>;
  owners: Map<number, string>;
  allTime: Map<string, Map<string, AllTimeRecord>> | null;
}) {
  const myGame = games.find((g) => g.teams.some((t) => t.rosterId === myRosterId));
  const stacked = myGame ? [myGame, ...games.filter((g) => g !== myGame)] : games;
  return (
    <ul className="flex flex-col gap-1.5" aria-label="This week's matchups">
      {stacked.map((g) => {
        const [mine, other] = sides(g, myRosterId);
        return (
          <li
            key={g.matchupId}
            // Dragged onto a write-up's upcoming Matchup of the Week, its teams fill it (see matchup-drag.ts).
            draggable
            onDragStart={(e) => startMatchupDrag(e, g.teams.map((t) => t.rosterId), g.teams.map((t) => t.teamName).join(" vs "))}
            className="cursor-grab active:cursor-grabbing"
          >
            <BriefMatchupHeader left={mine} right={other} standings={standings} headToHead={headToHeadFor(mine, other, owners, allTime)} />
          </li>
        );
      })}
    </ul>
  );
}

/** The least room between a fitted lineup's rows (px): any more than fit with it, and the lineup scrolls (see FitRows). */
const FIT_MIN_GAP = 6;

/**
 * Rows spread evenly down a box (`style`, `className` giving its least height): first at its top, last at its bottom —
 * or, with too many to fit with a little room between, as tall as they are, the box growing to hold them (the list
 * it's in scrolls to the rest). Never shrunk: they're the size they are anywhere else.
 */
function FitRows({ className = "", style, children }: { className?: string; style?: React.CSSProperties; children: React.ReactNode }) {
  return (
    <div className={`flex flex-col ${className}`} style={style}>
      <div className="flex flex-1 flex-col justify-between" style={{ gap: FIT_MIN_GAP }}>
        {children}
      </div>
    </div>
  );
}

/**
 * A matchup's lineups, slot by slot: yours (or the first team's) on the left — and when it's yours, your bench under
 * them. Or (`fit`) just the starters, spread down the box it's given to fill it — or, too many for it, as tall as
 * they are, to scroll to (see FitRows).
 */
function MatchupLineup({ game, myRosterId, fit }: { game: ResolvedMatchupGame; myRosterId: number | null; fit?: { className?: string; style?: React.CSSProperties } }) {
  const [mine, other] = sides(game, myRosterId);
  if (fit) {
    return (
      // (On a phone, out to the list's own sides: the photos nearer the screen's edges.)
      <FitRows className={`px-0 sm:px-2 ${fit.className ?? ""}`} style={fit.style}>
        {mine.slots.map((slot, i) => (
          <SlotRow key={i} slot={slot.slot} my={slot} their={other?.slots[i]} />
        ))}
      </FitRows>
    );
  }
  return (
    <div className="flex flex-col gap-2.5 px-2">
      {mine.slots.map((slot, i) => (
        <SlotRow key={i} slot={slot.slot} my={slot} their={other?.slots[i]} />
      ))}
      {mine.rosterId === myRosterId ? <Bench bench={mine.bench} /> : null}
    </div>
  );
}

export function MatchupSlide({
  leagueId,
  game,
  myRosterId,
  standings,
  owners,
  allTime,
  outlined = false,
  fitHeight,
}: {
  leagueId: string;
  game: ResolvedMatchupGame;
  myRosterId: number | null;
  standings: Map<number, TeamStanding>;
  owners: Map<number, string>;
  allTime: Map<string, Map<string, AllTimeRecord>> | null;
  /** Its header outlined, not lit (see OutlinedMatchupHeader). */
  outlined?: boolean;
  /** How tall it all is (CSS), its starters spread down what's under the header to fill it (see MatchupLineup) — else as tall as they are. */
  fitHeight?: string;
}) {
  const [mine, other] = sides(game, myRosterId);
  const Header = outlined ? OutlinedMatchupHeader : MatchupHeader;
  return (
    <div className="flex flex-col gap-3" style={fitHeight ? { minHeight: fitHeight } : undefined}>
      <Header
        leagueId={leagueId}
        left={mine}
        right={other}
        standings={standings}
        headToHead={headToHeadFor(mine, other, owners, allTime)}
      />
      <MatchupLineup game={game} myRosterId={myRosterId} fit={fitHeight ? { className: "flex-1" } : undefined} />
    </div>
  );
}

/**
 * A shut matchup in the phone's stack, on one line: each team's name and
 * score, the scores meeting in the middle — on the same plate as the full
 * header it opens into.
 */
function CompactHeader({ left, right, outlined = false }: { left: MatchupTeam; right: MatchupTeam | undefined; outlined?: boolean }) {
  return (
    <div
      className={`grid ${SLOT_COLS} items-baseline gap-1 px-2 py-2 text-[0.8125rem] sm:gap-2 ${
        outlined ? "border border-border text-ink-primary" : "bg-[var(--title-plate)] text-[var(--map-tag-ink)]"
      }`}
    >
      <span className="flex min-w-0 items-baseline gap-2">
        <span className="min-w-0 flex-1 truncate font-semibold">{left.teamName}</span>
        <Projected rosterId={left.rosterId} align="right" />
        <span className="shrink-0 font-semibold tabular-nums">{formatPoints(left.points)}</span>
      </span>
      <span />
      {right ? (
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="shrink-0 font-semibold tabular-nums">{formatPoints(right.points)}</span>
          <Projected rosterId={right.rosterId} align="left" />
          <span className="min-w-0 flex-1 truncate text-right font-semibold">{right.teamName}</span>
        </span>
      ) : (
        <span />
      )}
    </div>
  );
}

/** How long a lineup takes to fold open or shut in the phone's stack. */
const FOLD_MS = 450;

/**
 * Phones: every matchup stacked, yours on top — the open one with its full
 * header and lineup, the rest down to a line each (names and scores), or
 * (`outlined`, the League Room's) each with its full header still.
 * Tapping one opens it and shuts whichever was open (tapping the open one shuts
 * it). Opens on yours. The tapped header holds still on screen while the one
 * above it folds shut, rather than jumping up with it.
 */
export function MatchupStack({
  leagueId,
  games,
  myRosterId,
  standings,
  owners,
  allTime,
  onOpen,
  outlined = false,
  fitHeight,
}: {
  leagueId: string;
  games: ResolvedMatchupGame[];
  myRosterId: number | null;
  standings: Map<number, TeamStanding>;
  owners: Map<number, string>;
  allTime: Map<string, Map<string, AllTimeRecord>> | null;
  /** Told whenever a matchup is opened. */
  onOpen?: (matchupId: number) => void;
  /** Its headers outlined, not lit (see OutlinedMatchupHeader). */
  outlined?: boolean;
  /**
   * How tall an open matchup is (CSS): its header, and its starters spread down the rest to fill it (see
   * MatchupLineup) — and one opened is brought up to the top of the list it's scrolled in. Else as tall as they are.
   */
  fitHeight?: string;
}) {
  const Header = outlined ? OutlinedMatchupHeader : MatchupHeader;
  const myGame = games.find((g) => g.teams.some((t) => t.rosterId === myRosterId));
  const stacked = myGame ? [myGame, ...games.filter((g) => g !== myGame)] : games;
  // Undefined until something's tapped: then yours is the one open.
  const [chosen, setChosen] = useState<number | null | undefined>(undefined);
  const openId = chosen === undefined ? (myGame?.matchupId ?? null) : chosen;
  const hold = useRef(0);
  useEffect(() => () => cancelAnimationFrame(hold.current), []);
  // A header's height (all alike), for what's left under it for the lineup when it fits a height.
  const [aHeader, setAHeader] = useState<HTMLElement | null>(null);
  const [headerH, setHeaderH] = useState(0);
  useEffect(() => {
    if (!aHeader) return;
    const measure = () => setHeaderH(aHeader.getBoundingClientRect().height);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(aHeader);
    return () => observer.disconnect();
  }, [aHeader]);
  // Under the header, the lineup's padding above and below (pt-1.5, pb-2) taken out too.
  const lineupHeight = fitHeight ? `calc(${fitHeight} - ${headerH}px - 0.875rem)` : undefined;

  function toggle(matchupId: number, header: HTMLElement) {
    setChosen(openId === matchupId ? null : matchupId);
    if (openId !== matchupId) onOpen?.(matchupId);
    cancelAnimationFrame(hold.current);
    const list = fitHeight ? header.closest<HTMLElement>("[data-scroll-list]") : null;
    if (list) {
      // Opened, brought up to the list's top as everything around it folds (shut, left where it is).
      if (openId === matchupId) return;
      const from = list.scrollTop;
      let start: number | null = null;
      const bring = (now: number) => {
        start ??= now;
        const f = Math.min(1, (now - start) / FOLD_MS);
        const eased = 1 - Math.pow(1 - f, 3);
        const top = list.getBoundingClientRect().top + (parseFloat(getComputedStyle(list).paddingTop) || 0);
        const to = list.scrollTop + header.getBoundingClientRect().top - top;
        list.scrollTop = from + (to - from) * eased;
        if (f < 1 || Math.abs(header.getBoundingClientRect().top - top) >= 1) {
          if (now - start < FOLD_MS + 200) hold.current = requestAnimationFrame(bring);
        }
      };
      hold.current = requestAnimationFrame(bring);
      return;
    }
    // Keep the tapped header where it is while everything around it folds.
    const top = header.getBoundingClientRect().top;
    let start: number | null = null;
    const follow = (now: number) => {
      start ??= now;
      const drift = header.getBoundingClientRect().top - top;
      if (Math.abs(drift) >= 1) window.scrollBy(0, drift);
      if (now - start < FOLD_MS + 100) hold.current = requestAnimationFrame(follow);
    };
    hold.current = requestAnimationFrame(follow);
  }

  return (
    <ul className="flex flex-col gap-2 [overflow-anchor:none]" aria-label="This week's matchups">
      {stacked.map((g, i) => {
        const [mine, other] = sides(g, myRosterId);
        const open = g.matchupId === openId;
        return (
          <li key={g.matchupId}>
            {/* The whole header toggles its lineup — except the team names, which still go to each team's page. */}
            <div
              ref={i === 0 ? setAHeader : undefined}
              data-matchup-header
              role="button"
              tabIndex={0}
              aria-expanded={open}
              aria-controls={`lineup-${g.matchupId}`}
              onClick={(e) => {
                if ((e.target as Element).closest("a")) return;
                toggle(g.matchupId, e.currentTarget);
              }}
              onKeyDown={(e) => {
                if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
                e.preventDefault();
                toggle(g.matchupId, e.currentTarget);
              }}
              className="cursor-pointer"
            >
              {/* Open, the full header; shut, just the names and scores — or, outlined, the full header still. */}
              {open || outlined ? (
                <Header
                  leagueId={leagueId}
                  left={mine}
                  right={other}
                  standings={standings}
                  headToHead={headToHeadFor(mine, other, owners, allTime)}
                />
              ) : (
                <CompactHeader left={mine} right={other} outlined={outlined} />
              )}
            </div>
            {/* Folds open and shut by its height (0fr to 1fr). */}
            <div
              id={`lineup-${g.matchupId}`}
              className={`grid transition-[grid-template-rows] ease-in-out ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
              style={{ transitionDuration: `${FOLD_MS}ms` }}
              inert={!open}
            >
              <div className="min-h-0 overflow-hidden">
                <div className="pb-2 pt-1.5">
                  <MatchupLineup game={g} myRosterId={myRosterId} fit={lineupHeight ? { style: { minHeight: lineupHeight } } : undefined} />
                </div>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Both teams' all-time records against each other, by roster, from the
 * league-wide head-to-head — by manager, or for an unclaimed team by its
 * team slot. Two teams who've never met are 0-0; null until loaded.
 */
function headToHeadFor(
  a: MatchupTeam,
  b: MatchupTeam | undefined,
  owners: Map<number, string>,
  allTime: Map<string, Map<string, AllTimeRecord>> | null
): Map<number, AllTimeRecord> | null {
  if (!b || !allTime) return null;
  // An unclaimed team (no owner) is looked up by its team slot instead.
  const keyA = headToHeadKey(a.rosterId, owners.get(a.rosterId));
  const keyB = headToHeadKey(b.rosterId, owners.get(b.rosterId));
  const rec = allTime.get(keyA)?.get(keyB) ?? { wins: 0, losses: 0 };
  return new Map([
    [a.rosterId, rec],
    [b.rosterId, { wins: rec.losses, losses: rec.wins }],
  ]);
}

/** A matchup's two teams, yours first when it's yours — the order the full view shows them in. */
function sides(game: ResolvedMatchupGame, myRosterId: number | null) {
  const mine = game.teams.find((t) => t.rosterId === myRosterId) ?? game.teams[0];
  const other = game.teams.find((t) => t.rosterId !== mine.rosterId);
  return other ? [mine, other] : [mine];
}

/** Every team's all-time record against each other in a league, by manager — counting the unfinished weeks' `pending` matchups when given; null until loaded. */
export function useMatchupHeadToHead(leagueId: string, pending: PendingMatchups | null | undefined, owners: Map<number, string>) {
  const allTimeOfficial = useAllTimeHeadToHead(leagueId);
  const allTimeByOwner = useMemo(
    () => (pending && allTimeOfficial.size > 0 ? headToHeadAsItStands(allTimeOfficial, pending, owners) : allTimeOfficial),
    [allTimeOfficial, pending, owners]
  );
  // Empty until every season's matchups have loaded.
  return allTimeByOwner.size > 0 ? allTimeByOwner : null;
}

/** What the lineups inside show around each starter and team (see LeagueMatchupCarousel's props), and the career card a player's tap opens. */
export function MatchupProviders({
  projected = null,
  lineTones,
  lineNotes,
  dynasty = false,
  positions = NO_POSITIONS,
  season = null,
  scoring,
  fullNames = false,
  children,
}: {
  projected?: Map<number, number> | null;
  lineTones?: Map<string, LineTone>;
  lineNotes?: Map<string, LineNote>;
  dynasty?: boolean;
  positions?: string[];
  season?: string | null;
  scoring?: Record<string, number>;
  /** Starters' names in full on a phone too, not "J. Allen" (the League Room's). */
  fullNames?: boolean;
  children: React.ReactNode;
}) {
  // The player whose career card is open.
  const [card, setCard] = useState<{ player: ResolvedPlayer; numbers: LineupNumbers } | null>(null);
  const stage = useContext(CareerStageContext);
  // The floor told while a card's up on it.
  const onShow = stage?.onShow;
  const shown = card !== null;
  useEffect(() => {
    if (!onShow || !shown) return;
    onShow(true);
    return () => onShow(false);
  }, [onShow, shown]);
  // The page told whose card's up, and when it's put away — not when this goes (another league picked, say), so the
  // page can carry it on (see CarriedCard).
  const onCard = stage?.onCard;
  const told = useRef<string | null>(null);
  useEffect(() => {
    const id = card?.player.playerId ?? null;
    if (id === told.current) return;
    told.current = id;
    onCard?.(card?.player ?? null);
  }, [card, onCard]);
  // Put away when the page asks (see CareerStage's closeAt).
  const closeAt = stage?.closeAt;
  const closedAt = useRef(closeAt);
  useEffect(() => {
    if (closeAt === closedAt.current) return;
    closedAt.current = closeAt;
    queueMicrotask(() => setCard(null));
  }, [closeAt]);
  // One card up at a time: opened here (the bench's list, say), whatever another of these has up goes.
  const me = useId();
  useEffect(() => {
    const other = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== me) setCard(null);
    };
    window.addEventListener(CARD_OPENED, other);
    return () => window.removeEventListener(CARD_OPENED, other);
  }, [me]);
  const openCard = (player: ResolvedPlayer, numbers: LineupNumbers) => {
    window.dispatchEvent(new CustomEvent(CARD_OPENED, { detail: me }));
    setCard({ player, numbers });
  };
  return (
    <ProjectedContext.Provider value={projected}>
    <LineToneContext.Provider value={lineTones ?? EMPTY_TONES}>
    <LineNoteContext.Provider value={lineNotes ?? EMPTY_NOTES}>
    <DynastyContext.Provider value={dynasty}>
    <PositionsContext.Provider value={positions}>
    <PlayerCardContext.Provider value={season ? openCard : null}>
    <FullNamesContext.Provider value={fullNames}>
      {/* Over the page, not inside the list it was opened from (whose reflection would copy it). */}
      {card && season
        ? createPortal(
            <PlayerCareer
              player={card.player}
              numbers={card.numbers}
              season={Number(season)}
              scoring={scoring}
              stage={stage ?? undefined}
              onClose={() => setCard(null)}
            />,
            document.body
          )
        : null}
      {children}
    </FullNamesContext.Provider>
    </PlayerCardContext.Provider>
    </PositionsContext.Provider>
    </DynastyContext.Provider>
    </LineNoteContext.Provider>
    </LineToneContext.Provider>
    </ProjectedContext.Provider>
  );
}

/**
 * A player's card carried on from another league (another picked while it was up): opened here, from inside
 * MatchupProviders, as if from this league's lineups — his numbers as this league has them (`ranksOf`, see
 * useLeagueMatchupCarousel), his points under its scoring. Once, then `onOpened`.
 */
export function CarriedCard({
  player,
  ranksOf,
  onOpened,
}: {
  player: ResolvedPlayer;
  ranksOf: (playerId: string) => Pick<ResolvedSlot, "valueRank" | "seasonRank" | "ppg">;
  onOpened: () => void;
}) {
  const open = useContext(PlayerCardContext);
  const numbersOf = useLineupNumbers();
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current || !open) return;
    opened.current = true;
    open(player, numbersOf({ slot: "", player, livePoints: 0, ...ranksOf(player.playerId) }));
    onOpened();
  });
  return null;
}

/** Every matchup down a column, each a box in the league ticker's format (yours first in its box), to pick the one shown (`pickedId`). */
export function MatchupList({
  games,
  myRosterId,
  standings,
  pickedId,
  onPick,
  details = false,
  small = false,
}: {
  games: ResolvedMatchupGame[];
  myRosterId: number | null;
  standings: Map<number, TeamStanding>;
  pickedId: number;
  onPick: (matchupId: number) => void;
  /**
   * Under each team, from where its name starts: its points-for rank over its points-against, its record and streak
   * beside them (as big as they were by its name, between the two) — and its projected total under its score.
   */
  details?: boolean;
  /** Set as small as the lineups beside it (see MatchupRows). */
  small?: boolean;
}) {
  const projected = useContext(ProjectedContext);
  return (
    <ul className="flex flex-col gap-2" aria-label="This week's matchups">
      {games.map((g) => {
        const active = g.matchupId === pickedId;
        return (
          <li key={g.matchupId}>
            <button
              type="button"
              aria-current={active || undefined}
              onClick={() => onPick(g.matchupId)}
              // Dragged onto a write-up's upcoming Matchup of the Week, its teams fill it (see matchup-drag.ts).
              draggable
              onDragStart={(e) => startMatchupDrag(e, g.teams.map((t) => t.rosterId), g.teams.map((t) => t.teamName).join(" vs "))}
              // (A little less room above and below, with each team's line under it.)
              className={`w-full border pl-3 pr-3 text-left transition-[color,background-color,border-color] duration-500 ${details ? "py-1.5" : "py-2"} ${
                active
                  ? "border-ink-primary bg-[color-mix(in_srgb,var(--map-tag)_7%,transparent)]"
                  : "border-border hover:border-ink-primary/40"
              }`}
            >
              <MatchupRows
                fitWidth
                small={small}
                teams={sides(g, myRosterId).map((t) => {
                  const total = projected?.get(t.rosterId);
                  const standing = standings.get(t.rosterId);
                  return {
                    name: t.teamName,
                    points: t.points,
                    standing: standings.get(t.rosterId),
                    mine: t.rosterId === myRosterId,
                    below: details ? (
                      <span className="flex items-start justify-between gap-2">
                        <span className="flex items-center gap-3">
                          {/* Its points for over its points against this season, ranked in the league. */}
                          <span className="flex flex-col gap-0.5">
                            {(["for", "against"] as const).map((only) => (
                              <PointsRankBadges
                                key={only}
                                only={only}
                                pointsRanks={standing?.pointsRanks}
                                leagueSize={standings.size}
                                sizeClass="text-[0.6875rem] leading-none"
                                fixed
                              />
                            ))}
                          </span>
                          {/* Its record and streak, as big as by its name. */}
                          {standing?.record ? (
                            <span className="flex items-center gap-1.5 whitespace-nowrap text-[0.9375rem] leading-none">
                              <span className="tabular-nums text-ink-muted">
                                <RecordText wins={standing.record.wins} losses={standing.record.losses} ties={standing.record.ties} />
                              </span>
                              <StreakBadge streak={standing.streak} sizeClass="text-[0.9375rem]" />
                            </span>
                          ) : null}
                        </span>
                        <span className="text-[0.6875rem] leading-none tabular-nums text-ink-primary opacity-70" title="Projected">
                          {total !== undefined ? formatPoints(total) : ""}
                        </span>
                      </span>
                    ) : undefined,
                  };
                })}
              />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Sleeper-style matchup view: full lineup, slot by slot, for the league's
 * current week. On a phone every matchup's header is stacked, and tapping one
 * opens its lineup (see MatchupStack); from tablet width up the chosen matchup takes the left
 * and every matchup is listed down a column on the right, as wide as its boxes need — boxes in the league
 * ticker's format — to pick from. Opens on your own matchup.
 */
export function LeagueMatchupCarousel({
  leagueId,
  games,
  myRosterId,
  standings,
  owners,
  pending,
  onShowMatchup,
  projected = null,
  lineTones,
  lineNotes,
  dynasty = false,
  positions = NO_POSITIONS,
  season = null,
  scoring,
}: {
  leagueId: string;
  games: ResolvedMatchupGame[];
  myRosterId: number | null;
  /** Every team's standing in the league (see teamStandings), shown around its name and score. */
  standings: Map<number, TeamStanding>;
  /** Each roster's owner (Sleeper user id), to look up all-time head-to-head records. */
  owners: Map<number, string>;
  /** With "as it stands" on, this season's unfinished weeks' matchups, counted in the head-to-heads. */
  pending?: PendingMatchups | null;
  /** Told whenever another matchup is picked to look at (opened on a phone, picked from the list from tablet width up). */
  onShowMatchup?: (matchupId: number) => void;
  /** Each team's live projected total, by roster, shown over its score. */
  projected?: Map<number, number> | null;
  /** How each starter's points read (see LineTone), by player id. */
  lineTones?: Map<string, LineTone>;
  /** Each starter's second line (see LineNote), by player id. */
  lineNotes?: Map<string, LineNote>;
  /** A dynasty league (see DynastyContext). */
  dynasty?: boolean;
  /** Every position the league's lineups can start (see PositionsContext). */
  positions?: string[];
  /** The league's season and scoring, for a player's career card (see PlayerCareer) — none opens without a season. */
  season?: string | null;
  scoring?: Record<string, number>;
}) {
  // The matchup shown large beside the list (tablet and up): yours until another is picked.
  const [pickedId, setPickedId] = useState<number | null>(null);
  const allTime = useMatchupHeadToHead(leagueId, pending, owners);

  if (games.length === 0) return null;
  const myGame = games.find((g) => g.teams.some((t) => t.rosterId === myRosterId));
  const picked = games.find((g) => g.matchupId === pickedId) ?? myGame ?? games[0];

  return (
    <MatchupProviders
      projected={projected}
      lineTones={lineTones}
      lineNotes={lineNotes}
      dynasty={dynasty}
      positions={positions}
      season={season}
      scoring={scoring}
    >
      {/* Phones: every matchup's header stacked; tap one for its lineup. */}
      <div className="md:hidden">
        <MatchupStack
          leagueId={leagueId}
          games={games}
          myRosterId={myRosterId}
          standings={standings}
          owners={owners}
          allTime={allTime}
          onOpen={onShowMatchup}
        />
      </div>

      {/* Tablet and up: the chosen matchup large on the left, every matchup listed on the right — as wide as names and scores need, not a share of the screen. */}
      <div className="hidden md:grid md:grid-cols-[minmax(0,1fr)_15rem] lg:grid-cols-[minmax(0,1fr)_18rem] md:items-start md:gap-3">
        <MatchupSlide leagueId={leagueId} game={picked} myRosterId={myRosterId} standings={standings} owners={owners} allTime={allTime} />
        <div className="flex flex-col gap-2">
          <MatchupList
            games={games}
            myRosterId={myRosterId}
            standings={standings}
            pickedId={picked.matchupId}
            onPick={(id) => {
              setPickedId(id);
              onShowMatchup?.(id);
            }}
          />
        </div>
      </div>
    </MatchupProviders>
  );
}
