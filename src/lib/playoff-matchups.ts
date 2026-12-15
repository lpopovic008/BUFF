// A playoff week's matchups as the league's brackets have them. Sleeper's matchups for a playoff week pair teams by
// `matchup_id` the way a regular-season week does, and a team that's out of the playoffs (or resting on a bye) can
// still turn up paired with someone in a game that's no part of either bracket. Here each team is paired only with its
// opponent in a bracket game being played that week — the winners bracket's and the losers bracket's — and every
// other team has no game (`matchup_id` null), as Sleeper shows them.

import type { SleeperBracketMatch, SleeperMatchup } from "./sleeper";

/** The matchup id a bracket game's teams share: the winners bracket's from 1001, the losers bracket's from 2001. */
const ID_BASE = { winners: 1000, losers: 2000 } as const;

/**
 * Week `week`'s matchups (`raw`, as Sleeper has them) paired by the brackets (see the top of the file) — `raw` as it
 * is before the playoffs start (`startWeek`), or where the league has no brackets to read.
 *
 * Which round each bracket's playing that week: as the league's setting has it (`roundType`: 0 a week a round, 1 a
 * two-week championship, 2 two weeks a round, from the playoffs' first week) where Sleeper's own pairings that week
 * bear it out, or none do; else the one they bear out (the latest, should several).
 */
export function pairByBracket(
  raw: SleeperMatchup[],
  week: number,
  startWeek: number,
  roundType: number,
  winners: SleeperBracketMatch[],
  losers: SleeperBracketMatch[]
): SleeperMatchup[] {
  if (startWeek < 1 || week < startWeek || (!winners.length && !losers.length)) return raw;
  const idOf = new Map(raw.map((m) => [m.roster_id, m.matchup_id]));
  const paired = (a: number, b: number) => idOf.get(a) != null && idOf.get(a) === idOf.get(b);
  const opponent = new Map<number, number>();

  for (const [kind, bracket] of [["winners", winners], ["losers", losers]] as const) {
    if (!bracket.length) continue;
    const known = bracket.filter((g) => g.t1 != null && g.t2 != null);
    const rounds = Math.max(...bracket.map((g) => g.r));
    const set = roundOfWeek(week, startWeek, roundType, rounds);
    // The rounds Sleeper's pairings bear out — only those that could be played that week (a round takes a week or
    // two), so teams meeting again by chance can't pass for a later round's game.
    const since = week - startWeek;
    const borne = new Set(known.filter((g) => g.r <= since + 1 && g.r >= Math.ceil((since + 1) / 2) && paired(g.t1!, g.t2!)).map((g) => g.r));
    const round = !borne.size ? set : set != null && borne.has(set) ? set : Math.max(...borne);
    for (const g of known.filter((g) => g.r === round)) {
      opponent.set(g.t1!, ID_BASE[kind] + g.m);
      opponent.set(g.t2!, ID_BASE[kind] + g.m);
    }
  }
  return raw.map((m) => ({ ...m, matchup_id: opponent.get(m.roster_id) ?? null }));
}

/** The round of `rounds` played in `week` by the league's setting (see pairByBracket) — none past the last. */
function roundOfWeek(week: number, startWeek: number, roundType: number, rounds: number): number | null {
  let first = startWeek;
  for (let r = 1; r <= rounds; r++) {
    const length = roundType === 2 || (roundType === 1 && r === rounds) ? 2 : 1;
    if (week < first + length) return r;
    first += length;
  }
  return null;
}
