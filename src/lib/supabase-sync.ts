"use client";

// Syncs every browser-local thing this app keeps (config, recap archive,
// bowl picks, draft targets — see localStore.ts's exportAllData) through a
// single row in Postgres, keyed by the signed-in user — the same job
// google-drive-sync.ts used to do through a hidden file in Drive, just
// backed by a real account instead of a Drive OAuth token (see
// docs/architecture.md for why this replaced Drive sync rather than running
// alongside it).
//
// The reconciliation logic below is a direct port of
// google-drive-sync.ts's decideSyncAction/reconcile — same last-write-wins
// tradeoff, same reasoning: this is for one person's own devices, never two
// people editing at once, so comparing "when did each side last actually
// change" is enough; there's no real multi-writer conflict to resolve.
//
// Except for what's typed into write-ups (see localStore.ts's TypedData):
// that's never replaced wholesale either way. Every pull and every push merges
// the two copies first (see mergeTypedData, merge-keep.ts), so nothing typed on
// one device is ever lost to an older or emptier copy from another — and
// anything typed but not yet saved is saved first (see pending-saves.ts).
//
// Settings go with the account: the leagues and Sleeper username (the config), the look (theme), and the logins that
// read leagues on other sites (your ESPN cookies, your Yahoo sign-in — see sites/logins), so a device you sign in on
// has every league working without logging in anywhere again, until you remove them. (A backup file never has those.)
// And a device's first sync with an account adds what it had to the account's rather than losing it (see
// mergeFirstSync).

import {
  AppConfig,
  exportAllData,
  importAllData,
  mergeTypedData,
  onLocalWrite,
  getSyncState,
  saveSyncBase,
  saveSyncState,
  SyncState,
  TypedData,
} from "./localStore";
import { sameJson } from "./merge-keep";
import { flushPendingSaves } from "./pending-saves";
import { getLogins, onLoginsChange, replaceLogins, SiteLogins } from "./sites/logins";
import { supabase } from "./supabase";
import { getThemePreference, setThemePreference, subscribeThemePreference, ThemePreference } from "./theme";
import { DEFAULT_EXPORT_THEME, getExportTheme, setExportTheme, subscribeExportTheme } from "./export-theme";

/** What the account keeps: everything a backup has (see exportAllData), the look, and the other sites' logins. */
type AccountData = Record<string, unknown> & { theme?: ThemePreference; exportTheme?: string; siteLogins?: SiteLogins };

function accountData(): AccountData {
  return { ...JSON.parse(exportAllData()), theme: getThemePreference(), exportTheme: getExportTheme(), siteLogins: getLogins() };
}

/** The account's copy taken in here: what a backup has (but what's typed, merged apart), then the look and the logins. */
function importAccountData(remote: AccountData): void {
  const { theme, exportTheme, siteLogins, ...rest } = remote;
  importAllData(JSON.stringify({ ...rest, recaps: undefined, bowlPicks: undefined }));
  if (theme) setThemePreference(theme);
  if (exportTheme) setExportTheme(exportTheme);
  // The account's logins, exactly (one removed on another device is gone here too) — once it keeps any at all.
  if (siteLogins) replaceLogins(siteLogins);
}

/**
 * A device's first sync with an account that already has data: the account's copy, with what this device had and the
 * account didn't added to it — its leagues (after the account's), its Sleeper username, its look, its marks, plans and
 * layouts — so signing in never loses anything set up here first. Write-ups are merged apart (see mergeTypedData).
 */
export function mergeFirstSync(remote: AccountData, local: AccountData): AccountData {
  const rc = (remote.config ?? {}) as Partial<AppConfig>;
  const lc = (local.config ?? {}) as Partial<AppConfig>;
  const leagues = [...(rc.leagues ?? [])];
  for (const league of lc.leagues ?? []) if (!leagues.some((l) => l.leagueId === league.leagueId)) leagues.push(league);
  const config: Partial<AppConfig> = { ...lc, ...rc, leagues };
  for (const key of ["sleeperUsername", "sleeperUserId", "googleClientId"] as const) config[key] = rc[key] ?? lc[key] ?? null;
  const both = (key: string) => ({ ...((local[key] as object) ?? {}), ...((remote[key] as object) ?? {}) });
  // Bracket Challenge leagues: the account's, and any this device had joined besides.
  const bracketLeagues = [...((remote.bracketLeagues as { code: string }[]) ?? [])];
  for (const l of (local.bracketLeagues as { code: string }[]) ?? []) if (!bracketLeagues.some((r) => r.code === l.code)) bracketLeagues.push(l);
  const targets = [...new Set([...((remote.draftTargets as string[]) ?? []), ...((local.draftTargets as string[]) ?? [])])];
  return {
    ...local,
    ...remote,
    config,
    draftTargets: targets,
    payoutPlans: both("payoutPlans"),
    recapLayouts: both("recapLayouts"),
    playerMarks: both("playerMarks"),
    bracketPicks: both("bracketPicks"),
    bracketEntries: both("bracketEntries"),
    bracketLeagues,
    // (The account's: one this device set while signed out wasn't checked as no one else's.)
    username: (remote.username as string) || "",
    theme: remote.theme && remote.theme !== "system" ? remote.theme : local.theme,
    exportTheme: remote.exportTheme && remote.exportTheme !== DEFAULT_EXPORT_THEME ? remote.exportTheme : local.exportTheme,
    // The account's logins, and any this device had for a site the account had none for.
    siteLogins: { ...(local.siteLogins ?? {}), ...(remote.siteLogins ?? {}) },
  };
}

export type SyncAction = "pull" | "push" | "noop";

/**
 * What to do given this browser's own sync bookkeeping and the timestamp
 * (null if this account has no row yet — a brand new account, or the first
 * device ever signed into it) of whatever's currently in Postgres. Pulled
 * out as a pure function for the same reason google-drive-sync.ts's
 * decideSyncAction is — testable without mocking a network call.
 */
export function decideSyncAction(local: SyncState, remoteUpdatedAt: number | null): SyncAction {
  if (remoteUpdatedAt === null) return "push";

  const remoteIsNew = remoteUpdatedAt > local.lastSyncedAt;
  const hasUnsyncedLocalChanges = local.lastLocalWriteAt > local.lastSyncedAt;
  if (!remoteIsNew) {
    return hasUnsyncedLocalChanges ? "push" : "noop";
  }
  return remoteUpdatedAt > local.lastLocalWriteAt ? "pull" : "push";
}

/**
 * Writes this browser's current data to this user's row, creating it on the first push from any device — what's
 * typed into write-ups merged with the row's own first (see mergeTypedData), so anything typed on another device
 * since this one last synced is kept, not written over.
 */
export async function pushToSupabase(userId: string): Promise<void> {
  flushPendingSaves();
  const { data: row, error: readError } = await supabase.from("app_data").select("data").eq("user_id", userId).maybeSingle();
  if (readError) throw new Error(readError.message);
  if (row?.data) mergeTypedData(row.data as Partial<TypedData>);
  const data = accountData();
  const { error } = await supabase
    .from("app_data")
    .upsert({ user_id: userId, data, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
  saveSyncBase({ recaps: (data.recaps as TypedData["recaps"]) ?? {}, bowlPicks: (data.bowlPicks as TypedData["bowlPicks"]) ?? {} });
  saveSyncState({ ...getSyncState(), lastSyncedAt: Date.now(), userId });
}

/**
 * Reconciles this browser against this user's Postgres row: pulls it down
 * if it's newer than anything this browser has written, pushes this
 * browser's data up if it has unsynced changes Postgres doesn't have yet
 * (including seeding a brand-new account with whatever this browser already
 * had), or does nothing if the two already agree. Call once on sign-in (see
 * AutoSupabaseSync) and from Settings' "Sync now" button.
 */
export async function reconcile(userId: string): Promise<SyncAction> {
  const { data: row, error } = await supabase
    .from("app_data")
    .select("data, updated_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);

  const remoteUpdatedAt = row ? new Date(row.updated_at).getTime() : null;
  const state = getSyncState();
  // Never synced here, or last with another account: the account's copy, with this device's own added to it (see
  // mergeFirstSync). (Synced here before accounts were noted, it's this one's.)
  const first = !!row && (state.userId ? state.userId !== userId : state.lastSyncedAt === 0);
  let action: SyncAction = first ? "pull" : decideSyncAction(state, remoteUpdatedAt);

  if (action === "pull" && row) {
    flushPendingSaves();
    const fromAccount = row.data as Partial<TypedData> & AccountData;
    const remote = first ? (mergeFirstSync(fromAccount, accountData()) as typeof fromAccount) : fromAccount;
    // Everything but what's typed into write-ups as the account has it; that, merged (see mergeTypedData).
    const untyped = () => ({ ...accountData(), recaps: undefined, bowlPicks: undefined });
    const before = untyped();
    importAccountData(remote);
    // Nothing changed here but what's typed: no reload needed for it (an open write-up takes the merge in as it is).
    if (sameJson(untyped(), before)) action = "noop";
    const merged = mergeTypedData(remote);
    saveSyncState({ lastLocalWriteAt: remoteUpdatedAt!, lastSyncedAt: remoteUpdatedAt!, userId });
    // Anything here the account didn't have yet (typed, or this device's own on a first sync) goes up to it.
    const typedNew = !sameJson(merged.recaps, remote.recaps ?? {}) || !sameJson(merged.bowlPicks, remote.bowlPicks ?? {});
    if (typedNew || (first && !sameJson(remote, fromAccount))) await pushToSupabase(userId);
    else saveSyncBase(merged);
  } else if (action === "push") {
    await pushToSupabase(userId);
  }
  return action;
}

const PUSH_DEBOUNCE_MS = 1500;
let pushTimer: ReturnType<typeof setTimeout> | null = null;
let stopListening: (() => void) | null = null;

/**
 * Wires up automatic sync for the rest of this session: every local write
 * bumps this browser's watermark and schedules a debounced push shortly
 * after (so a burst of edits pushes once, not per-keystroke). Call on
 * sign-in; call the returned function (or stopAutoSync) on sign-out.
 */
export function startAutoSync(userId: string): () => void {
  stopAutoSync();
  const push = () => {
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = null;
    pushToSupabase(userId).catch(() => {
      // Best-effort — a failed background push (offline, brief network
      // blip) just leaves this browser's storage ahead of Postgres; the
      // next reconcile or push catches it up, so there's nothing useful
      // to surface here.
    });
  };
  const changed = () => {
    saveSyncState({ ...getSyncState(), lastLocalWriteAt: Date.now() });
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(push, PUSH_DEBOUNCE_MS);
  };
  // Any write, and the look and the logins, which are kept apart from the rest (see accountData).
  const stopWrites = onLocalWrite(changed);
  const stopTheme = subscribeThemePreference(changed);
  const stopExportTheme = subscribeExportTheme(changed);
  const stopLogins = onLoginsChange(changed);
  // The page going away (closed, reloaded, sent to the background): anything not yet saved, saved, and anything not
  // yet pushed, pushed now rather than after the wait.
  const leaving = () => {
    flushPendingSaves();
    if (pushTimer) push();
  };
  const hidden = () => {
    if (document.visibilityState === "hidden") leaving();
  };
  window.addEventListener("pagehide", leaving);
  document.addEventListener("visibilitychange", hidden);
  stopListening = () => {
    stopWrites();
    stopTheme();
    stopExportTheme();
    stopLogins();
    window.removeEventListener("pagehide", leaving);
    document.removeEventListener("visibilitychange", hidden);
  };
  return stopAutoSync;
}

export function stopAutoSync(): void {
  stopListening?.();
  stopListening = null;
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = null;
}
