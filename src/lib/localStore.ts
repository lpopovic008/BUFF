// Browser-only persistence for app config and the recap archive.
// GitHub Pages is static hosting — there's no server to write files to —
// so everything lives in this browser's localStorage instead. That means
// settings and saved recaps are per-browser, not synced across devices.

import { joinRecapModel, withRecapDefaults, type RecapModel } from "./recap-model";
import { mergeCollections, sameJson } from "./merge-keep";
import type { PayoutPlan } from "./payout-plan";
import { leagueReadable } from "./sites/readable";
import { LINK_ONLY_SEASON, siteLeagueId } from "./sites/ids";
import { yahooLeagueKey } from "./sites/urls";

const CONFIG_KEY = "commish:config";
const RECAPS_KEY = "commish:recaps";
const BOWL_PICKS_KEY = "commish:bowl-picks";
const DRAFT_TARGETS_KEY = "commish:draft-targets";
const PAYOUT_PLANS_KEY = "commish:payout-plans";
const RECAP_LAYOUTS_KEY = "commish:recap-layouts";
const PLAYER_MARKS_KEY = "commish:player-marks";
const VALUES_VIEW_KEY = "commish:values-view";
const BRACKET_PICKS_KEY = "commish:bracket-picks";
const BRACKET_ENTRIES_KEY = "commish:bracket-entries";
const BRACKET_LEAGUES_KEY = "commish:bracket-leagues";
const USERNAME_KEY = "commish:username";

export interface TrackedLeague {
  /** Sleeper's id for it, or for a league on another site, one saying which site, season and league (see sites/ids). */
  leagueId: string;
  /** A league on another site: its page there, to open it at. */
  url?: string;
  /** A league on another site: which of its teams is yours — its roster id here (see sites/teams). */
  myTeam?: string;
  nickname?: string;
  /** Whether you're a commissioner of this league — Sleeper's own is_owner flag, kept current by discovery and Settings. */
  isCommish: boolean;
  /** Left out of the whole app — the ticker, the starters, the map, the Red Zone, your record and your teams — though still listed in Settings, to show again. */
  hidden?: boolean;
}

/**
 * The leagues to show anywhere in the app: every tracked one but those hidden in Settings — and those on another site
 * that can't be read here yet (link only, see sites/readable).
 */
export function visibleLeagues(leagues: TrackedLeague[]): TrackedLeague[] {
  return leagues.filter((l) => !l.hidden && leagueReadable(l.leagueId));
}

/**
 * A league on ESPN or Yahoo as it was kept before leagues on other sites could be read — a link, apart from the
 * rest. Each one's moved into the one list of leagues as it's read (see withLinksMoved), so none is kept now.
 */
export interface ExternalLeague {
  id: string;
  platform: "espn" | "yahoo";
  url: string;
  nickname?: string;
  leagueId?: string;
  season?: string;
}

export interface AppConfig {
  sleeperUsername: string | null;
  sleeperUserId: string | null;
  season: string;
  leagues: TrackedLeague[];
  externalLeagues: ExternalLeague[];
  /**
   * OAuth "Web application" Client ID for Google Identity Services (see
   * google-auth.ts), pasted in on Settings. Lets "Save to Doc" work without
   * anyone touching the repo's GitHub Actions variables — set per browser,
   * same as everything else in this config. Falls back to the build-time
   * NEXT_PUBLIC_GOOGLE_CLIENT_ID (see google-config.ts) when unset.
   */
  googleClientId: string | null;
  /**
   * Count the week still being played as if it ended now — its results in
   * records, standings, streaks and head-to-heads, its payouts in the payout
   * table — rather than waiting for Sleeper to make it official.
   */
  asItStands?: boolean;
  /**
   * The Red Zone's plays in full: ESPN's whole description under each. Off (the default), each player's line says
   * what he did instead ("-1 yard rush") and the description's left out.
   */
  fullPlays?: boolean;
}

const DEFAULT_CONFIG: AppConfig = {
  sleeperUsername: null,
  sleeperUserId: null,
  season: String(new Date().getFullYear()),
  leagues: [],
  externalLeagues: [],
  googleClientId: null,
};

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

// A tiny pub-sub so supabase-sync.ts can push to a signed-in user's account
// shortly after any local write, without this file needing to know sync
// exists. Fired from the
// 4 low-level write functions below — every higher-level setter (saveRecap,
// upsertLeague, saveBowlPicks, ...) already funnels through one of them.
const localWriteListeners = new Set<() => void>();

export function onLocalWrite(listener: () => void): () => void {
  localWriteListeners.add(listener);
  return () => localWriteListeners.delete(listener);
}

function notifyLocalWrite(): void {
  for (const listener of localWriteListeners) listener();
}

export function getConfig(): AppConfig {
  if (!isBrowser()) return DEFAULT_CONFIG;
  try {
    const raw = window.localStorage.getItem(CONFIG_KEY);
    if (!raw) return DEFAULT_CONFIG;
    return withLinksMoved({ ...DEFAULT_CONFIG, ...(JSON.parse(raw) as Partial<AppConfig>) });
  } catch {
    return DEFAULT_CONFIG;
  }
}

/**
 * ESPN and Yahoo links kept apart from the leagues (see ExternalLeague) moved into them, after the rest: each as its
 * league, where its link said which; else as a link alone (see sites/readable).
 */
export function withLinksMoved(config: AppConfig): AppConfig {
  if (!config.externalLeagues?.length) return config;
  const leagues = [...config.leagues];
  for (const e of config.externalLeagues) {
    const season = e.season ?? config.season;
    const id = e.leagueId
      ? siteLeagueId({ site: e.platform, season, id: e.platform === "yahoo" ? yahooLeagueKey(e.leagueId, season, config.season) : e.leagueId })
      : siteLeagueId({ site: e.platform, season: LINK_ONLY_SEASON, id: e.id });
    if (!leagues.some((l) => l.leagueId === id)) leagues.push({ leagueId: id, nickname: e.nickname, isCommish: false, url: e.url });
  }
  return { ...config, leagues, externalLeagues: [] };
}

/**
 * Adds a league on another site (from its link, see sites/urls) after the rest — or, if it's there already, notes its
 * link and the team the link's to. With no Sleeper account to know you by, you're "me" (see sites/teams).
 */
export function addSiteLeague(league: { leagueId: string; url: string; team?: string; nickname?: string }): AppConfig {
  const config = getConfig();
  const was = config.leagues.find((l) => l.leagueId === league.leagueId);
  if (was) {
    was.url = league.url;
    if (league.team) was.myTeam = league.team;
  } else {
    config.leagues.push({ leagueId: league.leagueId, url: league.url, myTeam: league.team, nickname: league.nickname, isCommish: false });
  }
  if (!config.sleeperUserId) config.sleeperUserId = "me";
  saveConfig(config);
  return config;
}

/** Says which team is yours in a league on another site (its roster id), or (null) lets the site say. */
export function setMyTeam(leagueId: string, team: string | null): AppConfig {
  const config = getConfig();
  config.leagues = config.leagues.map((l) => (l.leagueId === leagueId ? { ...l, myTeam: team ?? undefined } : l));
  saveConfig(config);
  return config;
}

/** Names a league (its nickname), as its site calls it once it's been read. */
export function nameLeague(leagueId: string, name: string): AppConfig {
  const config = getConfig();
  config.leagues = config.leagues.map((l) => (l.leagueId === leagueId ? { ...l, nickname: name } : l));
  saveConfig(config);
  return config;
}

export function saveConfig(config: AppConfig): void {
  if (!isBrowser()) return;
  window.localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
  notifyLocalWrite();
}

export function upsertLeague(league: TrackedLeague): AppConfig {
  const config = getConfig();
  const i = config.leagues.findIndex((l) => l.leagueId === league.leagueId);
  if (i >= 0) config.leagues[i] = { ...config.leagues[i], ...league };
  else config.leagues.push(league);
  saveConfig(config);
  return config;
}

export function removeLeague(leagueId: string): AppConfig {
  const config = getConfig();
  config.leagues = config.leagues.filter((l) => l.leagueId !== leagueId);
  saveConfig(config);
  return config;
}

/** Turns "as it stands" on or off (see AppConfig.asItStands). */
export function setAsItStands(on: boolean): AppConfig {
  const config = { ...getConfig(), asItStands: on };
  saveConfig(config);
  return config;
}

/** The Red Zone's plays in full or simple (see AppConfig.fullPlays). */
export function setFullPlays(on: boolean): AppConfig {
  const config = { ...getConfig(), fullPlays: on };
  saveConfig(config);
  return config;
}

/** Shows or hides a league across the app (see TrackedLeague.hidden). */
export function toggleLeagueHidden(leagueId: string): AppConfig {
  const config = getConfig();
  config.leagues = config.leagues.map((l) => (l.leagueId === leagueId ? { ...l, hidden: !l.hidden } : l));
  saveConfig(config);
  return config;
}

/**
 * Brings each league's commissioner flag in line with Sleeper's, by league
 * id. Saves (and reports) only when something actually changed.
 */
export function updateCommishFlags(flags: Record<string, boolean>): boolean {
  const config = getConfig();
  let changed = false;
  config.leagues = config.leagues.map((l) => {
    if (!(l.leagueId in flags) || flags[l.leagueId] === l.isCommish) return l;
    changed = true;
    return { ...l, isCommish: flags[l.leagueId] };
  });
  if (changed) saveConfig(config);
  return changed;
}

/**
 * Moves a league one slot up or down. The stored array order is the display
 * order everywhere, so this is all reordering needs to be.
 */
export function moveLeague(leagueId: string, direction: "up" | "down"): AppConfig {
  const config = getConfig();
  const from = config.leagues.findIndex((l) => l.leagueId === leagueId);
  if (from < 0) return config;
  const to = direction === "up" ? from - 1 : from + 1;
  if (to < 0 || to >= config.leagues.length) return config;
  const [moved] = config.leagues.splice(from, 1);
  config.leagues.splice(to, 0, moved);
  saveConfig(config);
  return config;
}

export interface SavedRecap {
  leagueId: string;
  season: string;
  week: number;
  title: string;
  /** The flat text this recap flattens to — what the archive list, save/copy actions, and Google Doc export all use. Always kept in sync with `model` when one is saved alongside it. */
  body: string;
  /**
   * The recap editor's per-header fields (see recap-model.ts), saved
   * alongside `body` so reopening this recap keeps every box independently
   * editable instead of collapsing back to one flat field. Absent for recaps
   * saved before the header boxes existed, or for leagues without the
   * commissioner house style — those reopen in the plain text box.
   */
  model?: RecapModel;
  savedAt: string;
}

function recapKey(leagueId: string, season: string, week: number): string {
  return `${leagueId}:${season}:${week}`;
}

function readRecaps(): Record<string, SavedRecap> {
  if (!isBrowser()) return {};
  try {
    const raw = window.localStorage.getItem(RECAPS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, SavedRecap>) : {};
  } catch {
    return {};
  }
}

function writeRecaps(recaps: Record<string, SavedRecap>): void {
  if (!isBrowser()) return;
  window.localStorage.setItem(RECAPS_KEY, JSON.stringify(recaps));
  notifyLocalWrite();
}

export function saveRecap(recap: SavedRecap): void {
  const recaps = readRecaps();
  recaps[recapKey(recap.leagueId, recap.season, recap.week)] = recap;
  writeRecaps(recaps);
}

export function getRecap(leagueId: string, season: string, week: number): SavedRecap | null {
  const recaps = readRecaps();
  return recaps[recapKey(leagueId, season, week)] ?? null;
}

export function deleteRecap(leagueId: string, season: string, week: number): void {
  const recaps = readRecaps();
  delete recaps[recapKey(leagueId, season, week)];
  writeRecaps(recaps);
}

/** The commish's picks for a week's marquee matchup(s) — a name plus the two teams (by roster id) it's between, to build the recap's "Matchup of the Week" narratives around. */
export interface BowlGamePick {
  name: string;
  rosterIds: number[];
}

export interface RecapBowlPicks {
  /** Matchup of the Week (#1). */
  bowlOfWeek: BowlGamePick;
  /** Matchup of the Week #2 — "Honorable Mention", as it was once called. */
  honorableBowl: BowlGamePick;
  /** Matchups of the Week #3 on, in order (absent on picks saved before there could be more than two). */
  more?: BowlGamePick[];
}

const EMPTY_BOWL_PICK: BowlGamePick = { name: "", rosterIds: [] };

/** A week's pick for its nth Matchup of the Week (1-based) — empty when there isn't one. */
export function pickAt(picks: RecapBowlPicks | null | undefined, n: number): BowlGamePick {
  if (!picks) return EMPTY_BOWL_PICK;
  if (n === 1) return picks.bowlOfWeek;
  if (n === 2) return picks.honorableBowl;
  return picks.more?.[n - 3] ?? EMPTY_BOWL_PICK;
}

/** The picks with the nth Matchup of the Week's (1-based) replaced. */
export function withPickAt(picks: RecapBowlPicks, n: number, pick: BowlGamePick): RecapBowlPicks {
  if (n === 1) return { ...picks, bowlOfWeek: pick };
  if (n === 2) return { ...picks, honorableBowl: pick };
  const more = [...(picks.more ?? [])];
  while (more.length < n - 3) more.push({ ...EMPTY_BOWL_PICK });
  more[n - 3] = pick;
  return { ...picks, more };
}
const EMPTY_BOWL_PICKS: RecapBowlPicks = { bowlOfWeek: { ...EMPTY_BOWL_PICK }, honorableBowl: { ...EMPTY_BOWL_PICK } };

function readBowlPicks(): Record<string, RecapBowlPicks> {
  if (!isBrowser()) return {};
  try {
    const raw = window.localStorage.getItem(BOWL_PICKS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, RecapBowlPicks>) : {};
  } catch {
    return {};
  }
}

function writeBowlPicks(picks: Record<string, RecapBowlPicks>): void {
  if (!isBrowser()) return;
  window.localStorage.setItem(BOWL_PICKS_KEY, JSON.stringify(picks));
  notifyLocalWrite();
}

/** Stored separately from SavedRecap so setting picks doesn't imply a recap draft has been saved. */
export function getBowlPicks(leagueId: string, season: string, week: number): RecapBowlPicks {
  const all = readBowlPicks();
  return all[recapKey(leagueId, season, week)] ?? EMPTY_BOWL_PICKS;
}

export function saveBowlPicks(leagueId: string, season: string, week: number, picks: RecapBowlPicks): void {
  const all = readBowlPicks();
  all[recapKey(leagueId, season, week)] = picks;
  writeBowlPicks(all);
}

/** Your Bracket Challenge picks, by season ("2026"): each playoff game's (by its place in the bracket) winner, a team id. */
function readBracketPicks(): Record<string, Record<string, string>> {
  if (!isBrowser()) return {};
  try {
    const raw = window.localStorage.getItem(BRACKET_PICKS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, Record<string, string>>) : {};
  } catch {
    return {};
  }
}

function writeBracketPicks(picks: Record<string, Record<string, string>>): void {
  if (!isBrowser()) return;
  window.localStorage.setItem(BRACKET_PICKS_KEY, JSON.stringify(picks));
  notifyLocalWrite();
}

export function getBracketPicks(season: string): Record<string, string> {
  return readBracketPicks()[season] ?? {};
}

export function saveBracketPicks(season: string, picks: Record<string, string>): void {
  writeBracketPicks({ ...readBracketPicks(), [season]: picks });
}

/** Your Bracket Challenge brackets as you last submitted them, by season — what the leagues score (your picks above
 * are only what you've picked since, till you submit them). */
function readBracketEntries(): Record<string, Record<string, string>> {
  if (!isBrowser()) return {};
  try {
    const raw = window.localStorage.getItem(BRACKET_ENTRIES_KEY);
    return raw ? (JSON.parse(raw) as Record<string, Record<string, string>>) : {};
  } catch {
    return {};
  }
}

function writeBracketEntries(entries: Record<string, Record<string, string>>): void {
  if (!isBrowser()) return;
  window.localStorage.setItem(BRACKET_ENTRIES_KEY, JSON.stringify(entries));
  notifyLocalWrite();
}

/** Your bracket for `season` as you submitted it — or null, if you haven't. */
export function getBracketEntry(season: string): Record<string, string> | null {
  return readBracketEntries()[season] ?? null;
}

export function saveBracketEntry(season: string, picks: Record<string, string>): void {
  writeBracketEntries({ ...readBracketEntries(), [season]: picks });
}

/** A Bracket Challenge league you're in: its code (all a league is — see supabase/functions/bracket), and its name. */
export interface BracketLeague {
  code: string;
  name: string;
  /** You made it. */
  owner?: boolean;
}

export function getBracketLeagues(): BracketLeague[] {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(BRACKET_LEAGUES_KEY);
    return raw ? (JSON.parse(raw) as BracketLeague[]) : [];
  } catch {
    return [];
  }
}

export function saveBracketLeagues(leagues: BracketLeague[]): void {
  if (!isBrowser()) return;
  window.localStorage.setItem(BRACKET_LEAGUES_KEY, JSON.stringify(leagues));
  notifyLocalWrite();
}

/**
 * Your username: what other players see of you (the Bracket Challenge's leaderboards) — never your real name. Set in
 * Settings, once it's been checked no one else has it (see claimUsername), and kept with the account.
 */
export function getUsername(): string {
  if (!isBrowser()) return "";
  try {
    return window.localStorage.getItem(USERNAME_KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveUsername(name: string): void {
  if (!isBrowser()) return;
  window.localStorage.setItem(USERNAME_KEY, name);
  notifyLocalWrite();
}

/**
 * Draft Room's tagged/marked target players — keyed by player identity
 * (position-name, see draftPoolKey), not grid position, so a tag survives a
 * mode switch (dynasty vs fantasy, 1QB vs superflex). Per-browser like
 * everything else here; there's no server to sync it across devices.
 */
export function getDraftTargets(): string[] {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(DRAFT_TARGETS_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export function saveDraftTargets(keys: string[]): void {
  if (!isBrowser()) return;
  window.localStorage.setItem(DRAFT_TARGETS_KEY, JSON.stringify(keys));
  notifyLocalWrite();
}

/**
 * Each league's payout setup (buy-ins and payout rules — see payout-plan.ts),
 * keyed by Sleeper league id. Sleeper mints a new id every season, so a
 * season's money setup stays with that season.
 */
function readPayoutPlans(): Record<string, PayoutPlan> {
  if (!isBrowser()) return {};
  try {
    const raw = window.localStorage.getItem(PAYOUT_PLANS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, PayoutPlan>) : {};
  } catch {
    return {};
  }
}

function writePayoutPlans(plans: Record<string, PayoutPlan>): void {
  if (!isBrowser()) return;
  window.localStorage.setItem(PAYOUT_PLANS_KEY, JSON.stringify(plans));
  notifyLocalWrite();
}

export function getPayoutPlan(leagueId: string): PayoutPlan | null {
  return readPayoutPlans()[leagueId] ?? null;
}

export function savePayoutPlan(leagueId: string, plan: PayoutPlan): void {
  const all = readPayoutPlans();
  all[leagueId] = plan;
  writePayoutPlans(all);
}

/**
 * Each league's recap layout — which sections its write-ups have, in order
 * (see recap-model.ts's RecapModel.layout) — keyed by Sleeper league id. The
 * last one set is what every new week's write-up starts from.
 */
function readRecapLayouts(): Record<string, string[]> {
  if (!isBrowser()) return {};
  try {
    const raw = window.localStorage.getItem(RECAP_LAYOUTS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string[]>) : {};
  } catch {
    return {};
  }
}

function writeRecapLayouts(layouts: Record<string, string[]>): void {
  if (!isBrowser()) return;
  window.localStorage.setItem(RECAP_LAYOUTS_KEY, JSON.stringify(layouts));
  notifyLocalWrite();
}

export function getRecapLayout(leagueId: string): string[] | null {
  return readRecapLayouts()[leagueId] ?? null;
}

export function saveRecapLayout(leagueId: string, layout: string[]): void {
  const all = readRecapLayouts();
  all[leagueId] = layout;
  writeRecapLayouts(all);
}

const HOME_VIEW_KEY = "commish:home-view";

/** A player whose graph is up, in the game it's from — `auto` if it was put up on its own (see autoGraphs below), to
 * come down once that game's over; one tapped open stays up till it's closed. */
export interface GraphPick {
  playerId: string;
  gameId: string;
  auto?: boolean;
}

/**
 * How the home page was last left on this browser: the players whose graphs
 * were up (for the week they're from), the starters list's view and the
 * games hidden from the map and the Red Zone, and the league page's bench sort. Like the
 * sync state, it describes this browser — never synced, and writing it never
 * fires onLocalWrite.
 */
export interface HomeView {
  graphs?: { week: number; picks: GraphPick[] };
  /** The kickoff windows whose start has been seen to (their top scorers' graphs put up, or graphs already up), for
   * the week they're from — so none's put up twice, nor again once closed. */
  autoGraphs?: { week: number; blocks: string[] };
  /** The starters list's bar: 1 Team, 2 VS, 3 ALL. */
  startersView?: number;
  /** The games hidden from the map and the Red Zone (their matchups swiped over), for the week they're from. */
  hiddenGames?: { week: number; ids: string[] };
  /** How the league page's bench is sorted (see BENCH_SORTS). */
  benchSort?: string;
  /** The exported write-up graphic's look (see RECAP_THEMES in recap-graphic.ts) — the app's own, unless picked. */
  exportTheme?: string;
}

export function getHomeView(): HomeView {
  if (!isBrowser()) return {};
  try {
    const raw = window.localStorage.getItem(HOME_VIEW_KEY);
    return raw ? (JSON.parse(raw) as HomeView) : {};
  } catch {
    return {};
  }
}

export function saveHomeView(patch: Partial<HomeView>): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(HOME_VIEW_KEY, JSON.stringify({ ...getHomeView(), ...patch }));
  } catch {
    // Storage full or blocked: the page just starts fresh next time.
  }
}

const SYNC_STATE_KEY = "commish:sync-state";

/**
 * This browser's own view of where it stands with Google Drive sync — never
 * part of exportAllData/importAllData's payload (it describes this browser,
 * not the league data) and writing it never fires onLocalWrite (it's not
 * itself data worth syncing, and doing so would make every sync retrigger
 * another sync).
 */
export interface SyncState {
  /** When this browser last changed anything, per Date.now() — bumped on every onLocalWrite notification. */
  lastLocalWriteAt: number;
  /** When this browser's data last matched what's on Drive (a push it made, or a pull it applied). */
  lastSyncedAt: number;
  /** The account it last synced with — another one signed in here (or none yet) is a first sync, see reconcile. */
  userId?: string;
}

const DEFAULT_SYNC_STATE: SyncState = { lastLocalWriteAt: 0, lastSyncedAt: 0 };

export function getSyncState(): SyncState {
  if (!isBrowser()) return DEFAULT_SYNC_STATE;
  try {
    const raw = window.localStorage.getItem(SYNC_STATE_KEY);
    return raw ? { ...DEFAULT_SYNC_STATE, ...(JSON.parse(raw) as Partial<SyncState>) } : DEFAULT_SYNC_STATE;
  } catch {
    return DEFAULT_SYNC_STATE;
  }
}

export function saveSyncState(state: SyncState): void {
  if (!isBrowser()) return;
  window.localStorage.setItem(SYNC_STATE_KEY, JSON.stringify(state));
}

const SYNC_BASE_KEY = "commish:sync-base";

/** What's typed into write-ups: each saved write-up, and the names (and teams) of its Matchups of the Week. */
export interface TypedData {
  recaps: Record<string, SavedRecap>;
  bowlPicks: Record<string, RecapBowlPicks>;
}

/**
 * What's typed (see TypedData) as this browser and the account last agreed on — the base the two are merged against
 * (see mergeTypedData). Like SyncState, about this browser alone: never synced, and writing it never fires onLocalWrite.
 */
function getSyncBase(): TypedData | null {
  if (!isBrowser()) return null;
  try {
    const raw = window.localStorage.getItem(SYNC_BASE_KEY);
    return raw ? (JSON.parse(raw) as TypedData) : null;
  } catch {
    return null;
  }
}

export function saveSyncBase(data: TypedData): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(SYNC_BASE_KEY, JSON.stringify(data));
  } catch {
    // Storage full: the next merge just keeps everything both sides have.
  }
}

/**
 * Merges the account's copy of what's typed into write-ups into this browser's, so nothing typed on either side is
 * ever lost (see merge-keep.ts): what only one side changed since they last agreed, that side's; what both changed,
 * both kept, one added onto the other. A write-up whose sections were merged has its flat text worked out afresh
 * from them. Writes the result here (when it's changed anything) and returns it.
 */
export function mergeTypedData(remote: Partial<TypedData>): TypedData {
  const base = getSyncBase();
  const [localRecaps, localPicks] = [readRecaps(), readBowlPicks()];
  const recaps = mergeCollections(base?.recaps, localRecaps, remote.recaps ?? {});
  for (const [key, recap] of Object.entries(recaps)) {
    const was = localRecaps[key];
    if (recap.model && (!was || !sameJson(was.model, recap.model))) {
      const model = withRecapDefaults(recap.model);
      recaps[key] = { ...recap, model, body: joinRecapModel(model) };
    }
    // Saved the later of the two.
    const other = remote.recaps?.[key];
    if (was && other) recaps[key] = { ...recaps[key], savedAt: was.savedAt > other.savedAt ? was.savedAt : other.savedAt };
  }
  const bowlPicks = mergeCollections(base?.bowlPicks, localPicks, remote.bowlPicks ?? {});
  if (!sameJson(recaps, localRecaps)) writeRecaps(recaps);
  if (!sameJson(bowlPicks, localPicks)) writeBowlPicks(bowlPicks);
  return { recaps, bowlPicks };
}

/** A player you've marked from his card: one you're interested in getting (buy), or looking to get rid of (sell). */
export type PlayerMark = "buy" | "sell";

/**
 * The players you've marked, by Sleeper player id — on the Values page's lists of who to buy and sell in each of your
 * leagues. Per-browser like everything else here (and synced with the rest, signed in).
 */
export function getPlayerMarks(): Record<string, PlayerMark> {
  if (!isBrowser()) return {};
  try {
    const raw = window.localStorage.getItem(PLAYER_MARKS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, PlayerMark>) : {};
  } catch {
    return {};
  }
}

export function savePlayerMarks(marks: Record<string, PlayerMark>): void {
  if (!isBrowser()) return;
  window.localStorage.setItem(PLAYER_MARKS_KEY, JSON.stringify(marks));
  notifyLocalWrite();
}

/**
 * How the Values page was left: the scoring its values are for, each column's values hidden and each number column's
 * range (by the column's key), what the table's sorted by and which way, what's searched for, and whether it's every
 * player or one of your leagues (its id; "all", every player). Kept as it's changed, and synced with the rest, signed
 * in — so filters worked out once are there the next time, on any device.
 */
export interface ValuesView {
  listType: "dynasty" | "fantasy";
  leagueFormat: "superflex" | "oneQB";
  tep: "standard" | "tep";
  hidden: Record<string, string[]>;
  ranges: Record<string, { min: number | null; max: number | null }>;
  /** A stat sorted by (its id), or none. */
  sortBy: string | null;
  /** One of the player's own columns sorted by (none: by value, or the stat), and which way. */
  order: { key: string | null; asc: boolean };
  query: string;
  pickedId: string;
  /** Which weeks the stats are over (see WeekSpan in season-stats.ts): "season", "last4", "w5-9"... */
  weeks: string;
}

export const DEFAULT_VALUES_VIEW: ValuesView = {
  listType: "dynasty",
  leagueFormat: "superflex",
  tep: "standard",
  hidden: {},
  ranges: {},
  sortBy: null,
  order: { key: null, asc: false },
  query: "",
  pickedId: "all",
  weeks: "season",
};

export function getValuesView(): ValuesView {
  if (!isBrowser()) return DEFAULT_VALUES_VIEW;
  try {
    const raw = window.localStorage.getItem(VALUES_VIEW_KEY);
    // (Anything missing from an older one, as it starts.)
    return raw ? { ...DEFAULT_VALUES_VIEW, ...(JSON.parse(raw) as Partial<ValuesView>) } : DEFAULT_VALUES_VIEW;
  } catch {
    return DEFAULT_VALUES_VIEW;
  }
}

export function saveValuesView(view: ValuesView): void {
  if (!isBrowser()) return;
  window.localStorage.setItem(VALUES_VIEW_KEY, JSON.stringify(view));
  notifyLocalWrite();
}

/** Exports everything as a JSON blob the user can save as a manual backup or move to another browser. */
export function exportAllData(): string {
  return JSON.stringify(
    {
      config: getConfig(),
      recaps: readRecaps(),
      bowlPicks: readBowlPicks(),
      draftTargets: getDraftTargets(),
      payoutPlans: readPayoutPlans(),
      recapLayouts: readRecapLayouts(),
      playerMarks: getPlayerMarks(),
      valuesView: getValuesView(),
      bracketPicks: readBracketPicks(),
      bracketEntries: readBracketEntries(),
      bracketLeagues: getBracketLeagues(),
      username: getUsername(),
    },
    null,
    2
  );
}

export function importAllData(json: string): void {
  const parsed = JSON.parse(json) as {
    config?: AppConfig;
    recaps?: Record<string, SavedRecap>;
    bowlPicks?: Record<string, RecapBowlPicks>;
    draftTargets?: string[];
    payoutPlans?: Record<string, PayoutPlan>;
    recapLayouts?: Record<string, string[]>;
    playerMarks?: Record<string, PlayerMark>;
    valuesView?: ValuesView;
    bracketPicks?: Record<string, Record<string, string>>;
    bracketEntries?: Record<string, Record<string, string>>;
    bracketLeagues?: BracketLeague[];
    username?: string;
  };
  if (parsed.config) saveConfig(parsed.config);
  if (parsed.recaps) writeRecaps(parsed.recaps);
  if (parsed.bowlPicks) writeBowlPicks(parsed.bowlPicks);
  if (parsed.draftTargets) saveDraftTargets(parsed.draftTargets);
  if (parsed.payoutPlans) writePayoutPlans(parsed.payoutPlans);
  if (parsed.recapLayouts) writeRecapLayouts(parsed.recapLayouts);
  if (parsed.playerMarks) savePlayerMarks(parsed.playerMarks);
  if (parsed.valuesView) saveValuesView({ ...DEFAULT_VALUES_VIEW, ...parsed.valuesView });
  if (parsed.bracketPicks) writeBracketPicks(parsed.bracketPicks);
  if (parsed.bracketEntries) writeBracketEntries(parsed.bracketEntries);
  if (parsed.bracketLeagues) saveBracketLeagues(parsed.bracketLeagues);
  if (typeof parsed.username === "string") saveUsername(parsed.username);
}
