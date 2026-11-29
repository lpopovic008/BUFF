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

/** The table's order: a column (a stat's id, or one of the player's own: rank, pos, name, team, value), which way. */
export interface TableSort {
  key: string;
  asc: boolean;
}
/** Which way a column sorts at first: names, teams and ranks from the top (A, 1st); a value or a stat, most first. */
export const sortsUp = (key: string) => key === "rank" || key === "pos" || key === "name" || key === "team";

/**
 * The table's stat columns, in order (see STAT_METRICS), and the positions each is for — none, every one's. Those
 * every position has first (what he scores, how much he plays, his running — a receiver's carries too), then those
 * three share (catching the ball), then two (receivers' depth of target and yards after the catch), and last those
 * one position alone has (a back's touches, a quarterback's passing). Each named in the color of the position it's
 * mostly one of (`primary`): running a back's, catching a receiver's, passing a quarterback's — what every position
 * has alike (points, games, snaps, touchdowns), plain.
 */
const COLUMNS: { id: string; positions?: string[]; primary?: string }[] = [
  { id: "ppg" },
  { id: "pts" },
  { id: "gp" },
  { id: "snaps" },
  { id: "apg", primary: "RB" },
  { id: "rypg", primary: "RB" },
  { id: "ypc", primary: "RB" },
  { id: "rfd", primary: "RB" },
  { id: "rtd", primary: "RB" },
  { id: "rza", primary: "RB" },
  { id: "tds", positions: ["RB", "WR", "TE"] },
  { id: "scrim", positions: ["RB", "WR", "TE"], primary: "RB" },
  { id: "tgpg", positions: ["RB", "WR", "TE"], primary: "WR" },
  { id: "rpg", positions: ["RB", "WR", "TE"], primary: "WR" },
  { id: "catch", positions: ["RB", "WR", "TE"], primary: "WR" },
  { id: "recypg", positions: ["RB", "WR", "TE"], primary: "WR" },
  { id: "ypr", positions: ["RB", "WR", "TE"], primary: "WR" },
  { id: "yptgt", positions: ["RB", "WR", "TE"], primary: "WR" },
  { id: "rectd", positions: ["RB", "WR", "TE"], primary: "WR" },
  { id: "rzt", positions: ["RB", "WR", "TE"], primary: "WR" },
  { id: "adot", positions: ["WR", "TE"], primary: "WR" },
  { id: "yac", positions: ["WR", "TE"], primary: "WR" },
  { id: "tpg", positions: ["RB"], primary: "RB" },
  { id: "ypt", positions: ["RB"], primary: "RB" },
  { id: "papg", positions: ["QB"], primary: "QB" },
  { id: "cmp", positions: ["QB"], primary: "QB" },
  { id: "pypg", positions: ["QB"], primary: "QB" },
  { id: "ypa", positions: ["QB"], primary: "QB" },
  { id: "ptd", positions: ["QB"], primary: "QB" },
  { id: "int", positions: ["QB"], primary: "QB" },
  { id: "tdint", positions: ["QB"], primary: "QB" },
];
/** The positions with a season to show (not picks, kickers or defenses). */
const PLAYING = ["QB", "RB", "WR", "TE"];

/** Whether stat `id` is one a player at `position` is listed with — sorted by it, the rest go last. */
export function statAppliesTo(id: string, position: string): boolean {
  if (!PLAYING.includes(position)) return false;
  const column = COLUMNS.find((c) => c.id === id);
  return !column?.positions || column.positions.includes(position);
}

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

/** What a row's cells are drawn from. */
interface Cell {
  row: ValueRow;
  playerId: string | null;
  totals: SeasonTotals | undefined;
  mark: PlayerMark | null;
}

/** A column: its name over it (and what it's sorted by, if it sorts), its width, and its cell for a player. */
interface Column {
  key: string;
  label: string;
  title: string;
  width: string;
  sortKey?: string;
  align?: "left" | "right" | "center";
  /** Its name in a position's color: a stat mostly that position's (see COLUMNS). */
  color?: string;
  cell: (c: Cell, lit: boolean) => React.ReactNode;
}

// (The name's column wider from laptop width up, so names fit whole; on a phone, narrower.)
const NAME_COL_VAR = "[--name-col:8.5rem] lg:[--name-col:11rem]";

/** The player's own columns: his rank, his rank at his position, his face, his name, his team and his value. */
const PLAYER_COLUMNS: Column[] = [
  {
    key: "rank",
    label: "#",
    title: "Rank by value — sort by it",
    width: "1.75rem",
    sortKey: "rank",
    align: "right",
    cell: ({ row }) => <span className="text-[0.625rem] tabular-nums text-ink-muted">{row.rank}</span>,
  },
  {
    key: "pos",
    label: "Pos",
    title: "Position and rank there — sort by it",
    width: "2.75rem",
    sortKey: "pos",
    align: "left",
    cell: ({ row }) => (
      <span className={`text-[0.625rem] font-bold tabular-nums ${POSITION_TEXT_COLOR[row.player.position] ?? "text-ink-secondary"}`}>
        {row.player.position}
        {row.positionRank ?? ""}
      </span>
    ),
  },
  {
    key: "face",
    label: "",
    title: "",
    width: "1.75rem",
    align: "center",
    cell: ({ row, playerId }) => (
      <span className="flex h-6 w-6 items-center justify-center overflow-hidden border border-border">
        <CardFace player={row.player} playerId={playerId} small />
      </span>
    ),
  },
  {
    key: "name",
    label: "Player",
    title: "Name — sort by it",
    width: "var(--name-col)",
    sortKey: "name",
    align: "left",
    cell: ({ row, mark }) => (
      <span className="flex min-w-0 items-baseline gap-1">
        <span className="min-w-0 truncate text-xs font-semibold text-ink-primary">{row.player.name}</span>
        {mark ? <span className={`shrink-0 text-[0.5625rem] font-extrabold uppercase ${mark === "buy" ? "text-status-good" : "text-status-critical"}`}>{mark}</span> : null}
      </span>
    ),
  },
  {
    key: "team",
    label: "Tm",
    title: "NFL team — sort by it",
    width: "2.25rem",
    sortKey: "team",
    align: "left",
    cell: ({ row }) => <span className="text-[0.625rem] text-ink-muted">{teamOf(row.player) ?? ""}</span>,
  },
  {
    key: "value",
    label: "Value",
    title: "Value — sort by it",
    width: "2.75rem",
    sortKey: "value",
    align: "right",
    cell: ({ row }) => (
      <span className="text-base font-extrabold tabular-nums leading-none text-ink-primary" title={row.grade.toFixed(2)}>
        {shownGrade(row.grade)}
      </span>
    ),
  },
];

/** A column for each stat there is, in COLUMNS' order. */
function statColumns(metrics: StatMetric[]): Column[] {
  return COLUMNS.flatMap(({ id, positions, primary }) =>
    metrics
      .filter((m) => m.id === id)
      .map(
        (m): Column => ({
          key: m.id,
          label: m.short,
          title: `${m.label}${positions ? ` (${positions.join(", ")})` : ""} — sort by it`,
          width: `${Math.max(3, m.short.length * 0.45 + 1)}rem`,
          sortKey: m.id,
          align: "right",
          color: primary ? POSITION_TEXT_COLOR[primary] : undefined,
          cell: ({ row, totals }, lit) => {
            const applies = statAppliesTo(m.id, row.player.position);
            const v = applies && totals ? m.of(totals) : null;
            return (
              <span className={`text-xs tabular-nums ${lit ? "font-extrabold text-ink-primary" : "text-ink-secondary"}`}>
                {!applies ? "" : v === null ? "–" : formatStat(m, v)}
              </span>
            );
          },
        })
      )
  );
}

/**
 * The table's columns, split: those held still at the left (from laptop width up, `wide`, the player — rank, position,
 * face, name, team — and his value; on a phone just his rank, position and face) and those scrolled across.
 */
function splitColumns(metrics: StatMetric[], wide: boolean): { pinned: Column[]; scrolled: Column[] } {
  const all = [...PLAYER_COLUMNS, ...statColumns(metrics)];
  const held = wide ? 6 : 3;
  return { pinned: all.slice(0, held), scrolled: all.slice(held) };
}
const template = (columns: Column[]) => columns.map((c) => c.width).join(" ");
const ALIGN = { left: "justify-start text-left", right: "justify-end text-right", center: "justify-center text-center" };

interface TableProps {
  /** The stats there are (see offeredMetrics) — none, before they're in. */
  metrics: StatMetric[];
  sort: TableSort;
  /** From laptop width up: the player's name and value held still with him (see splitColumns). */
  wide: boolean;
}

/**
 * The table's header: every column's name, tapped to sort by it (tapped again, the other way) — the one sorted by lit,
 * with its arrow. A stat for one position alone named in that position's color. The scrolled columns' names move
 * across with the rows' (see useTableScroll), their scrollbar under them.
 */
export function ValueTableHead({ metrics, sort, wide, onSort, scroll }: TableProps & { onSort: (key: string) => void; scroll: (el: HTMLDivElement | null) => void }) {
  const { pinned, scrolled } = splitColumns(metrics, wide);
  const head = (c: Column) => {
    if (!c.sortKey) return <span key={c.key} />;
    const on = sort.key === c.sortKey;
    return (
      <button
        key={c.key}
        type="button"
        onClick={() => onSort(c.sortKey!)}
        title={c.title}
        aria-pressed={on}
        className={`flex truncate px-1 py-1 text-[0.5625rem] font-bold uppercase tracking-wide transition-colors ${ALIGN[c.align ?? "right"]} ${
          on ? "text-ink-primary underline decoration-2 underline-offset-4" : `${c.color ?? "text-ink-muted"} hover:text-ink-primary`
        }`}
      >
        {c.label}
        {on ? (sort.asc ? " ▴" : " ▾") : ""}
      </button>
    );
  };
  return (
    <div className={`flex items-end border-b border-ink-primary/60 ${NAME_COL_VAR}`}>
      <div className="grid shrink-0 items-end" style={{ gridTemplateColumns: template(pinned) }}>
        {pinned.map(head)}
      </div>
      <div ref={scroll} className="min-w-0 flex-1 overflow-x-auto [scrollbar-width:thin]">
        <div className="grid w-max min-w-full items-end" style={{ gridTemplateColumns: template(scrolled) }}>
          {scrolled.map(head)}
        </div>
      </div>
    </div>
  );
}

/**
 * The players one to a line, every stat in line with him: the columns held still at the left (see splitColumns) and
 * beside them the rest, scrolled across past what fits (see useTableScroll) — a stat's cell empty where it isn't one
 * for his position, a dash where it is but he has none of it. Either half of his line opens his card.
 */
export function ValueTableBody({
  rows,
  idOf,
  onOpen,
  metrics,
  totalsOf,
  sort,
  wide,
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
  const { pinned, scrolled } = splitColumns(metrics, wide);
  const cells = rows.map((row): Cell => {
    const playerId = idOf(row.player);
    return { row, playerId, totals: totalsOf(playerId), mark: playerId ? (marks[playerId] ?? null) : null };
  });
  // A half of a player's line: his card opened from it, where Sleeper knows him (tabbed to once, by its first half).
  const line = (c: Cell, columns: Column[], tabbed: boolean) => {
    const className = "grid h-8 w-full items-center border-b border-border text-left";
    const shown = columns.map((col) => (
      <span key={col.key} className={`flex min-w-0 items-center px-1 ${ALIGN[col.align ?? "right"]}`}>
        {col.cell(c, col.sortKey === sort.key)}
      </span>
    ));
    return c.playerId ? (
      <button type="button" tabIndex={tabbed ? undefined : -1} onClick={() => onOpen(c.row, c.playerId!)} className={className} style={{ gridTemplateColumns: template(columns) }}>
        {shown}
      </button>
    ) : (
      <div className={className} style={{ gridTemplateColumns: template(columns) }}>
        {shown}
      </div>
    );
  };
  const keyOf = (c: Cell) => `${c.row.player.position}-${c.row.player.name}`;
  const titleOf = (c: Cell) => {
    const team = teamOf(c.row.player);
    return `${c.row.player.name} · ${c.row.player.position}${team ? ` · ${team}` : ""} · ${c.row.grade.toFixed(2)}`;
  };
  return (
    <div className={`flex ${NAME_COL_VAR}`}>
      <ul className="flex shrink-0 flex-col">
        {cells.map((c) => (
          <li key={keyOf(c)} title={titleOf(c)}>
            {line(c, pinned, true)}
          </li>
        ))}
      </ul>
      <div ref={scroll} className="min-w-0 flex-1 overflow-x-auto [scrollbar-width:none] [touch-action:pan-x_pan-y] [&::-webkit-scrollbar]:hidden">
        <ul className="flex w-max min-w-full flex-col">
          {cells.map((c) => (
            <li key={keyOf(c)}>{line(c, scrolled, false)}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
