// A league's playoff brackets as they stood at a given week (see playoffBracket), read from the league itself: its own
// brackets wherever it has them (Sleeper's winners and losers brackets — their pairings, byes and placement games,
// however the league set them up), its seeds as the league seeds them (division winners first), its rounds as long as
// its games show. The winners bracket splits in two (see bracketPart): the games still for 1st, and the rest — the
// 3rd and 5th place games and the games that lead to them. Only where a league has no winners bracket yet (before
// its playoffs start) is one made up: the usual one the standings would make — and it says so.

import type { SleeperBracketMatch } from "./sleeper";

/** A team in the bracket: its seed and name, and its points in the game (none before it's played). */
export interface BracketTeam {
  rosterId: number;
  seed: number;
  teamName: string;
  points: number | null;
}

/** One of a game's two spots: the team in it (none yet), and where it comes from while it's not known ("Winner of 4/5"). */
export interface BracketSpot {
  team: BracketTeam | null;
  from?: string;
}

/** A game: its two spots, who won (none yet), and the place it's for besides the title ("3rd place"). */
export interface BracketGame {
  id: string;
  spots: [BracketSpot, BracketSpot];
  winner: number | null;
  note?: string;
  /** On the way to the bracket's top place ("title": in the winners bracket, 1st), or to a lower one ("placement"). */
  path?: "title" | "placement";
}

/** A round: its name, the weeks it's played in, and its games. */
export interface BracketRound {
  round: number;
  name: string;
  weeks: number[];
  games: BracketGame[];
}

export interface PlayoffBracket {
  /** Who's in it is projected from the standings as they were that week, not the league's actual seeds. */
  projected: boolean;
  /** The league had no bracket of its own to read: this is the usual one its standings would make. */
  standard: boolean;
  /** The week it's as of. */
  asOfWeek: number;
  startWeek: number;
  rounds: BracketRound[];
  /** The seeds who sit out the first round. */
  byes: BracketTeam[];
}

/** A team in the standings, in order (best first): its roster, name, and division (0: none). */
export interface StandingTeam {
  rosterId: number;
  teamName: string;
  division?: number;
}

/** A bracket game as Sleeper has it, with where each of its teams comes from (`{ w: m }` the winner of game m, `{ l: m }` its loser). */
export type BracketMatch = SleeperBracketMatch;

/** Each round's name, counting back from the final (`final`): Championship, Semifinals, Quarterfinals (from 4 rounds), else "Round n". */
export function roundName(round: number, rounds: number, final = "Championship"): string {
  if (round === rounds) return final;
  if (round === rounds - 1) return "Semifinals";
  if (round === rounds - 2 && round > 1) return "Quarterfinals";
  return `Round ${round}`;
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
 * The league's seeding of its standings (best first): with divisions, each division's best team seeded first (in
 * the standings' order), then everyone else in theirs; without, the standings as they are.
 */
export function seedTeams(standings: StandingTeam[]): StandingTeam[] {
  const divisions = new Set(standings.map((t) => t.division ?? 0).filter((d) => d > 0));
  if (divisions.size < 2) return standings;
  const winners = standings.filter((t, i) => (t.division ?? 0) > 0 && standings.findIndex((o) => o.division === t.division) === i);
  return [...winners, ...standings.filter((t) => !winners.includes(t))];
}

/** A round's name short enough to point at one of its games in a narrow bracket ("SF #1"). */
function shortRound(round: number, rounds: number): string {
  const name = roundName(round, rounds);
  return round === rounds ? "Final" : name === "Semifinals" ? "SF" : name === "Quarterfinals" ? "QF" : `Rd ${round}`;
}

/**
 * How many weeks each of `rounds` rounds lasts: as the league's games show where they've been played by `week` — a
 * game's two teams meeting again the week after its first means two-week rounds — else as its setting has it
 * (`roundType`: 0 a week each, 1 a two-week championship, 2 two weeks each).
 */
function roundLengths(
  rounds: number,
  firstWeek: number,
  roundType: number,
  games: BracketMatch[],
  met: (a: number, b: number, week: number) => boolean | null
): number[] {
  const lengths = Array.from({ length: rounds }, (_, i) => (roundType === 2 || (roundType === 1 && i === rounds - 1) ? 2 : 1));
  let first = firstWeek;
  for (let r = 1; r <= rounds; r++) {
    const pairs = games.filter((g) => g.r === r && g.t1 != null && g.t2 != null && (g.p == null || g.p === 1));
    const again = pairs.map((g) => (met(g.t1!, g.t2!, first) ? met(g.t1!, g.t2!, first + 1) : null)).filter((v): v is boolean => v !== null);
    if (again.length) {
      lengths[r - 1] = again.some(Boolean) ? 2 : 1;
      // A round seen to run two weeks means every round does — the rounds not played yet too.
      if (lengths[r - 1] === 2) for (let later = r; later < rounds; later++) lengths[later] = 2;
    }
    first += lengths[r - 1];
  }
  return lengths;
}

/**
 * The bracket as it stood at week `week`.
 *
 * With the league's own bracket (`bracket`): its games as it has them, each spot's team its own once the round
 * before it was over by `week` (the first round's, and the byes', from the start of the playoffs) — before the
 * playoffs, each seeded spot filled by the team the standings then (`seedsThen`) had at that seed, the seed it holds
 * in the league's final seeding (`seedsFinal`) — else where it comes from ("Winner of 4/5"); its points
 * (`pointsOf`) once it's been played, its winner once it's over.
 *
 * Without one: the usual bracket of `playoffTeams` the standings then would make — byes for the top seeds to fill it
 * out, the rest paired 1 v the lowest and so on.
 */
export function playoffBracket({
  kind = "winners",
  week,
  startWeek,
  playoffTeams,
  roundType = 0,
  seedsThen,
  seedsFinal = seedsThen,
  bracket,
  met = () => null,
  pointsOf,
}: {
  /** The winners bracket, or the losers bracket the teams that missed the playoffs play out (its places after theirs). */
  kind?: "winners" | "losers";
  week: number;
  startWeek: number;
  playoffTeams: number;
  roundType?: number;
  /** The league's seeding (see seedTeams) as the standings were at `week` — the regular season's end, from then on. */
  seedsThen: StandingTeam[];
  /** Its seeding as the regular season ended, which its own bracket was made from. */
  seedsFinal?: StandingTeam[];
  bracket: BracketMatch[];
  /** Whether two teams played each other in a week — none where the week's not in. */
  met?: (a: number, b: number, week: number) => boolean | null;
  /** A team's points in a week, none where it didn't play (or the week's not in). */
  pointsOf: (rosterId: number, week: number) => number | null;
}): PlayoffBracket | null {
  if (startWeek < 1) return null;
  const projected = week < startWeek;
  const seedThen = new Map(seedsThen.map((s, i) => [s.rosterId, { seed: i + 1, teamName: s.teamName }]));
  const finalSeed = new Map(seedsFinal.map((s, i) => [s.rosterId, i + 1]));
  const teamThen = (rosterId: number, points: number | null = null): BracketTeam | null => {
    const s = seedThen.get(rosterId);
    return s ? { rosterId, seed: s.seed, teamName: s.teamName, points } : null;
  };

  // ---- The league's own bracket. ----
  if (bracket.length > 0) {
    const rounds = Math.max(...bracket.map((m) => m.r));
    // The losers bracket's places come after every playoff team's (its 1st is 7th of 12 with six in the playoffs).
    const offset = kind === "losers" ? playoffTeams : 0;
    // Its first week: the playoffs' first, unless its first round's teams are seen playing each other a week or two on.
    const firstPairs = bracket.filter((m) => m.r === 1 && m.t1 != null && m.t2 != null);
    const firstWeek = [0, 1, 2].map((k) => startWeek + k).find((w) => firstPairs.some((m) => met(m.t1!, m.t2!, w))) ?? startWeek;
    const lengths = roundLengths(rounds, firstWeek, roundType, bracket, met);
    const weeksOf = (r: number) => {
      const first = firstWeek + lengths.slice(0, r - 1).reduce((a, b) => a + b, 0);
      return Array.from({ length: lengths[r - 1] }, (_, i) => first + i);
    };
    const over = (r: number) => Math.max(...weeksOf(r)) <= week;
    const byId = new Map(bracket.map((m) => [m.m, m]));
    const sourced = bracket.some((m) => m.t1_from != null || m.t2_from != null);
    // The games on the way to the bracket's top place: its final, and the games whose winners go on to one of them.
    // (Without where each spot comes from, as another site's bracket has it: the games for no lower place whose
    // teams hadn't lost earlier in it.)
    const titlePath = new Set<number>();
    if (sourced) {
      const queue = bracket.filter((m) => m.p === 1 || (m.p == null && m.r === rounds)).map((m) => m.m);
      while (queue.length) {
        const id = queue.pop()!;
        if (titlePath.has(id)) continue;
        titlePath.add(id);
        const m = byId.get(id);
        for (const from of [m?.t1_from, m?.t2_from]) if (from?.w != null) queue.push(from.w);
      }
    } else {
      const lostBefore = (team: number | null, r: number) => team != null && bracket.some((g) => g.r < r && g.l === team);
      for (const m of bracket) if ((m.p == null || m.p === 1) && !lostBefore(m.t1, m.r) && !lostBefore(m.t2, m.r)) titlePath.add(m.m);
    }
    // The place a game's for: its own, or (one that leads to a place game) the place its winner goes on to play for.
    const place = (m: BracketMatch): number | null => {
      for (let g: BracketMatch | undefined = m, hops = 0; g && hops < rounds; hops++) {
        if (g.p != null) return g.p + offset;
        const id: number = g.m;
        g = bracket.find((n) => n.t1_from?.w === id || n.t2_from?.w === id);
      }
      return null;
    };
    const note = (m: BracketMatch): string | undefined => {
      // The winners bracket's final is the title's own; every other place is named.
      if (titlePath.has(m.m) && (kind === "winners" || m.p == null)) return undefined;
      const p = place(m);
      if (p == null) return undefined;
      return m.p != null ? `${ordinalPlace(p)} place` : `${ordinalPlace(p)} place semifinal`;
    };
    // The team at a seed in the standings that week (before the playoffs, who'd be in a seeded spot).
    const atSeed = (seed: number) => (seed >= 1 && seed <= seedsThen.length ? teamThen(seedsThen[seed - 1].rosterId) : null);
    // A game told apart by its teams' seeds while they're known ("4/5"), else by its round and number.
    const label = (m: BracketMatch): string => {
      const seeds = [m.t1, m.t2].map((t) => (t != null && !projected ? finalSeed.get(t) : null));
      return seeds.every((s) => s != null) ? `${seeds[0]}/${seeds[1]}` : `${shortRound(m.r, rounds)} #${bracket.filter((g) => g.r === m.r && g.m <= m.m).length}`;
    };
    const spot = (m: BracketMatch, rosterId: number | null, from: { w?: number; l?: number } | null | undefined, points: (id: number) => number | null): BracketSpot => {
      const source = from?.w != null ? byId.get(from.w) : from?.l != null ? byId.get(from.l) : undefined;
      const where = source ? `${from?.w != null ? "Winner" : "Loser"} of ${label(source)}` : undefined;
      // A spot filled from another game: its team once that game was over by then.
      if (source) {
        if (projected || rosterId == null || !over(source.r)) return { team: null, from: where };
        return { team: teamThen(rosterId, points(rosterId)), from: where };
      }
      // A seeded spot (a first-round team's, or a bye's): before the playoffs, whoever held that seed then.
      if (rosterId == null) return { team: null };
      if (projected) {
        const seed = finalSeed.get(rosterId);
        return { team: seed != null ? atSeed(seed) : null };
      }
      // (Without where it came from, as another site's bracket has it: its team once the round before was over.)
      return { team: m.r === 1 || over(m.r - 1) ? teamThen(rosterId, points(rosterId)) : null };
    };
    const out: BracketRound[] = [];
    for (let r = 1; r <= rounds; r++) {
      const weeks = weeksOf(r);
      const played = weeks.filter((w) => w <= week);
      const points = (rosterId: number) => (projected || !played.length ? null : played.reduce((sum, w) => sum + (pointsOf(rosterId, w) ?? 0), 0));
      const games = bracket
        .filter((m) => m.r === r)
        .sort((a, b) => (a.p ?? 1) - (b.p ?? 1) || a.m - b.m)
        .map((m) => ({
          id: `m${m.m}`,
          spots: [spot(m, m.t1, m.t1_from, points), spot(m, m.t2, m.t2_from, points)] as [BracketSpot, BracketSpot],
          winner: !projected && over(r) && m.w != null ? m.w : null,
          note: note(m),
          path: titlePath.has(m.m) ? ("title" as const) : ("placement" as const),
        }));
      // (A first round of four games for the title, two rounds out, is the quarterfinals — not with byes.)
      const name = r === 1 && rounds === 3 && games.filter((g) => g.path === "title").length === 4 ? "Quarterfinals" : roundName(r, rounds, kind === "losers" ? "Final" : "Championship");
      out.push({ round: r, name, weeks, games });
    }
    // The byes: the seeded spots past the first round — where the bracket says where each spot comes from, those
    // that come from no game; else (another site's) the second round's teams who didn't play in the first.
    const firstIds = new Set(bracket.filter((m) => m.r === 1).flatMap((m) => [m.t1, m.t2]));
    const byeIds = sourced
      ? bracket.filter((m) => m.r > 1).flatMap((m) => [m.t1_from == null ? m.t1 : null, m.t2_from == null ? m.t2 : null])
      : bracket.filter((m) => m.r === 2).flatMap((m) => [m.t1, m.t2]);
    const byes = [...new Set(byeIds)]
      .filter((id): id is number => id != null && !firstIds.has(id))
      .map((id) => (projected ? atSeed(finalSeed.get(id) ?? 0) : teamThen(id)))
      .filter((t): t is BracketTeam => t !== null)
      .sort((a, b) => a.seed - b.seed);
    return { projected, standard: false, asOfWeek: week, startWeek, rounds: out, byes };
  }

  // ---- No bracket of its own yet: the usual one its standings would make (a winners bracket's only). ----
  if (kind === "losers") return null;
  const n = Math.min(playoffTeams, seedsThen.length);
  if (n < 2) return null;
  const rounds = Math.max(1, Math.ceil(Math.log2(n)));
  const lengths = Array.from({ length: rounds }, (_, i) => (roundType === 2 || (roundType === 1 && i === rounds - 1) ? 2 : 1));
  const weeksOf = (r: number) => {
    const first = startWeek + lengths.slice(0, r - 1).reduce((a, b) => a + b, 0);
    return Array.from({ length: lengths[r - 1] }, (_, i) => first + i);
  };
  const order = seedOrder(2 ** rounds);
  const bySeed = (seed: number) => (seed <= n ? teamThen(seedsThen[seed - 1].rosterId) : null);
  const firstGames: BracketGame[] = [];
  const byes: BracketTeam[] = [];
  // Who's in each spot of the second round: a seed with a bye, or where it comes from.
  let spots: BracketSpot[] = Array.from({ length: order.length / 2 }, (_, i) => {
    const [a, b] = [order[2 * i], order[2 * i + 1]];
    if (b > n) {
      const t = bySeed(a);
      if (t) byes.push(t);
      return { team: t };
    }
    firstGames.push({ id: `p${a}-${b}`, spots: [{ team: bySeed(a) }, { team: bySeed(b) }], winner: null });
    return { team: null, from: `Winner of ${a}/${b}` };
  });
  const out: BracketRound[] = [{ round: 1, name: roundName(1, rounds), weeks: weeksOf(1), games: firstGames }];
  for (let r = 2; r <= rounds; r++) {
    const games: BracketGame[] = [];
    for (let i = 0; i < spots.length; i += 2) games.push({ id: `p${r}-${i / 2}`, spots: [spots[i], spots[i + 1] ?? { team: null }], winner: null });
    out.push({ round: r, name: roundName(r, rounds), weeks: weeksOf(r), games });
    spots = games.map((_, k) => ({ team: null, from: `Winner of ${shortRound(r, rounds)} #${k + 1}` }));
  }
  return { projected: true, standard: true, asOfWeek: week, startWeek, rounds: out, byes };
}

/** A place in words: 3rd, 5th, 7th. */
function ordinalPlace(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}

/** A spot in a bracket's text: "(3) Hurts So Good", its points after it once it's played — or where it comes from, or "TBD". */
function spotText(spot: BracketSpot): string {
  const t = spot.team;
  if (!t) return spot.from ?? "TBD";
  return `(${t.seed}) ${t.teamName}${t.points != null ? ` ${t.points.toFixed(2)}` : ""}`;
}

/** What a bracket's as of, in words. */
export function bracketCaption(bracket: PlayoffBracket): string {
  if (!bracket.projected) return `As of week ${bracket.asOfWeek}`;
  return bracket.standard
    ? `Projected from the standings after week ${bracket.asOfWeek} — the league sets its bracket when the playoffs start`
    : `If the season ended after week ${bracket.asOfWeek}`;
}

/**
 * One part of a bracket: its games still for 1st ("title", with the byes), or the rest ("placement": the 3rd and 5th
 * place games and those that lead to them), each round named by its weeks — none if it has no such games.
 */
export function bracketPart(bracket: PlayoffBracket | null, part: "title" | "placement"): PlayoffBracket | null {
  if (!bracket) return null;
  const rounds = bracket.rounds
    .map((r) => ({ ...r, games: r.games.filter((g) => (g.path ?? "title") === part) }))
    .filter((r) => r.games.length > 0)
    .map((r) => (part === "placement" ? { ...r, name: weeksName(r.weeks) } : r));
  if (!rounds.length) return null;
  return { ...bracket, rounds, byes: part === "title" ? bracket.byes : [] };
}

/** A round's weeks in words: "Week 16", "Weeks 17–18". */
export function weeksName(weeks: number[]): string {
  return weeks.length > 1 ? `Weeks ${weeks[0]}–${weeks[weeks.length - 1]}` : `Week ${weeks[0]}`;
}

/** What each bracket section says before there's a bracket to show. */
export const NO_BRACKET = {
  winners: "The playoff bracket shows here once the league's standings are in.",
  mid: "The 3rd and 5th place games show here once the league sets its playoff bracket.",
  losers: "The losers bracket shows here once the league sets it.",
} as const;

/** The bracket as lines of text, for the write-up's text and its image: what it's as of, then each round and its games. */
export function playoffBracketText(bracket: PlayoffBracket | null, empty: string = NO_BRACKET.winners): string {
  if (!bracket) return empty;
  const lines = [`${bracketCaption(bracket)}:`];
  bracket.rounds.forEach((round, i) => {
    const weeks = weeksName(round.weeks);
    lines.push("", round.name === weeks ? weeks : `${round.name} · ${weeks}`);
    for (const g of round.games) {
      const winner = g.spots.find((s) => s.team && s.team.rosterId === g.winner)?.team;
      lines.push(`${g.note ? `${g.note}: ` : ""}${spotText(g.spots[0])} vs ${spotText(g.spots[1])}${winner ? ` → ${winner.teamName}` : ""}`);
    }
    if (i === 0 && bracket.byes.length) lines.push(`Byes: ${bracket.byes.map((t) => `(${t.seed}) ${t.teamName}`).join(", ")}`);
  });
  return lines.join("\n");
}
