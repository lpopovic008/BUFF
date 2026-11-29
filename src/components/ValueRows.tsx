"use client";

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
 * The season stats each position's row shows, in order (see STAT_METRICS): how much he scores first, then how he's
 * used, then what he does with it — the advanced ones (snap share, depth of target, yards after the catch, red-zone
 * looks) among them.
 */
const ROW_STATS: Record<string, string[]> = {
  QB: ["ppg", "pts", "gp", "papg", "cmp", "pypg", "ypa", "ptd", "int", "tdint", "rypg", "rtd"],
  RB: ["ppg", "pts", "gp", "snaps", "tpg", "apg", "ypc", "rypg", "rtd", "rza", "tgpg", "rpg", "recypg", "ypt", "scrim", "tds"],
  WR: ["ppg", "pts", "gp", "snaps", "tgpg", "rpg", "catch", "recypg", "ypr", "yptgt", "adot", "yac", "rectd", "rzt"],
  TE: ["ppg", "pts", "gp", "snaps", "tgpg", "rpg", "catch", "recypg", "ypr", "yptgt", "adot", "yac", "rectd", "rzt"],
};

/**
 * The players one to a row, packed: his rank, his headshot, his name (his position and rank there, team and age under
 * it), his value in bold, then his season — every stat his position's row shows (see ROW_STATS), each its short name
 * over its number, the one sorted by first and lit. Wide enough, the stats run on beside him; narrower (a phone), on
 * a line of their own under him.
 */
export function ValueRows({
  rows,
  idOf,
  onOpen,
  metrics,
  totalsOf,
  sortMetric,
  marks,
}: {
  rows: ValueRow[];
  idOf: (player: PlayerValue) => string | null;
  onOpen: (row: ValueRow, playerId: string) => void;
  /** The stats there are (see offeredMetrics) — none, before they're in. */
  metrics: StatMetric[];
  totalsOf: (playerId: string | null) => SeasonTotals | undefined;
  /** The stat the players are sorted by, if one is. */
  sortMetric: StatMetric | null;
  marks: Record<string, PlayerMark>;
}) {
  if (rows.length === 0) {
    return <p className="py-8 text-center text-sm text-ink-secondary">No players match.</p>;
  }
  const byId = new Map(metrics.map((m) => [m.id, m]));
  const statsFor = (position: string): StatMetric[] => {
    const own = (ROW_STATS[position] ?? []).flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []));
    if (!sortMetric || !ROW_STATS[position]) return own;
    return [sortMetric, ...own.filter((m) => m.id !== sortMetric.id)];
  };
  return (
    <div className="@container">
      <ul className="flex flex-col">
        {rows.map((row) => {
          const { player, grade, rank, positionRank } = row;
          const playerId = idOf(player);
          const team = teamOf(player);
          const totals = totalsOf(playerId);
          const mark = playerId ? (marks[playerId] ?? null) : null;
          const stats = statsFor(player.position);
          const body = (
            <>
              <span className="w-6 shrink-0 text-right text-[0.6875rem] tabular-nums text-ink-muted">{rank}</span>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden border border-border">
                <CardFace player={player} playerId={playerId} small />
              </span>
              <span className="flex min-w-0 flex-1 flex-col @lg:w-36 @lg:flex-none">
                <span className="truncate text-sm font-semibold leading-tight text-ink-primary">{player.name}</span>
                <span className="flex items-baseline gap-1.5 truncate text-[0.6875rem] leading-tight text-ink-muted">
                  <span className={`font-bold ${POSITION_TEXT_COLOR[player.position] ?? "text-ink-secondary"}`}>
                    {player.position}
                    {positionRank ?? ""}
                  </span>
                  {team ? <span>{team}</span> : null}
                  {player.age ? <span className="tabular-nums">{player.age.toFixed(1)}</span> : null}
                  {mark ? (
                    <span className={`font-extrabold uppercase ${mark === "buy" ? "text-status-good" : "text-status-critical"}`}>{mark}</span>
                  ) : null}
                </span>
              </span>
              <span className="shrink-0 text-right text-xl font-extrabold leading-none tabular-nums text-ink-primary" title={grade.toFixed(2)}>
                {shownGrade(grade)}
              </span>
              {stats.length > 0 ? (
                <dl className="grid basis-full grid-cols-[repeat(auto-fill,minmax(3rem,1fr))] gap-x-2 gap-y-1 pl-[4.75rem] @lg:min-w-0 @lg:flex-1 @lg:basis-auto @lg:pl-2">
                  {stats.map((m) => {
                    const v = totals ? m.of(totals) : null;
                    const lit = m.id === sortMetric?.id;
                    return (
                      <div key={m.id} className="min-w-0" title={m.label}>
                        <dt className={`truncate text-[0.5625rem] font-semibold uppercase leading-tight tracking-wide ${lit ? "text-ink-primary" : "text-ink-muted"}`}>{m.short}</dt>
                        <dd className={`text-xs tabular-nums leading-tight ${lit ? "font-extrabold text-ink-primary" : "font-semibold text-ink-secondary"}`}>
                          {v === null ? "–" : formatStat(m, v)}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              ) : null}
            </>
          );
          const rowClass = "flex w-full flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border py-2 text-left @lg:flex-nowrap";
          return (
            <li key={`${player.position}-${player.name}`} title={`${player.name} · ${player.position}${team ? ` · ${team}` : ""} · ${grade.toFixed(2)}`}>
              {playerId ? (
                <button type="button" onClick={() => onOpen(row, playerId)} className={`${rowClass} transition-colors hover:bg-ink-primary/5`}>
                  {body}
                </button>
              ) : (
                <div className={rowClass}>{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
