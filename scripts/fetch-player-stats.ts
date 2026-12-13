/**
 * Fetches real NFL season-long per-player scoring (games played + fantasy
 * point rollups) and writes a normalized snapshot to src/data/player-stats.json
 * — the source for each league's lineup view's season position rank (a
 * player's rank among others at their position by fantasy points this season).
 *
 * Runs server-side in CI (see .github/workflows/player-stats.yml), same
 * reasoning as the KTC/ADP/props pipelines: the app itself only ever reads
 * the committed static snapshot, never fetches this live.
 *
 * Sleeper has no *documented* stats endpoint, but a --probe run against a
 * real week (see git history) confirmed it mirrors the projections endpoint
 * this app already fetches live and successfully (src/lib/sleeper.ts's
 * getWeeklyPlayerLines) — same base domain, same
 * /{kind}/nfl/{season}/{week}?season_type=regular&position[]=... query
 * shape, same flat array of {player_id, stats} where `stats` carries a `gp`
 * (games played) flag plus Sleeper's own pts_ppr/pts_half_ppr/pts_std
 * rollups — just "projections" swapped for "stats".
 *
 * Alongside, what each defense has allowed each position: every entry carries
 * the team the player faced (`opponent`), so each one's points are added to that
 * defense's total against the player's position — for the lineups' matchup ranks.
 *
 * And every player's raw season totals — attempts, carries, targets, yards,
 * snaps and the rest (SEASON_KEYS) — written apart, to
 * public/data/season-stats.json, for the Values page's stat filters (yards a
 * carry, targets a game...): fetched by the page when it needs them, not
 * bundled into the app as player-stats.json is.
 *
 * And the same raw stats week by week, to public/data/weekly-stats.json — for the Values page's weeks (the last four,
 * week 7, weeks 5 to 9...), which it sums itself: fetched only once a span of weeks is picked.
 *
 * Sums every completed week of the season (1 through the current week — a
 * player's still-in-progress or future week simply has no `gp`/points in
 * that week's entry, so it naturally doesn't contribute).
 *
 *   npx tsx scripts/fetch-player-stats.ts             # write the file
 *   npx tsx scripts/fetch-player-stats.ts --dry-run    # print, change nothing
 *   npx tsx scripts/fetch-player-stats.ts --probe      # minimal-cost shape check, write nothing
 */

import { promises as fs } from "node:fs";
import path from "node:path";
import { getCurrentWeek, getNFLState } from "../src/lib/sleeper";
import type { DefenseAllowedLine, PlayerStatLine, PlayerStatsSnapshot } from "../src/lib/player-stats";

const DRY_RUN = process.argv.includes("--dry-run");
const PROBE = process.argv.includes("--probe");
const OUT_PATH = path.join(process.cwd(), "src", "data", "player-stats.json");
const SEASON_OUT_PATH = path.join(process.cwd(), "public", "data", "season-stats.json");
const WEEKLY_OUT_PATH = path.join(process.cwd(), "public", "data", "weekly-stats.json");

/**
 * The raw stats summed over the season for each player (Sleeper's keys) — what the Values page's stat filters are
 * worked out from (see src/lib/season-stats.ts). Any Sleeper doesn't give a player simply sums to 0.
 */
const SEASON_KEYS = [
  "gp",
  "pts_ppr",
  "pts_half_ppr",
  "pts_std",
  "off_snp",
  "tm_off_snp",
  "pass_att",
  "pass_cmp",
  "pass_yd",
  "pass_td",
  "pass_int",
  "pass_sack",
  "pass_fd",
  "rush_att",
  "rush_yd",
  "rush_td",
  "rush_fd",
  "rush_rz_att",
  "rec_tgt",
  "rec",
  "rec_yd",
  "rec_td",
  "rec_fd",
  "rec_air_yd",
  "rec_yar",
  "rec_rz_tgt",
  "fum_lost",
];

const POSITIONS = ["QB", "RB", "WR", "TE", "K", "DEF"];

interface SleeperStatsEntry {
  player_id: string;
  player?: { position?: string | null } | null;
  /** The team the player faced that week ("PHI"). */
  opponent?: string | null;
  stats?: Record<string, number> | null;
}

function statsUrl(season: string, week: number): string {
  return (
    `https://api.sleeper.app/stats/nfl/${season}/${week}?season_type=regular&` +
    POSITIONS.map((p) => `position[]=${p}`).join("&")
  );
}

async function fetchWeekStats(season: string, week: number): Promise<SleeperStatsEntry[]> {
  const res = await fetch(statsUrl(season, week));
  if (!res.ok) {
    console.log(`  week ${week}: ${res.status} ${res.statusText} — skipping.`);
    return [];
  }
  const data = (await res.json()) as SleeperStatsEntry[] | null;
  return Array.isArray(data) ? data : [];
}

async function probe() {
  const season = "2025";
  const week = 1;
  const url = statsUrl(season, week);
  console.log(`Fetching: ${url}`);
  const res = await fetch(url);
  console.log(`  status: ${res.status} ${res.statusText}`);
  const text = await res.text();
  if (!res.ok) {
    console.log(`  body (first 1000 chars): ${text.slice(0, 1000)}`);
    return;
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (err) {
    console.log(`  Response wasn't valid JSON: ${err instanceof Error ? err.message : err}`);
    console.log(`  body (first 1000 chars): ${text.slice(0, 1000)}`);
    return;
  }
  console.log(`  top-level type: ${Array.isArray(data) ? `array (length ${data.length})` : typeof data}`);
  if (Array.isArray(data)) {
    const entries = data as SleeperStatsEntry[];
    const named = entries.find((e) => e.stats && (e.stats.pts_ppr ?? 0) > 5);
    console.log(`  a real scoring entry: ${JSON.stringify(named)}`);
  }
}

/** Two decimals, so floating-point sums don't churn the committed file. */
function round(n: number): number {
  return Math.round(n * 100) / 100;
}

async function main() {
  if (PROBE) {
    await probe();
    return;
  }

  const state = await getNFLState();
  const season = state?.season ?? new Date().getFullYear().toString();
  const currentWeek = await getCurrentWeek();
  console.log(`Season ${season}, summing weeks 1 through ${currentWeek}.`);

  const byPlayer = new Map<string, PlayerStatLine>();
  const seasonTotals = new Map<string, number[]>();
  // Each week's raw stats, by player — those who played that week.
  const weekly = new Map<number, Map<string, number[]>>();
  const allowed = new Map<string, DefenseAllowedLine>();
  // Each defense's games, as the weeks it faced anyone.
  const defenseWeeks = new Map<string, Set<number>>();
  let lastWeekWithData = 0;

  for (let week = 1; week <= currentWeek; week++) {
    const entries = await fetchWeekStats(season, week);
    let weekHadData = false;
    for (const entry of entries) {
      if (!entry.player_id || !entry.stats) continue;
      const gp = entry.stats.gp;
      if (typeof gp !== "number" || gp <= 0) continue; // not yet played this week

      weekHadData = true;
      const position = entry.player?.position ?? "";
      const existing = byPlayer.get(entry.player_id) ?? {
        playerId: entry.player_id,
        position,
        gamesPlayed: 0,
        ptsPpr: 0,
        ptsHalfPpr: 0,
        ptsStd: 0,
      };
      if (!existing.position && position) existing.position = position;
      existing.gamesPlayed += gp;
      existing.ptsPpr += entry.stats.pts_ppr ?? 0;
      existing.ptsHalfPpr += entry.stats.pts_half_ppr ?? 0;
      existing.ptsStd += entry.stats.pts_std ?? 0;
      byPlayer.set(entry.player_id, existing);
      const totals = seasonTotals.get(entry.player_id) ?? SEASON_KEYS.map(() => 0);
      const thisWeek = weekly.get(week) ?? new Map<string, number[]>();
      const row = thisWeek.get(entry.player_id) ?? SEASON_KEYS.map(() => 0);
      SEASON_KEYS.forEach((key, i) => {
        const v = entry.stats![key];
        if (typeof v === "number" && Number.isFinite(v)) {
          totals[i] += v;
          row[i] += v;
        }
      });
      seasonTotals.set(entry.player_id, totals);
      thisWeek.set(entry.player_id, row);
      weekly.set(week, thisWeek);

      const defense = entry.opponent;
      if (defense && position) {
        const weeks = defenseWeeks.get(defense) ?? new Set<number>();
        weeks.add(week);
        defenseWeeks.set(defense, weeks);
        const key = `${defense}-${position}`;
        const line = allowed.get(key) ?? { team: defense, position, games: 0, ptsPpr: 0, ptsHalfPpr: 0, ptsStd: 0 };
        line.ptsPpr += entry.stats.pts_ppr ?? 0;
        line.ptsHalfPpr += entry.stats.pts_half_ppr ?? 0;
        line.ptsStd += entry.stats.pts_std ?? 0;
        allowed.set(key, line);
      }
    }
    console.log(`  week ${week}: ${entries.length} entries fetched, ${weekHadData ? "had" : "no"} played games.`);
    if (weekHadData) lastWeekWithData = week;
  }

  const snapshot: PlayerStatsSnapshot = {
    updatedAt: new Date().toISOString(),
    season,
    throughWeek: lastWeekWithData || null,
    players: [...byPlayer.values()].sort((a, b) => a.playerId.localeCompare(b.playerId)),
    defense: [...allowed.values()]
      .map((line) => ({ ...line, games: defenseWeeks.get(line.team)?.size ?? 0, ptsPpr: round(line.ptsPpr), ptsHalfPpr: round(line.ptsHalfPpr), ptsStd: round(line.ptsStd) }))
      .sort((a, b) => a.team.localeCompare(b.team) || a.position.localeCompare(b.position)),
  };

  console.log(`\n${snapshot.players.length} players with at least one recorded game this season.`);
  console.log(`${snapshot.defense?.length ?? 0} defense-by-position lines.`);

  if (DRY_RUN) {
    console.log("--dry-run: not writing file.");
    return;
  }

  await fs.writeFile(OUT_PATH, JSON.stringify(snapshot, null, 2) + "\n");
  console.log(`Wrote ${path.relative(process.cwd(), OUT_PATH)}`);

  // Each player's totals in SEASON_KEYS' order, one line each — compact, as the page fetches it whole.
  const seasonFile = {
    updatedAt: snapshot.updatedAt,
    season,
    throughWeek: snapshot.throughWeek,
    keys: SEASON_KEYS,
    players: Object.fromEntries([...seasonTotals.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([id, totals]) => [id, totals.map(round)])),
  };
  await fs.mkdir(path.dirname(SEASON_OUT_PATH), { recursive: true });
  await fs.writeFile(SEASON_OUT_PATH, JSON.stringify(seasonFile) + "\n");
  console.log(`Wrote ${path.relative(process.cwd(), SEASON_OUT_PATH)} (${seasonTotals.size} players)`);

  // Each week's rows in SEASON_KEYS' order, trailing zeros left off (most players have no passing, say) to keep it small.
  const trim = (row: number[]) => {
    const out = row.map(round);
    while (out.length && out[out.length - 1] === 0) out.pop();
    return out;
  };
  const weeklyFile = {
    updatedAt: snapshot.updatedAt,
    season,
    throughWeek: snapshot.throughWeek,
    keys: SEASON_KEYS,
    weeks: Object.fromEntries(
      [...weekly.entries()]
        .sort(([a], [b]) => a - b)
        .map(([week, players]) => [String(week), Object.fromEntries([...players.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([id, row]) => [id, trim(row)]))])
    ),
  };
  await fs.writeFile(WEEKLY_OUT_PATH, JSON.stringify(weeklyFile) + "\n");
  console.log(`Wrote ${path.relative(process.cwd(), WEEKLY_OUT_PATH)} (${weekly.size} weeks)`);
}

main().catch((err) => {
  console.error("Player stats fetch failed:", err instanceof Error ? err.message : err);
  console.error("Leaving existing src/data/player-stats.json untouched.");
  process.exitCode = 1;
});
