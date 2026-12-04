/**
 * KeepTradeCut's dynasty values over time, for the values page's trade
 * analyzer: written to public/data/value-history.json (see
 * src/lib/value-history.ts), a value a week for every player and future draft
 * pick on KTC's dynasty rankings, in both superflex and 1QB.
 *
 * KTC serves every ranked player's whole history in one go (its rankings
 * page's "histories" dataset, see ktc-pages.ts) — so each run lays every
 * history over the grid, filling in any week a run before it missed, and sets
 * this week's value from the player pool, today's. Anyone who drops off the
 * rankings — a pick once it's been drafted, a retired player — keeps the
 * history already gathered.
 *
 * On failure it prints why and exits non-zero without touching the file.
 *
 *   npx tsx scripts/fetch-value-history.ts            # every history, this week's values
 *   npx tsx scripts/fetch-value-history.ts --dry-run  # change nothing
 */

import { promises as fs } from "node:fs";
import path from "node:path";
import { dayOf, ValueHistory, ValueSeries } from "../src/lib/value-history";
import { fetchHistories, fetchPlayerPool, onGrid, parseValueHistory } from "./ktc-pages";

const DRY_RUN = process.argv.includes("--dry-run");
const OUT_PATH = path.join(process.cwd(), "public", "data", "value-history.json");
const STEP = 7;

interface RankedPlayer {
  playerID: number;
  playerName: string;
  slug: string;
  position: string;
  team: string | null;
  oneQBValues?: { value?: number };
  superflexValues?: { value?: number };
}

async function loadExisting(): Promise<ValueHistory | null> {
  try {
    return JSON.parse(await fs.readFile(OUT_PATH, "utf8")) as ValueHistory;
  } catch {
    return null;
  }
}

async function main() {
  console.log("Fetching the dynasty rankings' player pool…");
  const ranked = (await fetchPlayerPool("dynasty")) as RankedPlayer[];
  if (ranked.length < 100) throw new Error(`only ${ranked.length} players in the rankings' player pool — it has likely changed`);
  console.log(`  ${ranked.length} players and picks.`);

  // Every ranked player's whole history, both formats, in one go — so each run fills in every week, any it missed
  // (a run that failed, a week KTC's pages changed) included.
  console.log("Fetching their value histories…");
  const fetched = new Map<string, { sf: [number, number][]; q: [number, number][] }>();
  for (const h of await fetchHistories("dynasty")) {
    fetched.set(String(h.playerID), { sf: parseValueHistory(h.superflex?.valueHistory), q: parseValueHistory(h.oneQB?.valueHistory) });
  }
  const withHistory = [...fetched.values()].filter((h) => h.sf.length > 0 || h.q.length > 0).length;
  if (withHistory < ranked.length / 2) throw new Error(`only ${withHistory} of ${ranked.length} players have a history — it has likely changed`);
  console.log(`  ${withHistory} histories.`);

  // Everything gathered is kept — a pick, once drafted, is on no rankings page and has no history there any more.
  const existing = await loadExisting();
  const today = dayOf(Date.now());

  // The grid: from the earliest day anyone's history reaches (kept on the existing grid's weeks), through today.
  const earliest = Math.min(today, ...[...fetched.values()].flatMap((h) => [h.sf[0]?.[0] ?? today, h.q[0]?.[0] ?? today]));
  let from = existing?.from ?? earliest;
  if (existing && earliest < from) from -= Math.ceil((from - earliest) / STEP) * STEP;
  const count = Math.floor((today - from) / STEP) + 1;
  const shift = existing ? (existing.from - from) / STEP : 0;

  const players: Record<string, ValueSeries> = {};
  // Everyone already gathered, moved onto the grid and carried through today.
  for (const [id, s] of Object.entries(existing?.players ?? {})) {
    const pad = (values: (number | null)[]) => [...Array<null>(shift).fill(null), ...values, ...Array<null>(Math.max(0, count - shift - values.length)).fill(null)].slice(0, count);
    players[id] = { ...s, sf: pad(s.sf), q: pad(s.q) };
  }
  // Each history laid over what's there: its value wherever it has one (each week's, missing ones and all), what was
  // already gathered wherever it doesn't (before it starts).
  let filled = 0;
  for (const [id, h] of fetched) {
    const p = ranked.find((r) => String(r.playerID) === id);
    const was = players[id];
    if (!p && !was) continue;
    const merge = (fresh: (number | null)[], old: (number | null)[] | undefined) =>
      fresh.map((v, i) => {
        if (v !== null && old?.[i] == null) filled++;
        return v ?? old?.[i] ?? null;
      });
    players[id] = {
      n: p?.playerName ?? was!.n,
      p: p?.position ?? was!.p,
      t: p ? (p.team && p.team !== "FA" ? p.team : null) : was!.t,
      sf: merge(onGrid(h.sf, from, count, STEP), was?.sf),
      q: merge(onGrid(h.q, from, count, STEP), was?.q),
    };
  }
  console.log(`  ${filled} weekly values filled in that were missing.`);
  // This week's point, for anyone still ranked: today's value from the player pool, so it's never older than the run.
  for (const p of ranked) {
    const s = players[String(p.playerID)];
    if (!s) continue;
    s.n = p.playerName;
    s.t = p.team && p.team !== "FA" ? p.team : null;
    if (p.superflexValues?.value) s.sf[count - 1] = p.superflexValues.value;
    if (p.oneQBValues?.value) s.q[count - 1] = p.oneQBValues.value;
  }

  const history: ValueHistory = { updatedAt: new Date().toISOString(), from, step: STEP, players };
  const firstDate = new Date(from * 86_400_000).toISOString().slice(0, 10);
  console.log(`${Object.keys(players).length} players and picks, ${count} weekly points from ${firstDate}.`);
  if (DRY_RUN) {
    console.log("--dry-run: not writing the file.");
    return;
  }
  await fs.mkdir(path.dirname(OUT_PATH), { recursive: true });
  await fs.writeFile(OUT_PATH, JSON.stringify(history) + "\n");
  console.log(`Wrote ${path.relative(process.cwd(), OUT_PATH)}.`);
}

main().catch((err) => {
  console.error("Value history fetch failed:", err instanceof Error ? err.message : err);
  console.error("Leaving public/data/value-history.json untouched.");
  process.exitCode = 1;
});
