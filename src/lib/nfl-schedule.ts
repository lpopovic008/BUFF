// Real-time NFL schedule/scores for the dashboard map's game dots, the
// starters list and the Red Zone. Sleeper's public API has no schedule endpoint
// at all — this hits ESPN's public scoreboard endpoint directly instead.
// It's undocumented but long-stable and widely used by other hobby projects
// straight from the browser (CORS-open, no auth). Defensive throughout: any
// unexpected response shape or network failure returns an empty list rather
// than throwing, same as every other best-effort fetch in this app.

const ESPN_SCOREBOARD_URL = "https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard";

// ESPN's team abbreviations mostly match Sleeper's (and TEAM_CITIES' keys);
// Washington is the one known mismatch.
const ESPN_TO_SLEEPER_TEAM: Record<string, string> = {
  WSH: "WAS",
};

export function normalizeTeam(abbr: string): string {
  return ESPN_TO_SLEEPER_TEAM[abbr] ?? abbr;
}

export interface GameVenue {
  name: string | null;
  city: string | null;
  /** Absent for venues outside the US, which is part of how they're spotted. */
  state: string | null;
  /** ESPN spells the United States "USA". */
  country: string | null;
}

/** One player ESPN credits on a play (passer, receiver, rusher, kicker...). */
export interface PlayAthlete {
  /** ESPN's athlete id. */
  id: string;
  name: string;
  /** Sleeper-style team abbreviation, when ESPN says. */
  team: string | null;
}

/** The latest play of a game in progress, as the scoreboard reports it. */
export interface LastPlay {
  id: string;
  text: string;
  type: string;
  /** Points the play put on the board (6 for a touchdown, 3 for a field goal...). */
  scoreValue: number;
  /** The team that had the ball, when ESPN says. */
  team: string | null;
  athletes: PlayAthlete[];
}

/** Where a game in progress stands right now. */
export interface LiveSituation {
  /** The team with the ball (Sleeper-style abbreviation), or null between possessions. */
  possession: string | null;
  isRedZone: boolean;
  /** e.g. "1st & Goal at DET 4". */
  downDistance: string | null;
  /** Where the ball is, as yards to the end zone the team with it is driving at (0–100) — when ESPN says. */
  yardsToEndzone?: number;
  lastPlay: LastPlay | null;
}

export interface NFLGame {
  id: string;
  homeTeam: string;
  awayTeam: string;
  /** ISO kickoff time, straight from ESPN. */
  kickoff: string;
  state: "pre" | "in" | "post";
  homeScore: number;
  awayScore: number;
  venue: GameVenue | null;
  /** True when neither team is really at home — the international series, mostly. */
  neutralSite: boolean;
  /** ESPN's short status line, e.g. "4:31 - 2nd", "Halftime", "Final". */
  statusDetail?: string | null;
  /** Possession, red zone and the latest play, while the game is being played. */
  live?: LiveSituation | null;
  /**
   * Each team's record as of this game, as ESPN gives it ("2-3", "4-1-1"):
   * before it's over, the record coming in; once it's final, counting it —
   * so after week 1 every team is 1-0 or 0-1.
   */
  homeRecord?: string;
  awayRecord?: string;
  /** Where it's on, nationally, as ESPN lists it: TV networks and streaming services ("CBS", "Prime Video"). */
  broadcasts?: string[];
}

// ESPN writes "USA"; the others are here so a spelling change doesn't silently
// exile every game to the "outside the US" list.
const US_COUNTRIES = new Set(["USA", "US", "UNITED STATES"]);

/**
 * Whether this game is being played outside the United States — the London,
 * Munich, Dublin, São Paulo and Melbourne games. Those can't be plotted on a
 * US map, so they get listed separately. A game with no venue data is assumed
 * domestic: the home team's stadium is the far likelier answer, and guessing
 * "abroad" would drop a real dot off the map.
 */
export function isOutsideUS(game: NFLGame): boolean {
  const country = game.venue?.country;
  if (!country) return false;
  return !US_COUNTRIES.has(country.trim().toUpperCase());
}

/** Parses ESPN's scoreboard JSON shape into our own type, tolerating any missing/unexpected field. Exported separately so it's unit-testable without a network call. */
export function parseScoreboard(data: unknown): NFLGame[] {
  const events = isRecord(data) && Array.isArray(data.events) ? data.events : [];
  const games: NFLGame[] = [];
  for (const event of events) {
    if (!isRecord(event)) continue;
    const competitions = Array.isArray(event.competitions) ? event.competitions : [];
    const comp = competitions[0];
    if (!isRecord(comp)) continue;
    const competitors = Array.isArray(comp.competitors) ? comp.competitors : [];
    if (competitors.length !== 2) continue;
    const home = competitors.find((c) => isRecord(c) && c.homeAway === "home");
    const away = competitors.find((c) => isRecord(c) && c.homeAway === "away");
    const homeAbbr = teamAbbr(home);
    const awayAbbr = teamAbbr(away);
    if (!homeAbbr || !awayAbbr) continue;
    const status = isRecord(comp.status) ? comp.status : null;
    const statusType = status && isRecord(status.type) ? status.type : null;
    const state = statusType?.state;
    // ESPN identifies teams in a game's situation by id; map those to abbreviations.
    const teamById = new Map<string, string>();
    for (const c of [home, away]) {
      const team = isRecord(c) && isRecord(c.team) ? c.team : null;
      if (team && (typeof team.id === "string" || typeof team.id === "number") && typeof team.abbreviation === "string") {
        teamById.set(String(team.id), normalizeTeam(team.abbreviation));
      }
    }
    games.push({
      id: typeof event.id === "string" || typeof event.id === "number" ? String(event.id) : `${homeAbbr}-${awayAbbr}`,
      homeTeam: normalizeTeam(homeAbbr),
      awayTeam: normalizeTeam(awayAbbr),
      kickoff: typeof comp.date === "string" ? comp.date : typeof event.date === "string" ? event.date : "",
      state: state === "in" || state === "post" ? state : "pre",
      homeScore: scoreOf(home),
      awayScore: scoreOf(away),
      venue: parseVenue(comp.venue),
      neutralSite: comp.neutralSite === true,
      statusDetail: statusType && typeof statusType.shortDetail === "string" ? statusType.shortDetail : null,
      live: state === "in" ? parseSituation(comp.situation, teamById) : null,
      ...withRecord("homeRecord", recordOf(home)),
      ...withRecord("awayRecord", recordOf(away)),
      ...withBroadcasts(broadcastsOf(comp)),
    });
  }
  return games;
}

function idOf(v: unknown): string | null {
  return typeof v === "string" || typeof v === "number" ? String(v) : null;
}

/** A game in progress's situation block. Null when ESPN hasn't sent one. */
export function parseSituation(raw: unknown, teamById: Map<string, string>): LiveSituation | null {
  if (!isRecord(raw)) return null;
  const teamOf = (v: unknown): string | null => {
    const id = isRecord(v) ? idOf(v.id) : idOf(v);
    return id ? (teamById.get(id) ?? null) : null;
  };
  let lastPlay: LastPlay | null = null;
  const lp = raw.lastPlay;
  if (isRecord(lp) && idOf(lp.id) && typeof lp.text === "string") {
    const athletes: PlayAthlete[] = [];
    for (const a of Array.isArray(lp.athletesInvolved) ? lp.athletesInvolved : []) {
      if (!isRecord(a)) continue;
      const id = idOf(a.id);
      const name = typeof a.displayName === "string" ? a.displayName : typeof a.fullName === "string" ? a.fullName : null;
      if (id && name) athletes.push({ id, name, team: teamOf(a.team) });
    }
    lastPlay = {
      id: idOf(lp.id)!,
      text: lp.text,
      type: isRecord(lp.type) && typeof lp.type.text === "string" ? lp.type.text : "",
      scoreValue: Number(lp.scoreValue) || 0,
      team: teamOf(lp.team),
      athletes,
    };
  }
  const possession = teamOf(raw.possession);
  const downDistance = typeof raw.downDistanceText === "string" && raw.downDistanceText ? raw.downDistanceText : null;
  const yardsToEndzone = ballSpot(typeof raw.possessionText === "string" ? raw.possessionText : (downDistance?.split(" at ")[1] ?? ""), possession);
  return {
    possession,
    isRedZone: raw.isRedZone === true,
    downDistance,
    ...(yardsToEndzone !== null ? { yardsToEndzone } : {}),
    lastPlay,
  };
}

/** Yards to the end zone from ESPN's spot of the ball ("DET 4", "50"), for the team with it: on its own side, 100 less the yard line. */
export function ballSpot(spot: string, possession: string | null): number | null {
  const m = /^(?:([A-Z]{2,3})\s+)?(\d{1,2})$/.exec(spot.trim());
  if (!m || !possession) return null;
  const yard = Number(m[2]);
  if (yard > 50) return null;
  if (!m[1] || yard === 50) return 50;
  return normalizeTeam(m[1]) === possession ? 100 - yard : yard;
}

function parseVenue(raw: unknown): GameVenue | null {
  if (!isRecord(raw)) return null;
  const address = isRecord(raw.address) ? raw.address : null;
  const str = (v: unknown) => (typeof v === "string" && v ? v : null);
  return {
    name: str(raw.fullName),
    city: address ? str(address.city) : null,
    state: address ? str(address.state) : null,
    country: address ? str(address.country) : null,
  };
}

async function fetchGames(url: string): Promise<NFLGame[]> {
  try {
    const res = await fetch(url);
    if (!res.ok) return [];
    const data: unknown = await res.json();
    return parseScoreboard(data);
  } catch {
    return [];
  }
}

/** Today's NFL games (ESPN's scoreboard defaults to "today" with no date param). Never throws. */
export async function getTodaysGames(): Promise<NFLGame[]> {
  return fetchGames(ESPN_SCOREBOARD_URL);
}

/**
 * Every game of one regular-season week — the whole Thursday-through-Monday
 * slate, not just today's. `season` is the year the season started in, the
 * same string Sleeper reports. Never throws.
 */
export async function getWeekGames(season: string, week: number): Promise<NFLGame[]> {
  const url = `${ESPN_SCOREBOARD_URL}?seasontype=2&week=${week}&dates=${encodeURIComponent(season)}`;
  return fetchGames(url);
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

function teamAbbr(competitor: unknown): string | null {
  if (!isRecord(competitor)) return null;
  const team = competitor.team;
  if (!isRecord(team)) return null;
  return typeof team.abbreviation === "string" ? team.abbreviation : null;
}

/** A team's overall record in a game's competitor entry ("2-3"), if ESPN gave one. */
function recordOf(competitor: unknown): string | null {
  if (!isRecord(competitor) || !Array.isArray(competitor.records)) return null;
  const records = competitor.records.filter(isRecord);
  const overall = records.find((r) => r.type === "total") ?? records[0];
  return overall && typeof overall.summary === "string" && overall.summary ? overall.summary : null;
}

const withRecord = (key: "homeRecord" | "awayRecord", record: string | null) => (record ? { [key]: record } : {});

/**
 * Where a game's on, as ESPN lists it: its national TV networks and streaming services, each once, in ESPN's order
 * ("NBC", "Peacock") — from its geo-broadcasts (each a network or a stream, by market), only the national ones where
 * any are marked so; else its plain broadcast names. Empty when it lists none.
 */
export function broadcastsOf(comp: Record<string, unknown>): string[] {
  const names: string[] = [];
  const add = (name: unknown) => {
    if (typeof name === "string" && name.trim() && !names.includes(name.trim())) names.push(name.trim());
  };
  const geo = Array.isArray(comp.geoBroadcasts) ? comp.geoBroadcasts.filter(isRecord) : [];
  const national = geo.filter((g) => isRecord(g.market) && typeof g.market.type === "string" && g.market.type.toLowerCase() === "national");
  for (const g of national.length > 0 ? national : geo) if (isRecord(g.media)) add(g.media.shortName);
  if (names.length === 0 && Array.isArray(comp.broadcasts)) {
    for (const b of comp.broadcasts.filter(isRecord)) if (Array.isArray(b.names)) b.names.forEach(add);
  }
  return names;
}

const withBroadcasts = (names: string[]) => (names.length > 0 ? { broadcasts: names } : {});

function scoreOf(competitor: unknown): number {
  if (!isRecord(competitor)) return 0;
  const n = Number(competitor.score);
  return Number.isFinite(n) ? n : 0;
}

// ESPN's names for the periods, as the game row writes them.
const PERIODS: Record<string, string> = { "1st": "1Q", "2nd": "2Q", "3rd": "3Q", "4th": "4Q", ot: "OT" };

/**
 * The quarter that's just ended, while the game's paused between it and the next: ESPN's "End of 1st Quarter" as 1,
 * "End of 2nd Quarter" and "Halftime" as 2. Null while one's being played (or the game isn't on).
 */
export function periodBreak(detail: string | null | undefined): number | null {
  const text = detail?.trim() ?? "";
  if (/^half/i.test(text)) return 2;
  const ended = /^End of (1st|2nd|3rd|4th)/i.exec(text);
  return ended ? ["1st", "2nd", "3rd", "4th"].indexOf(ended[1].toLowerCase()) + 1 : null;
}

/**
 * The quarter a game's just ended, as periodBreak has it from the scoreboard's status — or, sooner, as its latest play
 * says (the Red Zone's "End of Half", "End of 1st Quarter"), the status not caught up yet. Null while one's being played.
 */
export function gameBreak(game: Pick<NFLGame, "statusDetail" | "live">): number | null {
  const fromStatus = periodBreak(game.statusDetail);
  if (fromStatus !== null) return fromStatus;
  const last = game.live?.lastPlay;
  if (!last) return null;
  const said = `${last.type} ${last.text}`;
  if (/\bend of (?:the )?half\b|\bhalftime\b/i.test(said)) return 2;
  const ended = /\bend of (?:the )?(1st|2nd|3rd|4th)\b/i.exec(said);
  return ended ? ["1st", "2nd", "3rd", "4th"].indexOf(ended[1].toLowerCase()) + 1 : null;
}

/**
 * A game's clock the short way, quarter first: ESPN's "12:43 - 2nd" as
 * "2Q 12:43", "End of 2nd Quarter" as "End 2Q", "Halftime" as "Half",
 * overtime as "OT". Anything else as ESPN has it.
 */
export function gameClock(detail: string): string {
  const running = /^(\d{1,2}:\d{2})\s*-\s*(1st|2nd|3rd|4th|\d*\s*OT)$/i.exec(detail.trim());
  if (running) return `${PERIODS[running[2].toLowerCase()] ?? running[2].toUpperCase().replace(/\s+/g, "")} ${running[1]}`;
  const ended = /^End of (1st|2nd|3rd|4th)/i.exec(detail.trim());
  if (ended) return `End ${PERIODS[ended[1].toLowerCase()]}`;
  if (/^half/i.test(detail.trim())) return "Half";
  return detail;
}

/** A team's regular season, as its schedule has it: the week it's off, and who it plays each week (and whether that's
 * been played). */
export interface TeamSeason {
  byeWeek: number | null;
  games: Map<number, { opponent: string; final: boolean }>;
}

const ESPN_TEAM_URL = "https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams";
const teamSeasons = new Map<string, Promise<TeamSeason | null>>();

/**
 * A team's regular season (see TeamSeason) from ESPN's team schedule, by its Sleeper-style abbreviation — its bye as
 * ESPN names it, or the one week of the season it has no game. Null on any failure. Fetched once a tab.
 */
export function getTeamSeason(team: string, season: number): Promise<TeamSeason | null> {
  const key = `${team}-${season}`;
  if (!teamSeasons.has(key)) {
    const espn = Object.entries(ESPN_TO_SLEEPER_TEAM).find(([, sleeper]) => sleeper === team)?.[0] ?? team;
    teamSeasons.set(
      key,
      (async () => {
        try {
          const res = await fetch(`${ESPN_TEAM_URL}/${espn.toLowerCase()}/schedule?season=${season}&seasontype=2`);
          if (!res.ok) return null;
          return parseTeamSeason(await res.json(), team);
        } catch {
          return null;
        }
      })()
    );
  }
  return teamSeasons.get(key)!;
}

/** ESPN's team schedule read as `team`'s season (see getTeamSeason); null if it holds no games. */
export function parseTeamSeason(data: unknown, team: string): TeamSeason | null {
  if (!isRecord(data) || !Array.isArray(data.events)) return null;
  const games = new Map<number, { opponent: string; final: boolean }>();
  for (const event of data.events) {
    if (!isRecord(event)) continue;
    const week = isRecord(event.week) ? Number(event.week.number) : NaN;
    const comp = Array.isArray(event.competitions) && isRecord(event.competitions[0]) ? event.competitions[0] : null;
    if (!Number.isFinite(week) || !comp || !Array.isArray(comp.competitors)) continue;
    const opponent = comp.competitors
      .map((c) => teamAbbr(c))
      .map((abbr) => (abbr ? normalizeTeam(abbr) : null))
      .find((abbr): abbr is string => !!abbr && abbr !== team);
    if (!opponent) continue;
    const type = isRecord(comp.status) && isRecord(comp.status.type) ? comp.status.type : null;
    games.set(week, { opponent, final: type?.completed === true || type?.state === "post" });
  }
  if (games.size === 0) return null;
  let byeWeek = typeof data.byeWeek === "number" && data.byeWeek > 0 ? data.byeWeek : null;
  if (byeWeek === null) {
    const last = Math.max(...games.keys());
    const off = Array.from({ length: last }, (_, i) => i + 1).filter((w) => !games.has(w));
    if (off.length === 1) byeWeek = off[0];
  }
  return { byeWeek, games };
}
