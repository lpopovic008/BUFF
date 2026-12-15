// A league's playoff bracket as it stood at a given week (see playoffBracket): before the playoffs, the bracket the
// standings would make if the regular season ended that week; once they're under way, the league's own bracket with
// only what had been decided by then — the games played, who'd won them, who'd gone through to the next round.

import type { SleeperBracketMatch } from "./sleeper";

/** A team in the bracket: its seed and name, and its points in the game (none before it's played). */
export interface BracketTeam {
  rosterId: number;
  seed: number;
  teamName: string;
  points: number | null;
}

/** A game: its two teams (none yet: still to be decided), who won (none yet), and what it's for, if not the title. */
export interface BracketGame {
  id: string;
  teams: [BracketTeam | null, BracketTeam | null];
  winner: number | null;
  /** "3rd place" for the game between the semifinals' losers. */
  note?: string;
}

/** A round: its name, the weeks it's played in, and its games. */
export interface BracketRound {
  round: number;
  name: string;
  weeks: number[];
  games: BracketGame[];
}

export interface PlayoffBracket {
  /** The bracket the standings would make (before the playoffs), not the league's own. */
  projected: boolean;
  /** The week it's as of. */
  asOfWeek: number;
  startWeek: number;
  rounds: BracketRound[];
  /** The top seeds who sit out the first round. */
  byes: BracketTeam[];
}

/** A seed in standings order: the team's roster and name. */
export interface Seed {
  rosterId: number;
  teamName: string;
}

/** Each round's name, counting back from the final: Championship, Semifinals, Quarterfinals (from 4 rounds), else "Round n". */
export function roundName(round: number, rounds: number): string {
  if (round === rounds) return "Championship";
  if (round === rounds - 1) return "Semifinals";
  if (round === rounds - 2 && round > 1) return "Quarterfinals";
  return `Round ${round}`;
}

/**
 * The weeks round `round` (of `rounds`) is played in, the playoffs starting at `startWeek`: one week each (Sleeper's
 * round type 0), two weeks each (1), or one each but two for the championship (2).
 */
export function roundWeeks(round: number, rounds: number, startWeek: number, roundType: number): number[] {
  if (roundType === 1) return [startWeek + 2 * (round - 1), startWeek + 2 * (round - 1) + 1];
  const week = startWeek + round - 1;
  return roundType === 2 && round === rounds ? [week, week + 1] : [week];
}

/** The usual bracket order of `size` seeds, so the top two can only meet in the final: 1, 8, 4, 5, 2, 7, 3, 6 for eight. */
export function seedOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const n = order.length * 2;
    order = order.flatMap((s) => [s, n + 1 - s]);
  }
  return order;
}

/**
 * The bracket as it stood at week `week`: before the playoffs (or without the league's own bracket), the one the
 * standings then (`seeds`, best first) would make — `playoffTeams` of them, the top ones given byes to fill it out,
 * paired 1 v the lowest and so on; else the league's own (`bracket`, Sleeper's winners bracket), each game's teams
 * shown once the round before it was over by `week`, its points (`pointsOf`) once it's been played, and who won once
 * it's over — the title game and the game for 3rd, no others.
 */
export function playoffBracket({
  week,
  startWeek,
  playoffTeams,
  roundType = 0,
  seeds,
  bracket,
  pointsOf,
}: {
  week: number;
  startWeek: number;
  playoffTeams: number;
  roundType?: number;
  seeds: Seed[];
  bracket: SleeperBracketMatch[];
  /** A team's points in a week, none where it didn't play (or the week's not in). */
  pointsOf: (rosterId: number, week: number) => number | null;
}): PlayoffBracket | null {
  const n = Math.min(playoffTeams, seeds.length);
  if (n < 2 || startWeek < 1) return null;
  const seedOf = new Map(seeds.map((s, i) => [s.rosterId, { seed: i + 1, teamName: s.teamName }]));
  const team = (rosterId: number, points: number | null = null): BracketTeam | null => {
    const s = seedOf.get(rosterId);
    return s ? { rosterId, seed: s.seed, teamName: s.teamName, points } : null;
  };

  // The league's own, once the playoffs have started and there is one.
  const main = bracket.filter((m) => m.p == null || m.p === 1 || m.p === 3);
  if (week >= startWeek && main.length > 0) {
    const rounds = Math.max(...main.map((m) => m.r));
    const last = (r: number) => Math.max(...roundWeeks(r, rounds, startWeek, roundType));
    const out: BracketRound[] = [];
    for (let r = 1; r <= rounds; r++) {
      const weeks = roundWeeks(r, rounds, startWeek, roundType);
      // Its teams known once the round before it's over; its points once a week of it's played; its winner once it's over.
      const known = r === 1 || last(r - 1) <= week;
      const played = weeks.filter((w) => w <= week);
      const over = last(r) <= week;
      const points = (rosterId: number) => (played.length ? played.reduce((sum, w) => sum + (pointsOf(rosterId, w) ?? 0), 0) : null);
      const games = main
        .filter((m) => m.r === r)
        .sort((a, b) => (a.p ?? 1) - (b.p ?? 1) || a.m - b.m)
        .map((m) => ({
          id: `m${m.m}`,
          teams: [known && m.t1 != null ? team(m.t1, points(m.t1)) : null, known && m.t2 != null ? team(m.t2, points(m.t2)) : null] as [BracketTeam | null, BracketTeam | null],
          winner: over && m.w != null ? m.w : null,
          note: m.p === 3 ? "3rd place" : undefined,
        }));
      out.push({ round: r, name: roundName(r, rounds), weeks, games });
    }
    // The seeds who sit out the first round: as many as fill the bracket out to a power of two, the best not playing in it.
    const inFirst = new Set(main.filter((m) => m.r === 1).flatMap((m) => [m.t1, m.t2]));
    const byes = seeds
      .slice(0, n)
      .filter((s) => !inFirst.has(s.rosterId))
      .slice(0, Math.max(0, 2 ** Math.ceil(Math.log2(n)) - n))
      .flatMap((s) => team(s.rosterId) ?? []);
    return { projected: false, asOfWeek: week, startWeek, rounds: out, byes };
  }

  // The one the standings would make: the top seeds given byes to fill a bracket of a power of two, the rest paired
  // in its usual order; every round after the first still to be decided, but for the seeds who sat out the first.
  const rounds = Math.max(1, Math.ceil(Math.log2(n)));
  const order = seedOrder(2 ** rounds);
  const pairs = Array.from({ length: order.length / 2 }, (_, i) => [order[2 * i], order[2 * i + 1]] as const);
  const bySeed = (seed: number) => (seed <= n ? team(seeds[seed - 1].rosterId) : null);
  const firstGames: BracketGame[] = [];
  const byes: BracketTeam[] = [];
  // Who's in each spot of the second round: a seed with a bye, or none (the winner of a first-round game).
  const next: (BracketTeam | null)[] = pairs.map(([a, b]) => {
    if (b > n) {
      const t = bySeed(a);
      if (t) byes.push(t);
      return t;
    }
    firstGames.push({ id: `p${a}-${b}`, teams: [bySeed(a), bySeed(b)], winner: null });
    return null;
  });
  const out: BracketRound[] = [{ round: 1, name: roundName(1, rounds), weeks: roundWeeks(1, rounds, startWeek, roundType), games: firstGames }];
  let spots = next;
  for (let r = 2; r <= rounds; r++) {
    const games: BracketGame[] = [];
    for (let i = 0; i < spots.length; i += 2) games.push({ id: `p${r}-${i / 2}`, teams: [spots[i] ?? null, spots[i + 1] ?? null], winner: null });
    out.push({ round: r, name: roundName(r, rounds), weeks: roundWeeks(r, rounds, startWeek, roundType), games });
    spots = games.map(() => null);
  }
  return { projected: true, asOfWeek: week, startWeek, rounds: out, byes };
}

/** A team in a bracket's text: "(3) Hurts So Good", its points after it once it's played — or "TBD". */
function teamText(t: BracketTeam | null): string {
  if (!t) return "TBD";
  return `(${t.seed}) ${t.teamName}${t.points != null ? ` ${t.points.toFixed(2)}` : ""}`;
}

/** The bracket as lines of text, for the write-up's text and its image: what it's as of, then each round and its games. */
export function playoffBracketText(bracket: PlayoffBracket | null): string {
  if (!bracket) return "The playoff bracket shows here once the league's standings are in.";
  const lines = [bracket.projected ? `If the season ended after week ${bracket.asOfWeek}:` : `As of week ${bracket.asOfWeek}:`];
  bracket.rounds.forEach((round, i) => {
    const weeks = round.weeks.length > 1 ? `Weeks ${round.weeks[0]}–${round.weeks[round.weeks.length - 1]}` : `Week ${round.weeks[0]}`;
    lines.push("", `${round.name} · ${weeks}`);
    for (const g of round.games) {
      const winner = g.teams.find((t) => t && t.rosterId === g.winner);
      lines.push(`${g.note ? `${g.note}: ` : ""}${teamText(g.teams[0])} vs ${teamText(g.teams[1])}${winner ? ` → ${winner.teamName}` : ""}`);
    }
    if (i === 0 && bracket.byes.length) lines.push(`Byes: ${bracket.byes.map((t) => `(${t.seed}) ${t.teamName}`).join(", ")}`);
  });
  return lines.join("\n");
}
