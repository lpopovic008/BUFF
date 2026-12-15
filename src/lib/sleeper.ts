// Typed client for the public Sleeper API (https://docs.sleeper.com/).
// No API key is required, but every league/user id must be discovered
// first via username lookup. All requests are read-only, made directly
// from the browser (Sleeper's API is CORS-open), and de-duplicated /
// short-cached in memory for the life of the tab so re-rendering the same
// view doesn't refire the same request. A league on another site (ESPN, Yahoo, MyFantasyLeague, Fleaflicker) is
// asked for here just the same, and answered by that site's adapter in Sleeper's shape (see sites/).

import { defaultSeason } from "./app-defaults";
import { siteAnswer } from "./sites";
import { siteOf } from "./sites/ids";
import { pairByBracket } from "./playoff-matchups";

const BASE = "https://api.sleeper.app/v1";

const inflight = new Map<string, { fetchedAt: number; promise: Promise<unknown> }>();

/** Fetches a Sleeper path, reusing a copy fetched (or in flight) within the last `ttlSeconds` — each caller says how fresh it needs it. */
async function sleeperFetch<T>(path: string, ttlSeconds: number): Promise<T | null> {
  const cached = inflight.get(path);
  if (cached && Date.now() - cached.fetchedAt < ttlSeconds * 1000) {
    return cached.promise as Promise<T | null>;
  }

  // A league (or its draft) on another site: answered by that site's adapter, in Sleeper's shape (see sites/).
  const elsewhere = siteAnswer(path, ttlSeconds);
  if (elsewhere) return elsewhere as Promise<T | null>;

  const promise = (async () => {
    const res = await fetch(`${BASE}${path}`);
    if (res.status === 404) return null;
    if (!res.ok) {
      throw new Error(`Sleeper API ${path} failed: ${res.status} ${res.statusText}`);
    }
    const text = await res.text();
    if (!text || text === "null") return null;
    return JSON.parse(text) as T;
  })();

  inflight.set(path, { fetchedAt: Date.now(), promise });
  promise.catch(() => inflight.delete(path)); // don't cache failures
  return promise as Promise<T | null>;
}

export interface SleeperUser {
  user_id: string;
  username: string;
  display_name: string;
  avatar: string | null;
}

export interface SleeperLeagueSettings {
  num_teams?: number;
  playoff_week_start?: number;
  leg?: number;
  /** 0 = redraft, 1 = keeper, 2 = dynasty. */
  type?: number;
  /** A draft's rounds — the next one's, so a dynasty league's rookie draft's once its startup is done. */
  draft_rounds?: number;
  [key: string]: unknown;
}

export interface SleeperLeague {
  league_id: string;
  name: string;
  season: string;
  season_type: string;
  sport: string;
  status: string;
  avatar: string | null;
  previous_league_id: string | null;
  draft_id: string | null;
  settings: SleeperLeagueSettings;
  scoring_settings?: Record<string, number>;
  roster_positions?: string[];
}

/** Whether player values for this league should be read as dynasty (long-term asset value) rather than redraft/fantasy (this-season-only). */
export function isDynastyLeague(league: SleeperLeague): boolean {
  return league.settings.type === 2;
}

/** "superflex" if any roster slot lets a second QB start (Sleeper's SUPER_FLEX slot code); "oneQB" otherwise. */
export function leagueQBFormat(league: SleeperLeague): "oneQB" | "superflex" {
  return (league.roster_positions ?? []).includes("SUPER_FLEX") ? "superflex" : "oneQB";
}

export interface SleeperRosterSettings {
  wins: number;
  losses: number;
  ties: number;
  fpts: number;
  fpts_decimal?: number;
  fpts_against: number;
  fpts_against_decimal?: number;
  waiver_position?: number;
  [key: string]: unknown;
}

export interface SleeperRoster {
  roster_id: number;
  owner_id: string | null;
  co_owners?: string[] | null;
  league_id: string;
  players?: string[] | null;
  starters?: string[] | null;
  /** On injured reserve, and on the taxi squad — off the bench. */
  reserve?: string[] | null;
  taxi?: string[] | null;
  settings: SleeperRosterSettings;
  /** Sleeper's running tallies: `streak` like "3W"/"2L", `record` the season's results oldest first ("WLWWL"). Absent before a team's first result. */
  metadata?: { streak?: string | null; record?: string | null; [key: string]: unknown } | null;
}

export interface SleeperLeagueUser {
  user_id: string;
  /** The account's @handle — null for the rare account with it hidden. Distinct from display_name (their shown name, which they can freely change) and metadata.team_name (this league's own branding for them). */
  username?: string | null;
  display_name: string;
  avatar: string | null;
  is_owner?: boolean;
  metadata?: { team_name?: string; avatar?: string | null; [key: string]: unknown } | null;
}

export interface SleeperMatchup {
  roster_id: number;
  matchup_id: number | null;
  points: number;
  players?: string[] | null;
  starters?: string[] | null;
  players_points?: Record<string, number> | null;
}

export interface SleeperTransaction {
  transaction_id: string;
  type: "trade" | "waiver" | "free_agent";
  status: string;
  leg: number;
  creator: string;
  created: number;
  roster_ids: number[];
  adds: Record<string, number> | null;
  drops: Record<string, number> | null;
  waiver_budget?: { sender: number; receiver: number; amount: number }[];
  /** A trade's draft picks: `roster_id` the team whose pick it originally was, `owner_id` the team getting it. */
  draft_picks?: SleeperTradedPick[];
}

export interface SleeperTradedPick {
  season: string;
  round: number;
  roster_id: number;
  previous_owner_id: number;
  owner_id: number;
}

export interface SleeperDraft {
  draft_id: string;
  season: string;
  status: string;
  type: string;
  start_time: number | null;
  /** Each draft column ("1", "2"…) to the roster whose picks it holds — whosever pick it originally was. */
  slot_to_roster_id?: Record<string, number> | null;
  settings?: { rounds?: number; [key: string]: unknown };
}

export interface SleeperDraftPick {
  round: number;
  pick_no: number;
  draft_slot: number;
  /** The team that made it. */
  roster_id: number | null;
  player_id: string;
}

export interface SleeperBracketMatch {
  r: number;
  m: number;
  t1: number | null;
  t2: number | null;
  w?: number | null;
  l?: number | null;
  /** The place the game decides (1 the title, 3 third...); none, a game on the way. */
  p?: number | null;
  /** Where each team comes from: the winner (`w`) or loser (`l`) of game m — none for a seeded spot. */
  t1_from?: { w?: number; l?: number } | null;
  t2_from?: { w?: number; l?: number } | null;
}

export interface SleeperNFLState {
  week: number;
  season: string;
  season_type: string;
  league_season: string;
  display_week: number;
}

export async function getUserByUsername(username: string): Promise<SleeperUser | null> {
  return sleeperFetch<SleeperUser>(`/user/${encodeURIComponent(username)}`, 3600);
}

export async function getUserLeagues(
  userId: string,
  season: string,
  sport: "nfl" = "nfl"
): Promise<SleeperLeague[]> {
  const leagues = await sleeperFetch<SleeperLeague[]>(
    `/user/${userId}/leagues/${sport}/${season}`,
    300
  );
  return leagues ?? [];
}

export async function getLeague(leagueId: string): Promise<SleeperLeague | null> {
  return sleeperFetch<SleeperLeague>(`/league/${leagueId}`, 300);
}

export async function getLeagueRosters(leagueId: string): Promise<SleeperRoster[]> {
  const rosters = await sleeperFetch<SleeperRoster[]>(`/league/${leagueId}/rosters`, 60);
  return rosters ?? [];
}

export async function getLeagueUsers(leagueId: string): Promise<SleeperLeagueUser[]> {
  const users = await sleeperFetch<SleeperLeagueUser[]>(`/league/${leagueId}/users`, 300);
  return users ?? [];
}

/** A week's matchups. Live views pass a short `ttlSeconds` (see LIVE_TTL_SECONDS) so each tick of the live clock gets new points. */
/**
 * A league's matchups for a week. In a playoff week, a Sleeper league's are paired as its brackets have them (see
 * pairByBracket): each team with its opponent in a winners or losers bracket game that week, and every other team with
 * no game — not as Sleeper pairs teams that are out of it. (Another site's are its own games already.)
 */
export async function getMatchups(
  leagueId: string,
  week: number,
  ttlSeconds = 60
): Promise<SleeperMatchup[]> {
  const matchups = await sleeperFetch<SleeperMatchup[]>(
    `/league/${leagueId}/matchups/${week}`,
    ttlSeconds
  );
  if (!matchups?.length || siteOf(leagueId) !== "sleeper") return matchups ?? [];
  const league = await getLeague(leagueId).catch(() => null);
  const startWeek = Number(league?.settings?.playoff_week_start) || 0;
  if (!league || startWeek < 1 || week < startWeek) return matchups;
  const [winners, losers] = await Promise.all([getWinnersBracket(leagueId).catch(() => []), getLosersBracket(leagueId).catch(() => [])]);
  return pairByBracket(matchups, week, startWeek, Number(league.settings.playoff_round_type) || 0, winners, losers);
}

export async function getTransactions(
  leagueId: string,
  week: number
): Promise<SleeperTransaction[]> {
  const txns = await sleeperFetch<SleeperTransaction[]>(
    `/league/${leagueId}/transactions/${week}`,
    60
  );
  return txns ?? [];
}

/** Every future draft pick that's changed hands in a league, with who holds it now (`owner_id`) — a pick not in it is still its own team's. */
export async function getTradedPicks(leagueId: string): Promise<SleeperTradedPick[]> {
  return (await sleeperFetch<SleeperTradedPick[]>(`/league/${leagueId}/traded_picks`, 300)) ?? [];
}

export async function getLeagueDrafts(leagueId: string): Promise<SleeperDraft[]> {
  return (await sleeperFetch<SleeperDraft[]>(`/league/${leagueId}/drafts`, 3600)) ?? [];
}

export async function getDraft(draftId: string): Promise<SleeperDraft | null> {
  return sleeperFetch<SleeperDraft>(`/draft/${draftId}`, 3600);
}

export async function getDraftPicks(draftId: string): Promise<SleeperDraftPick[]> {
  return (await sleeperFetch<SleeperDraftPick[]>(`/draft/${draftId}/picks`, 3600)) ?? [];
}

export async function getWinnersBracket(leagueId: string): Promise<SleeperBracketMatch[]> {
  const bracket = await sleeperFetch<SleeperBracketMatch[]>(
    `/league/${leagueId}/winners_bracket`,
    300
  );
  return bracket ?? [];
}

/**
 * The consolation bracket every team that missed the playoffs plays out. Its
 * `p` placements are numbered *within* the bracket (its `p: 1` game decides
 * the best of the non-playoff teams, not 1st overall), so callers have to
 * offset them past however many teams the winners bracket placed — see
 * finalPlacements in league-data.ts.
 */
export async function getLosersBracket(leagueId: string): Promise<SleeperBracketMatch[]> {
  const bracket = await sleeperFetch<SleeperBracketMatch[]>(
    `/league/${leagueId}/losers_bracket`,
    300
  );
  return bracket ?? [];
}

/** Never throws — callers use this only to pick a sensible default view, so a Sleeper outage shouldn't 500 the page. */
export async function getNFLState(): Promise<SleeperNFLState | null> {
  try {
    return await sleeperFetch<SleeperNFLState>(`/state/nfl`, 300);
  } catch {
    return null;
  }
}

/**
 * The season leagues are in now, as Sleeper has it (its league season — the new year's from when leagues roll over to
 * it, before the NFL's season starts) — else, without an answer from Sleeper, the year guessed from the date (see
 * defaultSeason).
 */
export async function getCurrentSeason(): Promise<string> {
  const state = await getNFLState();
  return state?.league_season || state?.season || defaultSeason();
}

interface SleeperWeeklyEntry {
  player_id: string;
  /** The team the player was on that week. */
  team?: string | null;
  /** Raw per-category stat line (pass_td, rec, rec_yd, bonus_rec_te, ...) plus Sleeper's own pts_ppr/pts_half_ppr/pts_std rollups — same stat-key vocabulary as a league's scoring_settings and a completed matchup's players_points. */
  stats?: Record<string, number> | null;
}

/** One player's line for a week: their stats (projected or actual) and the team they played for. */
export interface WeeklyPlayerLine {
  stats: Record<string, number>;
  team: string | null;
}

const SLEEPER_WEEKLY_BASE = "https://api.sleeper.app";
const weeklyLinesCache = new Map<string, { expiresAt: number; promise: Promise<Record<string, WeeklyPlayerLine>> }>();

/**
 * Every player's stat line for a week, keyed by player id — "projections" for
 * what Sleeper expects, "stats" for what's happened so far (updated as games
 * are played). Unlike everything else in this file, neither is part of
 * Sleeper's documented public API (docs.sleeper.com has no such endpoints) —
 * they're the same undocumented endpoints the Sleeper app itself and various
 * community tools rely on. Never throws and returns an empty map on any
 * failure (network error, unexpected response shape, endpoint change). These
 * are the same NFL-wide numbers regardless of league, so they're cached for
 * `ttlSeconds` and shared across every league rather than refetched per league.
 */
export async function getWeeklyPlayerLines(
  kind: "projections" | "stats",
  season: string,
  week: number,
  ttlSeconds = 300
): Promise<Record<string, WeeklyPlayerLine>> {
  const key = `${kind}-${season}-${week}`;
  const cached = weeklyLinesCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.promise;

  const promise = (async () => {
    try {
      const positions = ["QB", "RB", "WR", "TE", "K", "DEF"];
      const url =
        `${SLEEPER_WEEKLY_BASE}/${kind}/nfl/${season}/${week}?season_type=regular&` +
        positions.map((p) => `position[]=${p}`).join("&");
      const res = await fetch(url);
      if (!res.ok) return {};
      const data = (await res.json()) as SleeperWeeklyEntry[] | null;
      const out: Record<string, WeeklyPlayerLine> = {};
      for (const entry of Array.isArray(data) ? data : []) {
        if (entry.player_id && entry.stats) out[entry.player_id] = { stats: entry.stats, team: entry.team ?? null };
      }
      return out;
    } catch {
      return {};
    }
  })();

  weeklyLinesCache.set(key, { expiresAt: Date.now() + ttlSeconds * 1000, promise });
  return promise;
}

/**
 * A single player's projected fantasy points under a league's own scoring
 * rules — summing each projected stat category by that category's point
 * value in `scoringSettings`, the same way Sleeper computes the projection
 * it shows in its own app. Falls back to Sleeper's generic pts_ppr/
 * pts_half_ppr/pts_std rollup (picked by the league's actual reception
 * value) when `scoringSettings` isn't available, and to the flat PPR
 * rollup if even that reception-based pick comes up empty — better an
 * approximate number than none. Exported separately so it's unit-testable
 * without a network call.
 */
export function weighProjection(stats: Record<string, number>, scoringSettings?: Record<string, number>): number | undefined {
  if (scoringSettings) {
    let sum = 0;
    let matched = false;
    for (const [statKey, weight] of Object.entries(scoringSettings)) {
      const projected = stats[statKey];
      if (typeof projected === "number") {
        sum += projected * weight;
        matched = true;
      }
    }
    if (matched) return sum;
    const rec = scoringSettings.rec ?? 0;
    const byRec = rec >= 1 ? stats.pts_ppr : rec > 0 ? stats.pts_half_ppr : stats.pts_std;
    if (typeof byRec === "number") return byRec;
  }
  return stats.pts_ppr ?? stats.pts_half_ppr ?? stats.pts_std;
}

/** This week's fantasy point projection per player, keyed by player id, scored under `scoringSettings` (a league's own custom point values) when given — see `weighProjection`. */
export async function getWeeklyProjections(
  season: string,
  week: number,
  scoringSettings?: Record<string, number>
): Promise<Record<string, number>> {
  const linesById = await getWeeklyPlayerLines("projections", season, week);
  const out: Record<string, number> = {};
  for (const [playerId, { stats }] of Object.entries(linesById)) {
    const pts = weighProjection(stats, scoringSettings);
    if (typeof pts === "number") out[playerId] = pts;
  }
  return out;
}

/**
 * The fantasy week to show matchups/standings for. During the NFL preseason,
 * Sleeper's `week` field counts preseason weeks (1, 2, 3...), not fantasy
 * weeks — fantasy schedules don't start until the regular season, so using
 * that number directly would fetch/display a nonexistent or wrong week.
 * Preview regular season week 1 instead until the real season begins.
 */
export async function getCurrentWeek(): Promise<number> {
  const state = await getNFLState();
  if (!state) return 1;
  if (state.season_type === "pre") return 1;
  return state.week && state.week >= 1 ? state.week : 1;
}

/**
 * Which week's recap write-up should be open right now. Unlike `getCurrentWeek`,
 * this is 0 during the preseason (the free-write "Preseason" slot) and, once the
 * season starts, holds on the just-finished week through Tuesday night — Sleeper's
 * own `week` counter flips over on Tuesday, right when Monday Night Football has
 * just settled and there's a recap left to write — before advancing to the next
 * week's slot at Wednesday 12am.
 */
/**
 * Which week's write-up opens at first, the NFL's week being `currentWeek` and today `day` (0 Sunday … 6 Saturday):
 * last week's on Tuesday and Wednesday — the days between, while it's being written up — and this week's from
 * Thursday, once the next games start.
 */
export function recapWeekFor(currentWeek: number, day: number): number {
  return day === 2 || day === 3 ? Math.max(0, currentWeek - 1) : currentWeek;
}

export async function getRecapWeek(): Promise<number> {
  const state = await getNFLState();
  if (!state) return 0;
  if (state.season_type === "pre") return 0;
  const week = state.week && state.week >= 1 ? state.week : 1;
  const isTuesday = new Date().getDay() === 2;
  return isTuesday && week > 1 ? week - 1 : week;
}

/** A Sleeper avatar's image URL — the small thumbnail by default, `"full"` for one shown large. */
export function avatarUrl(avatarId: string | null | undefined, size: "thumb" | "full" = "thumb"): string | null {
  if (!avatarId) return null;
  return size === "full" ? `https://sleepercdn.com/avatars/${avatarId}` : `https://sleepercdn.com/avatars/thumbs/${avatarId}`;
}

/**
 * A manager's team-branded picture for this league — the custom image they
 * set on their roster (Sleeper stores it as `metadata.avatar`, already a
 * full CDN URL for a custom upload) — rather than their personal Sleeper
 * account avatar. Falls back to the account avatar only if no team picture
 * was set, same as Sleeper's own app does.
 */
export function teamAvatarUrl(user: SleeperLeagueUser | undefined | null): string | null {
  const teamAvatar = user?.metadata?.avatar;
  if (teamAvatar) return teamAvatar.startsWith("http") ? teamAvatar : avatarUrl(teamAvatar);
  return avatarUrl(user?.avatar);
}

/** Sleeper's player headshot CDN — same convention as avatarUrl, keyed by player id instead of avatar id. Not every player has a real photo; callers should handle a broken image. */
export function playerHeadshotUrl(playerId: string): string {
  return `https://sleepercdn.com/content/nfl/players/thumb/${playerId}.jpg`;
}

/** The same photo at full size, for where it's drawn big (a player's card). */
export function playerPhotoUrl(playerId: string): string {
  return `https://sleepercdn.com/content/nfl/players/${playerId}.jpg`;
}

/**
 * The same headshot, routed through wsrv.nl's image proxy. Unlike Sleeper's
 * team-avatar CDN (which does send CORS headers), the player-photo path
 * above doesn't — so a canvas-bound `<img crossOrigin="anonymous">` (needed
 * to keep the recap graphic exportable) fails to load it and falls back to
 * initials. wsrv.nl fetches the image server-side and re-serves it with
 * `Access-Control-Allow-Origin: *`, sidestepping that without touching the
 * plain <img> usage elsewhere (PlayerHeadshot), which has no CORS need.
 */
export function playerHeadshotUrlForCanvas(playerId: string): string {
  const raw = playerHeadshotUrl(playerId).replace(/^https:\/\//, "");
  return `https://wsrv.nl/?url=${encodeURIComponent(raw)}`;
}

/**
 * A team avatar/logo, routed through the same wsrv.nl proxy as
 * playerHeadshotUrlForCanvas above — team logos come from teamAvatarUrl(),
 * which for a custom-uploaded team picture (`metadata.avatar`) can be
 * hosted anywhere, and even Sleeper's own avatar CDN doesn't reliably send
 * CORS headers for every avatar. A canvas-bound `<img crossOrigin="anonymous">`
 * silently fails to load without them and falls back to initials — exactly
 * what was happening to team logos in the exported graphic. DOM usage
 * elsewhere (the on-screen write-up editor) keeps using the raw
 * URL from teamAvatarUrl() directly — no canvas involved, no CORS need, and
 * no reason to add a network hop there.
 */
export function teamAvatarUrlForCanvas(url: string): string {
  return `https://wsrv.nl/?url=${encodeURIComponent(url.replace(/^https:\/\//, ""))}`;
}

/** Walks the previous_league_id chain to find every linked season, newest first. */
export async function getLeagueHistoryChain(leagueId: string): Promise<SleeperLeague[]> {
  const chain: SleeperLeague[] = [];
  let currentId: string | null = leagueId;
  const seen = new Set<string>();
  while (currentId && !seen.has(currentId)) {
    seen.add(currentId);
    const league = await getLeague(currentId);
    if (!league) break;
    chain.push(league);
    currentId = league.previous_league_id || null;
  }
  return chain;
}
