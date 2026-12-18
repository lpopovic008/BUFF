// The College Football Playoff's bracket, for the Bracket Challenge: twelve teams, seeded 1–12. The four top seeds sit
// out the first round; 5–12 play it on campus (8 v 9, 5 v 12, 7 v 10, 6 v 11), its winners going on to the top seeds
// in the quarterfinals, then the semifinals and the championship. The games come from ESPN's college football
// scoreboard for the postseason (the bowls among them, the playoff's picked out by their names); the bracket's shape
// is fixed, so each game's found its place by the seeds in it.

/** A round of the playoff, first to last. */
export type CfpRound = "first" | "quarter" | "semi" | "final";

export const ROUND_LABEL: Record<CfpRound, string> = { first: "First round", quarter: "Quarterfinals", semi: "Semifinals", final: "Championship" };
/**
 * A round's points: what a right pick in it's worth, at most — doubling round on round. A right pick's worth this much
 * times its team's chance of losing the game, as the sportsbooks had it (see pickWorth): picking a 90% favorite that
 * wins is worth a tenth of it, a 30% underdog that does, seven tenths.
 */
export const ROUND_POINTS: Record<CfpRound, number> = { first: 100, quarter: 200, semi: 400, final: 800 };

/** How a right pick's scored, in a line. */
export const SCORING_RULE = `A right pick scores its round's ${Object.values(ROUND_POINTS).join(" · ")} points times the team's chance of losing, by the sportsbooks' odds at kickoff: a 90% favorite that wins pays a tenth of them, a 30% underdog seven tenths. No line by kickoff: a rough chance from the two teams' odds to win the national title (half, without those). Tied on points, the most points still possible ranks higher; then the tiebreaker closest to the championship's total points.`;

/** A team's chance to win, when there are no odds to go by: a coin flip. */
const EVEN = 0.5;

/** What a right pick of a team with `chance` to win (null: no odds known — even odds) is worth in `round`, in whole
 * points: a game's two teams' worths add up to its round's points. */
export function pickWorth(round: CfpRound, chance: number | null): number {
  return Math.round(ROUND_POINTS[round] * (1 - (chance ?? EVEN)));
}

/** Points as they're shown: whole. */
export const formatBracketPoints = (n: number): string => String(Math.round(n));

/** Where in a bracket's picks its tiebreaker's kept: the championship's total points, as guessed. */
export const TIEBREAKER = "TB";

/** A bracket's tiebreaker guess, if it has one. */
export function tiebreakerOf(picks: BracketPicks): number | null {
  const n = Number(picks[TIEBREAKER]);
  return picks[TIEBREAKER] !== undefined && picks[TIEBREAKER] !== "" && Number.isFinite(n) ? n : null;
}

/** How many of the bracket's games a bracket picks (its tiebreaker not counted). */
export const gamesPicked = (picks: BracketPicks) => BRACKET.filter((b) => picks[b.id]).length;

/** A place in the bracket: a game, and the two places (or seeds) its teams come from. */
export interface BracketSlot {
  id: string;
  round: CfpRound;
  /** Where its two teams come from, top then bottom: a seed (a team in from the start), or another slot's winner. */
  from: [number | string, number | string];
}

/** The bracket, its slots in round order: the left half (1, 8/9, 4, 5/12) over the right (2, 7/10, 3, 6/11). */
export const BRACKET: BracketSlot[] = [
  { id: "FR1", round: "first", from: [8, 9] },
  { id: "FR2", round: "first", from: [5, 12] },
  { id: "FR3", round: "first", from: [7, 10] },
  { id: "FR4", round: "first", from: [6, 11] },
  { id: "QF1", round: "quarter", from: [1, "FR1"] },
  { id: "QF2", round: "quarter", from: [4, "FR2"] },
  { id: "QF3", round: "quarter", from: [2, "FR3"] },
  { id: "QF4", round: "quarter", from: [3, "FR4"] },
  { id: "SF1", round: "semi", from: ["QF1", "QF2"] },
  { id: "SF2", round: "semi", from: ["QF3", "QF4"] },
  { id: "F", round: "final", from: ["SF1", "SF2"] },
];
const SLOT = new Map(BRACKET.map((s) => [s.id, s]));

export interface CfpTeam {
  id: string;
  /** "Ohio State". */
  name: string;
  /** "OSU". */
  abbr: string;
  logo: string | null;
  /** The playoff seed, 1–12, once known. */
  seed: number | null;
  /** Where it's ranked (the playoff committee's ranking, as ESPN has it), for working out seeds it doesn't give. */
  rank: number | null;
}

export interface CfpGame {
  id: string;
  round: CfpRound;
  /** The game's name: "Rose Bowl", "CFP First Round". */
  name: string;
  /** Kickoff, in ms. */
  at: number | null;
  state: "pre" | "in" | "post";
  /** ESPN's short status: "Final", "Q3 4:12", "12/20 - 8:00 PM EST". */
  status: string;
  /** Its two teams, as ESPN lists them (null where it's still to be decided), with their scores. */
  sides: { team: CfpTeam | null; score: number | null; winner: boolean }[];
  /** Each team's chance to win it (by team id), from the sportsbooks' odds ESPN gives — null with none. */
  odds: Record<string, number> | null;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};

/** The playoff round a postseason game's name puts it in, or null for a bowl that's not in the playoff. */
export function roundOf(name: string): CfpRound | null {
  // The playoff's, not the FCS's or another division's.
  if (!/playoff|\bcfp\b/i.test(name) || /\bfcs\b|division (i{2,3}|2|3)\b|\bd-?(ii|2|iii|3)\b|\bnaia\b/i.test(name)) return null;
  if (/first round/i.test(name)) return "first";
  if (/quarterfinal/i.test(name)) return "quarter";
  if (/semifinal/i.test(name)) return "semi";
  if (/championship/i.test(name)) return "final";
  return null;
}

/** A playoff game's name, short: its bowl, sponsors left off ("Capital One Orange Bowl - CFP Quarterfinal": "Orange
 * Bowl"), or the round's. */
export function gameName(name: string, round: CfpRound): string {
  const bowl = /\b(Rose|Sugar|Orange|Cotton|Fiesta|Peach) Bowl\b/i.exec(name);
  return bowl ? `${bowl[1][0].toUpperCase()}${bowl[1].slice(1).toLowerCase()} Bowl` : ROUND_LABEL[round];
}

/** The playoff's games in ESPN's postseason scoreboard. Tolerates any missing or unexpected field. */
export function parseCfpGames(data: unknown): CfpGame[] {
  const events = isRecord(data) && Array.isArray(data.events) ? data.events : [];
  const out: CfpGame[] = [];
  for (const ev of events) {
    if (!isRecord(ev)) continue;
    const comp = Array.isArray(ev.competitions) && isRecord(ev.competitions[0]) ? ev.competitions[0] : null;
    if (!comp) continue;
    const notes = Array.isArray(comp.notes) ? comp.notes.map((n) => (isRecord(n) ? str(n.headline) : "")).join(" · ") : "";
    const name = [notes, str(ev.name), str(ev.shortName)].find((n) => roundOf(n)) ?? "";
    const round = roundOf(name);
    if (!round) continue;
    const status = isRecord(comp.status) ? comp.status : isRecord(ev.status) ? ev.status : {};
    const type = isRecord(status.type) ? status.type : {};
    const state = str(type.state);
    const at = Date.parse(str(comp.date) || str(ev.date));
    const competitors = Array.isArray(comp.competitors) ? comp.competitors.filter(isRecord) : [];
    // Home listed first by ESPN's order isn't promised: the bracket orders them by seed anyway.
    const sides = competitors.map((c) => {
      const t = isRecord(c.team) ? c.team : {};
      const id = str(t.id) || str(c.id);
      const abbr = str(t.abbreviation);
      const tbd = !id || id === "-1" || /^tbd$/i.test(abbr) || /^tbd$/i.test(str(t.displayName));
      const rank = isRecord(c.curatedRank) ? num(c.curatedRank.current) : null;
      const seed = num(c.seed);
      const logos = Array.isArray(t.logos) ? t.logos.filter(isRecord) : [];
      const team: CfpTeam | null = tbd
        ? null
        : {
            id,
            name: str(t.location) || str(t.shortDisplayName) || str(t.displayName) || abbr,
            abbr: abbr || str(t.shortDisplayName),
            logo: str(t.logo) || (logos[0] ? str(logos[0].href) : "") || null,
            seed: seed !== null && seed >= 1 && seed <= 12 ? seed : null,
            rank: rank !== null && rank > 0 && rank < 99 ? rank : null,
          };
      return { team, score: state === "pre" ? null : num(c.score), winner: c.winner === true, home: str(c.homeAway) === "home" };
    });
    out.push({
      id: str(ev.id),
      round,
      name: gameName(name, round),
      at: Number.isFinite(at) ? at : null,
      state: state === "in" || state === "post" ? state : "pre",
      status: str(type.shortDetail) || str(type.detail),
      sides: sides.map(({ team, score, winner }) => ({ team, score, winner })),
      odds: oddsOf(comp.odds, sides),
    });
  }
  return out.sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
}

/** A moneyline as ESPN writes it — -300, "+250", "EVEN" — as a number. */
function moneyline(v: unknown): number | null {
  if (typeof v === "string" && /^\s*(even|ev|pk)\s*$/i.test(v)) return 100;
  const n = num(typeof v === "string" ? v.replace(/^\+/, "") : v);
  return n !== null && Math.abs(n) >= 100 ? n : null;
}

/** The chance a moneyline gives (the book's cut still in it). */
const fromMoneyline = (ml: number) => (ml < 0 ? -ml / (-ml + 100) : 100 / (ml + 100));

/** The normal distribution's cumulative chance (Abramowitz and Stegun's 7.1.26 for erf). */
function normalCdf(z: number): number {
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const erf = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return z >= 0 ? (1 + erf) / 2 : (1 - erf) / 2;
}

/** Each team's chance to win the national title (by team id), by the sportsbooks' futures — the book's cut still in. */
export type TitleOdds = Map<string, number>;

/** How long before a round's first game its worths settle: no longer rough, unstarred (ms). */
export const SETTLES_BEFORE_MS = 24 * 60 * 60_000;

/**
 * How much a gap in title odds says about one game: a team's taken to be as strong as its title chance to this power
 * (a square root — a champion has three or four games to win, so a title chance overstates how much likelier it is to
 * win any one of them).
 */
const TITLE_POWER = 0.5;

/** Two teams' rough chances against each other, from their title odds; null without both. */
export function headToHead(a: string, b: string, titles: TitleOdds | null): Record<string, number> | null {
  const [pa, pb] = [titles?.get(a), titles?.get(b)];
  if (!pa || !pb || a === b) return null;
  const [sa, sb] = [pa ** TITLE_POWER, pb ** TITLE_POWER];
  const p = Math.min(0.99, Math.max(0.01, sa / (sa + sb)));
  return { [a]: Math.round(p * 1000) / 1000, [b]: Math.round((1 - p) * 1000) / 1000 };
}

/**
 * The games with no line yet whose two teams are known, given rough odds from those teams' title odds — so they're held
 * at kickoff (see holdOdds) as a line would be, should none come.
 */
export function withTitleOdds(games: CfpGame[], titles: TitleOdds | null): CfpGame[] {
  if (!titles) return games;
  return games.map((g) => {
    const [a, b] = g.sides.map((s) => s.team?.id);
    if (g.odds || g.state !== "pre" || !a || !b) return g;
    const odds = headToHead(a, b, titles);
    return odds ? { ...g, odds } : g;
  });
}

/**
 * The national title's futures from ESPN's (its core API's): the market for the championship — the first provider's
 * book with odds in it — each team's moneyline as a chance, by team id. Null with none to be found.
 */
export function parseTitleOdds(data: unknown): TitleOdds | null {
  const items = isRecord(data) && Array.isArray(data.items) ? data.items.filter(isRecord) : [];
  const named = (it: Record<string, unknown>) => `${str(it.name)} ${str(it.displayName)} ${str(it.type)}`;
  const markets = [...items.filter((it) => /champion|title|winleague/i.test(named(it))), ...items];
  for (const market of markets) {
    const providers = Array.isArray(market.futures) ? market.futures.filter(isRecord) : [];
    for (const provider of providers) {
      const books = Array.isArray(provider.books) ? provider.books.filter(isRecord) : [];
      const odds: TitleOdds = new Map();
      for (const book of books) {
        const team = isRecord(book.team) ? book.team : null;
        const id = team ? str(team.id) || (/\/teams\/(\d+)/.exec(str(team.$ref))?.[1] ?? "") : "";
        const ml = moneyline(book.value);
        if (id && ml !== null) odds.set(id, fromMoneyline(ml));
      }
      if (odds.size >= 2) return odds;
    }
  }
  return null;
}

const FUTURES_URL = "https://sports.core.api.espn.com/v2/sports/football/leagues/college-football/seasons";

/** Each team's chance to win `season`'s national title, by ESPN's futures; null when it couldn't be had. */
export async function getTitleOdds(season: number): Promise<TitleOdds | null> {
  for (const year of [season, season + 1]) {
    try {
      const res = await fetch(`${FUTURES_URL}/${year}/futures?lang=en&region=us&limit=100`);
      if (!res.ok) continue;
      const odds = parseTitleOdds(await res.json());
      if (odds) return odds;
    } catch {
      // (The next year's, then.)
    }
  }
  return null;
}

/** How far a college game's result strays from its point spread, typically (points): its chance to win from it. */
const SPREAD_SPREAD = 14;

/**
 * Each team's chance to win, from the odds ESPN gives with a game (or its summary's pick center): its moneylines, the
 * book's cut taken out — the closing line's where there is one — or, with none, its point spread (the home team's, or
 * as "ABBR -7.5"). Null with neither.
 */
export function oddsOf(raw: unknown, sides: { team: CfpTeam | null; home: boolean }[]): Record<string, number> | null {
  const home = sides.find((s) => s.home)?.team ?? sides[1]?.team ?? null;
  const away = sides.find((s) => !s.home && s.team?.id !== home?.id)?.team ?? null;
  if (!home || !away) return null;
  const lines = Array.isArray(raw) ? raw.filter(isRecord) : isRecord(raw) ? [raw] : [];
  const line = (o: unknown, ...path: string[]): unknown => path.reduce<unknown>((at, k) => (isRecord(at) ? at[k] : undefined), o);
  const chances = (pHome: number) => {
    const p = Math.min(0.99, Math.max(0.01, pHome));
    return { [home.id]: Math.round(p * 1000) / 1000, [away.id]: Math.round((1 - p) * 1000) / 1000 };
  };
  for (const o of lines) {
    const ml = (side: "home" | "away") =>
      moneyline(line(o, "moneyline", side, "close", "odds")) ??
      moneyline(line(o, side === "home" ? "homeTeamOdds" : "awayTeamOdds", "moneyLine")) ??
      moneyline(line(o, "moneyline", side, "open", "odds"));
    const [h, a] = [ml("home"), ml("away")];
    if (h !== null && a !== null) {
      const [ph, pa] = [fromMoneyline(h), fromMoneyline(a)];
      return chances(ph / (ph + pa));
    }
  }
  for (const o of lines) {
    let spread = num(line(o, "pointSpread", "home", "close", "line")) ?? num(line(o, "spread"));
    const details = str(line(o, "details"));
    if (spread === null && details) {
      if (/^\s*(even|pk|pick)/i.test(details)) spread = 0;
      const m = /^\s*(\S+)\s+([+-]?\d+(?:\.\d+)?)/.exec(details);
      if (m) spread = m[1].toUpperCase() === home.abbr.toUpperCase() ? Number(m[2]) : -Number(m[2]);
    }
    if (spread !== null) return chances(normalCdf(-spread / SPREAD_SPREAD));
  }
  return null;
}

/**
 * Each game's odds held as they were when it kicked off: before then, the latest (kept in `held`, by game id); after,
 * what was held for it — ESPN's own only where none was. What's held comes back, with this read's added.
 */
export function holdOdds(games: CfpGame[], held: Record<string, Record<string, number>>): { games: CfpGame[]; held: Record<string, Record<string, number>> } {
  const next = { ...held };
  const out = games.map((g) => {
    const known = held[g.id];
    const teams = g.sides.map((s) => s.team?.id).filter(Boolean) as string[];
    const fits = (o: Record<string, number> | undefined) => !!o && teams.length === 2 && teams.every((id) => id in o);
    if (g.state === "pre" && g.odds) {
      next[g.id] = g.odds;
      return g;
    }
    if (fits(known)) return { ...g, odds: known };
    if (g.odds) next[g.id] = g.odds;
    return g;
  });
  return { games: out, held: next };
}

/**
 * Each team's seed, by team id: ESPN's where it gives them; otherwise worked out from who plays when — the four with a
 * quarterfinal and no first-round game are the top seeds, the rest 5–12 — each group in the order they're ranked.
 */
export function seedsOf(games: CfpGame[]): Map<string, number> {
  const seeds = new Map<string, number>();
  const teams = new Map<string, CfpTeam>();
  for (const g of games) for (const s of g.sides) if (s.team) teams.set(s.team.id, s.team);
  for (const t of teams.values()) if (t.seed) seeds.set(t.id, t.seed);
  if (seeds.size >= 12) return seeds;
  const inFirst = new Set(games.filter((g) => g.round === "first").flatMap((g) => g.sides.map((s) => s.team?.id).filter(Boolean) as string[]));
  if (inFirst.size < 8) return seeds;
  const byes = new Set(
    games
      .filter((g) => g.round === "quarter")
      .flatMap((g) => g.sides.map((s) => s.team?.id).filter((id): id is string => !!id && !inFirst.has(id)))
  );
  if (byes.size !== 4) return seeds;
  const byRank = (ids: Set<string>) => [...ids].sort((a, b) => (teams.get(a)?.rank ?? 99) - (teams.get(b)?.rank ?? 99));
  const worked = new Map<string, number>();
  byRank(byes).forEach((id, i) => worked.set(id, i + 1));
  byRank(inFirst).forEach((id, i) => worked.set(id, i + 5));
  return worked;
}

/** The seeds that can reach a slot: its own, and those of the slots feeding it. */
function seedsInto(slotId: string): Set<number> {
  const slot = SLOT.get(slotId);
  const out = new Set<number>();
  if (!slot) return out;
  for (const f of slot.from) {
    if (typeof f === "number") out.add(f);
    else for (const s of seedsInto(f)) out.add(s);
  }
  return out;
}

/** Each slot's game, by slot id: placed by the seeds in it — a game with no team known yet, in kickoff order. */
export function placeGames(games: CfpGame[], seeds: Map<string, number>): Map<string, CfpGame> {
  const placed = new Map<string, CfpGame>();
  const left: CfpGame[] = [];
  for (const g of games) {
    const known = g.sides.map((s) => (s.team ? seeds.get(s.team.id) : undefined)).filter((s): s is number => s !== undefined);
    const slot = known.length > 0 ? BRACKET.find((b) => b.round === g.round && !placed.has(b.id) && known.every((s) => seedsInto(b.id).has(s))) : undefined;
    if (slot) placed.set(slot.id, g);
    else left.push(g);
  }
  for (const g of left) {
    const open = BRACKET.find((b) => b.round === g.round && !placed.has(b.id));
    if (open) placed.set(open.id, g);
  }
  return placed;
}

/** Your picks: the winner you've picked for each slot, by slot id — a team id. */
export type BracketPicks = Record<string, string>;

/** A side of a slot as it stands: the team actually in it (once known), and the one your picks put there. */
export interface SlotSide {
  actual: CfpTeam | null;
  picked: CfpTeam | null;
  /** Where it comes from: a seed, or the slot whose winner it is. */
  from: number | string;
}

export interface SlotView {
  slot: BracketSlot;
  game: CfpGame | null;
  sides: [SlotSide, SlotSide];
  /** Who won it, once it's over. */
  winner: CfpTeam | null;
  /** Your pick for it, if you've one. */
  pick: CfpTeam | null;
  /** Your pick's still to be decided (null), right or wrong. */
  right: boolean | null;
  /** Picking's open: it hasn't kicked off, and there's a team on each side (in it, or by your picks). */
  open: boolean;
  /** Each of its two teams' (in it, or by your picks) rough chance, from their odds to win the title — for a game with
   * no line. */
  estimate: Record<string, number> | null;
  /** Its worths are still rough (starred): till a day before its round's first game. */
  rough: boolean;
}

/**
 * The whole bracket as it stands, slot by slot: who's in each game (and who your picks put there), who won, and how
 * each of your picks did.
 */
export function bracketView(games: CfpGame[], picks: BracketPicks, now = Date.now(), titles: TitleOdds | null = null): { slots: Map<string, SlotView>; teams: Map<string, CfpTeam> } {
  const seeds = seedsOf(games);
  const teams = new Map<string, CfpTeam>();
  for (const g of games) for (const s of g.sides) if (s.team) teams.set(s.team.id, { ...s.team, seed: seeds.get(s.team.id) ?? s.team.seed });
  const bySeed = new Map([...teams.values()].filter((t) => t.seed).map((t) => [t.seed!, t]));
  const placed = placeGames(games, seeds);
  const slots = new Map<string, SlotView>();
  for (const slot of BRACKET) {
    const game = placed.get(slot.id) ?? null;
    const sides = slot.from.map((from): SlotSide => {
      if (typeof from === "number") {
        const t = bySeed.get(from) ?? null;
        return { actual: t, picked: t, from };
      }
      const feeder = slots.get(from);
      return { actual: feeder?.winner ?? null, picked: feeder?.pick ?? null, from };
    }) as [SlotSide, SlotSide];
    // Who's actually in it: from the game itself where it says (a team the bracket hadn't got to yet).
    if (game) {
      for (const s of game.sides) {
        if (!s.team || sides.some((side) => side.actual?.id === s.team!.id)) continue;
        const seed = teams.get(s.team.id)?.seed;
        const into = sides.find((side) => !side.actual && (seed === undefined || seed === null || seedsUnder(side.from).has(seed)));
        if (into) into.actual = teams.get(s.team.id) ?? s.team;
      }
    }
    const won = game?.state === "post" ? game.sides.find((s) => s.winner)?.team : null;
    const winner = won ? (teams.get(won.id) ?? won) : null;
    const pickId = picks[slot.id];
    const pick = pickId ? (teams.get(pickId) ?? null) : null;
    const started = game ? game.state !== "pre" || (game.at !== null && game.at <= now) : false;
    const pickable = sides.every((s) => s.actual || s.picked);
    const shown = sides.map((s) => s.actual ?? s.picked);
    const estimate = game?.odds || !shown[0] || !shown[1] ? null : headToHead(shown[0].id, shown[1].id, titles);
    slots.set(slot.id, { slot, game, sides, winner, pick, right: pick && winner ? pick.id === winner.id : null, open: !started && pickable, estimate, rough: true });
  }
  // A round's worths settle a day before its first game.
  for (const round of Object.keys(ROUND_POINTS) as CfpRound[]) {
    const ats = [...slots.values()].filter((v) => v.slot.round === round && v.game?.at != null).map((v) => v.game!.at!);
    const rough = ats.length === 0 || now < Math.min(...ats) - SETTLES_BEFORE_MS;
    for (const v of slots.values()) if (v.slot.round === round) v.rough = rough;
  }
  // A pick whose team's already out — beaten in an earlier round — can't come right.
  for (const view of slots.values()) {
    if (view.right !== null || !view.pick) continue;
    if (eliminatedBefore(view.pick.id, view.slot.id, slots)) view.right = false;
  }
  return { slots, teams };
}

/** The seeds that can fill a side coming from `from`. */
function seedsUnder(from: number | string): Set<number> {
  return typeof from === "number" ? new Set([from]) : seedsInto(from);
}

/** Whether a team's lost a game before the slot (it can't be in it, then). */
function eliminatedBefore(teamId: string, slotId: string, slots: Map<string, SlotView>): boolean {
  const slot = SLOT.get(slotId);
  if (!slot) return false;
  return slot.from.some((f) => {
    if (typeof f === "number") return false;
    const feeder = slots.get(f);
    if (!feeder) return false;
    if (feeder.winner && feeder.winner.id !== teamId && feeder.sides.some((s) => s.actual?.id === teamId)) return true;
    return eliminatedBefore(teamId, f, slots);
  });
}

/** Whether a slot's game has kicked off (by `now`): its pick's closed. */
const kickedOff = (view: SlotView, now: number) => !!view.game && (view.game.state !== "pre" || (view.game.at !== null && view.game.at <= now));

/**
 * Your bracket as submitting `picks` makes it — what the leagues score — given what you'd submitted before (`entry`):
 * your picks, but for a game that's kicked off, what you'd submitted for it (or nothing), as a pick changed and not
 * submitted before kickoff can't be submitted after.
 */
export function entryToSubmit(slots: Map<string, SlotView>, picks: BracketPicks, entry: BracketPicks | null, now = Date.now()): BracketPicks {
  const next: BracketPicks = {};
  for (const [id, view] of slots) {
    const team = kickedOff(view, now) ? entry?.[id] : picks[id];
    if (team) next[id] = team;
  }
  // The tiebreaker, till the championship kicks off.
  const final = slots.get("F");
  const tiebreaker = final && kickedOff(final, now) ? entry?.[TIEBREAKER] : picks[TIEBREAKER];
  if (tiebreaker) next[TIEBREAKER] = tiebreaker;
  return next;
}

/** Whether two brackets have the same picks. */
export const samePicks = (a: BracketPicks, b: BracketPicks) => {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k]);
};

/** Takes off every pick after `slotId` (in each slot it feeds, on up to the championship) that counted on `teamId`. */
function dropLater(picks: BracketPicks, slotId: string, teamId: string): void {
  let at = slotId;
  for (;;) {
    const up = BRACKET.find((b) => b.from.includes(at));
    if (!up) break;
    if (picks[up.id] === teamId) delete picks[up.id];
    at = up.id;
  }
}

/** Your picks with `slotId`'s set to `teamId` — and any later pick that counted on the team it replaces taken off. */
export function withPick(picks: BracketPicks, slotId: string, teamId: string): BracketPicks {
  const was = picks[slotId];
  const next: BracketPicks = { ...picks, [slotId]: teamId };
  if (was && was !== teamId) dropLater(next, slotId, was);
  return next;
}

/** Your picks with `slotId`'s taken off — and any later pick that counted on the team it had. */
export function withoutPick(picks: BracketPicks, slotId: string): BracketPicks {
  const was = picks[slotId];
  if (!was) return picks;
  const next: BracketPicks = { ...picks };
  delete next[slotId];
  dropLater(next, slotId, was);
  return next;
}

/** Your score so far, the most it could still come to (every pick still alive, and every game still to pick, right),
 * and how many games you've picked. */
export function bracketScore(slots: Map<string, SlotView>): { points: number; possible: number; picked: number } {
  let points = 0;
  let still = 0;
  let picked = 0;
  for (const v of slots.values()) {
    if (v.pick) picked++;
    if (v.right === true) points += slotWorth(v, v.pick!.id);
    else if (v.right === null && v.pick) still += slotWorth(v, v.pick.id);
    // Not picked yet, and still to be played: the most a pick could be worth — its underdog's, with odds to go by.
    else if (v.right === null && !v.pick && (v.open || !v.game || v.game.state === "pre")) {
      const teams = v.sides.map((s) => s.actual ?? s.picked).filter((t): t is CfpTeam => !!t);
      still += teams.length === 2 ? Math.max(...teams.map((t) => slotWorth(v, t.id))) : pickWorth(v.slot.round, null);
    }
  }
  return { points, possible: points + still, picked };
}

/** A team's chance to win a slot's game, by the odds held for it — or, with none, roughly, by the two teams' odds to win
 * the title; null with neither (or with the team not in it). */
export function slotChance(view: SlotView, teamId: string): number | null {
  return view.game?.odds?.[teamId] ?? view.estimate?.[teamId] ?? null;
}

/** What a right pick of `teamId` in a slot's worth (see pickWorth). */
export function slotWorth(view: SlotView, teamId: string): number {
  return pickWorth(view.slot.round, slotChance(view, teamId));
}

const SCOREBOARD_URL = "https://site.api.espn.com/apis/site/v2/sports/football/college-football/scoreboard";

/** The season a date's playoff belongs to: the fall it started in (January's games are the season before's). */
export function cfpSeason(now = new Date()): number {
  return now.getMonth() < 6 ? now.getFullYear() - 1 : now.getFullYear();
}

/** The playoff's games for `season`, from ESPN's postseason scoreboard. Null when it couldn't be fetched. */
export async function getCfpGames(season: number): Promise<CfpGame[] | null> {
  // ESPN's postseason, asked for a few ways — by its dates, as its bowls' week of the season, and its days one by one —
  // till one has the playoff in it: none of them promised to work, and what works one season may not the next.
  const asks = [
    `seasontype=3&groups=80&limit=300&dates=${season}1201-${season + 1}0131`,
    `seasontype=3&week=1&groups=80&limit=300&dates=${season}`,
    `seasontype=3&week=1&limit=300&dates=${season}`,
    `groups=80&limit=300&dates=${season}1201-${season + 1}0131`,
  ];
  let reached = false;
  for (const ask of asks) {
    const games = await scoreboardGames(ask);
    if (games === null) continue;
    reached = true;
    if (games.length > 0) return withSummaryOdds(mergeGames(games, await missingDays(games, season)));
  }
  return reached ? [] : null;
}

const SUMMARY_URL = "https://site.api.espn.com/apis/site/v2/sports/football/college-football/summary";
/** How long a game's odds from its summary are kept before they're asked for again (ms) — for good, once it's over. */
const SUMMARY_ODDS_MS = 10 * 60_000;
const summaryOdds = new Map<string, { at: number; odds: Record<string, number> | null }>();

/** The games with odds — those the scoreboard gave none for, both teams known, from each one's summary's pick center. */
async function withSummaryOdds(games: CfpGame[]): Promise<CfpGame[]> {
  return Promise.all(
    games.map(async (g) => {
      if (g.odds || g.sides.some((s) => !s.team)) return g;
      const kept = summaryOdds.get(g.id);
      if (kept && (g.state === "post" || Date.now() - kept.at < SUMMARY_ODDS_MS)) return kept.odds ? { ...g, odds: kept.odds } : g;
      let odds: Record<string, number> | null = null;
      try {
        const res = await fetch(`${SUMMARY_URL}?event=${encodeURIComponent(g.id)}`);
        if (res.ok) odds = parseSummaryOdds(await res.json(), g);
      } catch {
        // (None, then.)
      }
      summaryOdds.set(g.id, { at: Date.now(), odds });
      return odds ? { ...g, odds } : g;
    })
  );
}

/** A game's odds from its summary: its pick center's lines, its home team from its header. */
export function parseSummaryOdds(data: unknown, game: CfpGame): Record<string, number> | null {
  if (!isRecord(data)) return null;
  const header = isRecord(data.header) && Array.isArray(data.header.competitions) && isRecord(data.header.competitions[0]) ? data.header.competitions[0] : null;
  const competitors = header && Array.isArray(header.competitors) ? header.competitors.filter(isRecord) : [];
  const homeSide = competitors.find((c) => str(c.homeAway) === "home");
  const homeId = homeSide ? (isRecord(homeSide.team) ? str(homeSide.team.id) : "") || str(homeSide.id) : "";
  const sides = game.sides.map((s, i) => ({ team: s.team, home: homeId ? s.team?.id === homeId : i === 1 }));
  return oddsOf(data.pickcenter ?? data.odds, sides);
}

/** The playoff's games in one ask of ESPN's scoreboard; null if it couldn't be had. */
async function scoreboardGames(query: string): Promise<CfpGame[] | null> {
  try {
    const res = await fetch(`${SCOREBOARD_URL}?${query}`);
    if (!res.ok) return null;
    return parseCfpGames(await res.json());
  } catch {
    return null;
  }
}

/** The days found to have playoff games on them, by season, once they've been looked for one by one. */
const playoffDays = new Map<number, string[]>();

/**
 * The rest of the playoff's 11 games, when an ask found some but not all: looked for day by day, from a week before the
 * first found to three weeks after the last. Looked for so once a season; after that only the days that had any.
 */
async function missingDays(found: CfpGame[], season: number): Promise<CfpGame[]> {
  if (found.length >= BRACKET.length) return [];
  const ask = (day: string) => scoreboardGames(`groups=80&limit=300&dates=${day}`);
  const known = playoffDays.get(season);
  if (known) return (await Promise.all(known.map(ask))).flatMap((g) => g ?? []);
  const dayKey = (t: number) => new Date(t).toISOString().slice(0, 10).replace(/-/g, "");
  const times = found.map((g) => g.at).filter((t): t is number => t !== null);
  const from = times.length ? Math.min(...times) - 7 * DAY_MS : Date.UTC(season, 11, 10);
  const to = Math.min(times.length ? Math.max(...times) + 21 * DAY_MS : Date.UTC(season + 1, 0, 25), Date.UTC(season + 1, 0, 31));
  const days: string[] = [];
  for (let t = from; t <= to; t += DAY_MS) days.push(dayKey(t));
  const got = await Promise.all(days.map(ask));
  playoffDays.set(season, days.filter((_, i) => (got[i]?.length ?? 0) > 0));
  return got.flatMap((g) => g ?? []);
}

/** Games put together, each once (by its ESPN id). */
function mergeGames(a: CfpGame[], b: CfpGame[]): CfpGame[] {
  const byId = new Map<string, CfpGame>();
  for (const g of [...a, ...b]) if (!byId.has(g.id)) byId.set(g.id, g);
  return [...byId.values()];
}

const DAY_MS = 24 * 3600 * 1000;

/** A player in a league, as the bracket function hands them back (see supabase/functions/bracket). */
export interface LeagueMember {
  id: string;
  name: string;
  picks: BracketPicks;
  /** It's you. */
  me: boolean;
}

/** A row of a league's standings. */
export interface Standing {
  member: LeagueMember;
  /** 1 for the leader — the same for anyone tied (on points, possible points and the tiebreaker). */
  rank: number;
  points: number;
  possible: number;
  picked: number;
  /** Who they've picked to win it all. */
  champion: CfpTeam | null;
  /** How far their tiebreaker's off the championship's total points, once it's played (null till then, or with none). */
  tiebreakerOff: number | null;
}

/** The championship's total points, once it's over. */
function championshipTotal(slots: Map<string, SlotView>): number | null {
  const game = slots.get("F")?.game;
  if (!game || game.state !== "post") return null;
  const scores = game.sides.map((s) => s.score);
  return scores.every((n): n is number => n !== null) ? scores.reduce((a, b) => a + b, 0) : null;
}

/**
 * A league's standings: most points first; then the most still possible (the bolder picks, underdogs paying more, ahead);
 * then, once the championship's played, the tiebreaker closest to its total points; then, still tied, you first of them;
 * then the rest alphabetically by name.
 */
export function standings(members: LeagueMember[], games: CfpGame[], now = Date.now(), titles: TitleOdds | null = null): Standing[] {
  const rows = members.map((member) => {
    const { slots } = bracketView(games, member.picks, now, titles);
    const score = bracketScore(slots);
    const total = championshipTotal(slots);
    const guess = tiebreakerOf(member.picks);
    return { member, rank: 0, ...score, champion: slots.get("F")?.pick ?? null, tiebreakerOff: total !== null && guess !== null ? Math.abs(guess - total) : null };
  });
  const off = (r: Standing) => r.tiebreakerOff ?? Infinity;
  const tied = (a: Standing, b: Standing) => a.points === b.points && a.possible === b.possible && off(a) === off(b);
  rows.sort(
    (a, b) =>
      b.points - a.points ||
      b.possible - a.possible ||
      off(a) - off(b) ||
      Number(b.member.me) - Number(a.member.me) ||
      a.member.name.localeCompare(b.member.name, undefined, { sensitivity: "base" })
  );
  rows.forEach((row, i) => (row.rank = i > 0 && tied(rows[i - 1], row) ? rows[i - 1].rank : i + 1));
  return rows;
}
