"use client";

import { useEffect, useState } from "react";
import { CardFace, teamOf } from "@/components/PlayerCard";
import { PlayerMark } from "@/lib/localStore";
import { PlayerValue, shownGrade } from "@/lib/player-values";
import { POSITION_TEXT_COLOR } from "@/lib/position-colors";
import { formatStat, SeasonTotals, StatMetric } from "@/lib/season-stats";

/** A player listed on the Values page: him, his value as a grade (see valueGrade), and his rank overall and at his position. */
export interface ValueRow {
  player: PlayerValue;
  grade: number;
  rank: number;
  positionRank: number | null;
}

/**
 * The table's stat columns, in order (see STAT_METRICS), and the positions each is for — none, every one's. What he
 * scores and how much he plays first; then passing, rushing, touches and receiving, the advanced ones (depth of
 * target, yards after the catch, red-zone looks) with them.
 */
const COLUMNS: { id: string; positions?: string[] }[] = [
  { id: "ppg" },
  { id: "pts" },
  { id: "gp" },
  { id: "snaps" },
  { id: "papg", positions: ["QB"] },
  { id: "cmp", positions: ["QB"] },
  { id: "pypg", positions: ["QB"] },
  { id: "ypa", positions: ["QB"] },
  { id: "ptd", positions: ["QB"] },
  { id: "int", positions: ["QB"] },
  { id: "tdint", positions: ["QB"] },
  { id: "apg", positions: ["QB", "RB"] },
  { id: "ypc", positions: ["QB", "RB"] },
  { id: "rypg", positions: ["QB", "RB"] },
  { id: "rtd", positions: ["QB", "RB"] },
  { id: "rza", positions: ["QB", "RB"] },
  { id: "tpg", positions: ["RB"] },
  { id: "ypt", positions: ["RB"] },
  { id: "scrim", positions: ["RB", "WR", "TE"] },
  { id: "tgpg", positions: ["RB", "WR", "TE"] },
  { id: "rpg", positions: ["RB", "WR", "TE"] },
  { id: "catch", positions: ["RB", "WR", "TE"] },
  { id: "recypg", positions: ["RB", "WR", "TE"] },
  { id: "ypr", positions: ["RB", "WR", "TE"] },
  { id: "yptgt", positions: ["RB", "WR", "TE"] },
  { id: "adot", positions: ["WR", "TE"] },
  { id: "yac", positions: ["WR", "TE"] },
  { id: "rectd", positions: ["RB", "WR", "TE"] },
  { id: "rzt", positions: ["RB", "WR", "TE"] },
  { id: "tds", positions: ["RB", "WR", "TE"] },
];
/** The positions with a season to show (not picks, kickers or defenses). */
const PLAYING = ["QB", "RB", "WR", "TE"];

/** Whether stat `id` is one a player at `position` is listed with — sorted by it, the rest go last. */
export function statAppliesTo(id: string, position: string): boolean {
  if (!PLAYING.includes(position)) return false;
  const column = COLUMNS.find((c) => c.id === id);
  return !column?.positions || column.positions.includes(position);
}

// The pinned columns, the stat columns' width (as wide as its name needs), and a row's cells as a grid of them — the
// header's and every row's the same, so they line up.
// (The name's column wider from laptop width up, so names fit whole; on a phone, narrower, leaving room for stats.)
const NAME_COL = "var(--name-col)";
const NAME_COL_VAR = "[--name-col:11.5rem] lg:[--name-col:14.5rem]";
const VALUE_COL = "2.75rem";
const statWidth = (m: StatMetric) => `${Math.max(3, m.short.length * 0.45 + 1)}rem`;

/**
 * The table's head and its rows scrolled sideways together: what `head` and `body` are given (each a box that scrolls
 * across), one moving the other.
 */
export function useTableScroll() {
  const [head, setHead] = useState<HTMLDivElement | null>(null);
  const [body, setBody] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!head || !body) return;
    const follow = (from: HTMLDivElement, to: HTMLDivElement) => () => {
      if (to.scrollLeft !== from.scrollLeft) to.scrollLeft = from.scrollLeft;
    };
    const toHead = follow(body, head);
    const toBody = follow(head, body);
    body.addEventListener("scroll", toHead, { passive: true });
    head.addEventListener("scroll", toBody, { passive: true });
    return () => {
      body.removeEventListener("scroll", toHead);
      head.removeEventListener("scroll", toBody);
    };
  }, [head, body]);
  return { head: setHead, body: setBody };
}

interface TableProps {
  /** The stats there are (see offeredMetrics) — none, before they're in. */
  metrics: StatMetric[];
  /** The stat sorted by — none, by value. */
  sortMetric: StatMetric | null;
}

const columnsOf = (metrics: StatMetric[]) => COLUMNS.flatMap((c) => metrics.filter((m) => m.id === c.id).map((m) => ({ metric: m, positions: c.positions })));
const statTemplate = (metrics: StatMetric[]) => columnsOf(metrics).map((c) => statWidth(c.metric)).join(" ");
// The player and his value: a column of their own at the left, beside the stats (which scroll across on their own,
// never under it — so there's nothing behind it, the room showing through as everywhere else).
const PINNED_TEMPLATE = `${NAME_COL} ${VALUE_COL}`;
const PINNED_WIDTH = `calc(${NAME_COL} + ${VALUE_COL})`;

/**
 * The table's header: every column's name, tapped to sort by it (tapped again, back to by value) — the one sorted by
 * lit, with its arrow. A stat for one position alone named in that position's color. The stats' names scrolled across
 * with the rows' (see useTableScroll), their scrollbar under them.
 */
export function ValueTableHead({ metrics, sortMetric, onSort, scroll }: TableProps & { onSort: (id: string | null) => void; scroll: (el: HTMLDivElement | null) => void }) {
  const head = (label: string, title: string, on: boolean, onClick: () => void, color = "") => (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-pressed={on}
      className={`truncate px-1 py-1 text-right text-[0.5625rem] font-bold uppercase tracking-wide transition-colors ${
        on ? "text-ink-primary underline decoration-2 underline-offset-4" : `${color || "text-ink-muted"} hover:text-ink-primary`
      }`}
    >
      {label}
      {on ? " ▾" : ""}
    </button>
  );
  return (
    <div className={`flex items-end border-b border-ink-primary/60 ${NAME_COL_VAR}`}>
      <div className="grid shrink-0 items-end" style={{ gridTemplateColumns: PINNED_TEMPLATE, width: PINNED_WIDTH }}>
        <span className="px-1 py-1 text-[0.5625rem] font-bold uppercase tracking-wide text-ink-muted">Player</span>
        {head("Value", "Sort by value", sortMetric === null, () => onSort(null))}
      </div>
      <div ref={scroll} className="min-w-0 flex-1 overflow-x-auto [scrollbar-width:thin]">
        <div className="grid w-max min-w-full items-end" style={{ gridTemplateColumns: statTemplate(metrics) }}>
          {columnsOf(metrics).map(({ metric, positions }) => {
            const on = sortMetric?.id === metric.id;
            const only = positions?.length === 1 ? POSITION_TEXT_COLOR[positions[0]] : "";
            return (
              <span key={metric.id} className="grid">
                {head(metric.short, `${metric.label}${positions ? ` (${positions.join(", ")})` : ""} — sort by it`, on, () => onSort(on ? null : metric.id), only)}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/**
 * The players one to a line, every stat in line with him: at the left, his rank, headshot and name (his position and
 * rank there, and team, with it) and his value; beside them a cell for each stat — empty where it isn't one for his
 * position, a dash where it is but he has none of it — scrolled across past what fits (see useTableScroll). Either
 * half of his line opens his card.
 */
export function ValueTableBody({
  rows,
  idOf,
  onOpen,
  metrics,
  totalsOf,
  sortMetric,
  marks,
  scroll,
}: TableProps & {
  rows: ValueRow[];
  idOf: (player: PlayerValue) => string | null;
  onOpen: (row: ValueRow, playerId: string) => void;
  totalsOf: (playerId: string | null) => SeasonTotals | undefined;
  marks: Record<string, PlayerMark>;
  scroll: (el: HTMLDivElement | null) => void;
}) {
  if (rows.length === 0) {
    return <p className="py-8 text-center text-sm text-ink-secondary">No players match.</p>;
  }
  const columns = columnsOf(metrics);
  const stats = statTemplate(metrics);
  // A half of a player's line: his card opened from it, where Sleeper knows him (tabbed to once, by his name's half).
  const line = (row: ValueRow, playerId: string | null, template: string, cells: React.ReactNode, tabbed: boolean) => {
    const className = "grid h-8 w-full items-center border-b border-border text-left";
    return playerId ? (
      <button type="button" tabIndex={tabbed ? undefined : -1} onClick={() => onOpen(row, playerId)} className={className} style={{ gridTemplateColumns: template }}>
        {cells}
      </button>
    ) : (
      <div className={className} style={{ gridTemplateColumns: template }}>
        {cells}
      </div>
    );
  };
  const keyOf = (row: ValueRow) => `${row.player.position}-${row.player.name}`;
  return (
    <div className={`flex ${NAME_COL_VAR}`}>
      <ul className="flex shrink-0 flex-col" style={{ width: PINNED_WIDTH }}>
        {rows.map((row) => {
          const { player, grade, rank, positionRank } = row;
          const playerId = idOf(player);
          const team = teamOf(player);
          const mark = playerId ? (marks[playerId] ?? null) : null;
          return (
            <li key={keyOf(row)} title={`${player.name} · ${player.position}${team ? ` · ${team}` : ""} · ${grade.toFixed(2)}`}>
              {line(
                row,
                playerId,
                PINNED_TEMPLATE,
                <>
                  <span className="flex h-full min-w-0 items-center gap-1.5 pr-1">
                    <span className="w-5 shrink-0 text-right text-[0.625rem] tabular-nums text-ink-muted">{rank}</span>
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden border border-border">
                      <CardFace player={player} playerId={playerId} small />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-xs font-semibold text-ink-primary">{player.name}</span>
                    <span className={`shrink-0 text-[0.625rem] font-bold tabular-nums ${POSITION_TEXT_COLOR[player.position] ?? "text-ink-secondary"}`}>
                      {player.position}
                      {positionRank ?? ""}
                    </span>
                    {mark ? (
                      <span className={`shrink-0 text-[0.5625rem] font-extrabold uppercase ${mark === "buy" ? "text-status-good" : "text-status-critical"}`}>{mark}</span>
                    ) : team ? (
                      <span className="w-7 shrink-0 text-[0.5625rem] text-ink-muted">{team}</span>
                    ) : (
                      <span className="w-7 shrink-0" />
                    )}
                  </span>
                  <span className="flex h-full items-center justify-end px-1 text-base font-extrabold tabular-nums leading-none text-ink-primary" title={grade.toFixed(2)}>
                    {shownGrade(grade)}
                  </span>
                </>,
                true
              )}
            </li>
          );
        })}
      </ul>
      <div ref={scroll} className="min-w-0 flex-1 overflow-x-auto [scrollbar-width:none] [touch-action:pan-x_pan-y] [&::-webkit-scrollbar]:hidden">
        <ul className="flex w-max min-w-full flex-col">
          {rows.map((row) => {
            const playerId = idOf(row.player);
            const totals = totalsOf(playerId);
            return (
              <li key={keyOf(row)}>
                {line(
                  row,
                  playerId,
                  stats,
                  columns.map(({ metric }) => {
                    const applies = statAppliesTo(metric.id, row.player.position);
                    const v = applies && totals ? metric.of(totals) : null;
                    const lit = metric.id === sortMetric?.id;
                    return (
                      <span key={metric.id} className={`px-1 text-right text-xs tabular-nums ${lit ? "font-extrabold text-ink-primary" : "text-ink-secondary"}`}>
                        {!applies ? "" : v === null ? "–" : formatStat(metric, v)}
                      </span>
                    );
                  }),
                  false
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
