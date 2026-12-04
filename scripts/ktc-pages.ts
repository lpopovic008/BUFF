// Reading KeepTradeCut's values, for scripts/fetch-value-history.ts and scripts/fetch-player-values.ts.

import { dayOf } from "../src/lib/value-history";

/** "240831" — KTC's date — as days since 1970. */
export function ktcDay(d: string): number {
  return dayOf(Date.UTC(2000 + Number(d.slice(0, 2)), Number(d.slice(2, 4)) - 1, Number(d.slice(4, 6))));
}

/** A day-by-day history put on a grid of `count` points `step` days apart from `from`: at each point, the latest value at or before it — null before the first. */
export function onGrid(points: [number, number][], from: number, count: number, step: number): (number | null)[] {
  const out: (number | null)[] = [];
  let j = -1;
  for (let i = 0; i < count; i++) {
    const day = from + i * step;
    while (j + 1 < points.length && points[j + 1][0] <= day) j++;
    out.push(j >= 0 ? points[j][1] : null);
  }
  return out;
}

// ---------- KTC's data endpoints ----------
//
// Since late November 2026 KTC's rankings pages no longer carry their player table: each names a version for two
// datasets, which its own script then fetches whole — the player pool (every ranked player's values, the records the
// page used to embed) and the histories (every one of them's value a day, in both formats). These are those two.

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0 Safari/537.36";
/** The cache revision KTC's own script asks with (`KTC_DATA_CACHE_SCHEMA_REV`, in its dataCache.js). */
const SCHEMA_REV = "2";

export type KtcRoute = "dynasty" | "fantasy";

async function get(url: string, accept: string, referer?: string): Promise<Response> {
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: accept, ...(referer ? { Referer: referer } : {}) } });
  if (!res.ok) throw new Error(`${url} responded ${res.status} ${res.statusText}`);
  return res;
}

/** A rankings page's version of one of its datasets (`playersVersion`, `historiesVersion`) — null if it names none. */
function datasetVersion(html: string, name: "playersVersion" | "historiesVersion"): string | null {
  return new RegExp(`\\b${name}\\s*=\\s*['"]([^'"]*)['"]`).exec(html)?.[1] || null;
}

/** One of a rankings page's datasets, at the version the page names (or, naming none, as it is now). */
async function dataset(route: KtcRoute, name: "player-pool" | "histories", versionName: "playersVersion" | "historiesVersion"): Promise<unknown[]> {
  const pageUrl = `https://keeptradecut.com/${route}-rankings`;
  const page = await (await get(pageUrl, "text/html")).text();
  const version = datasetVersion(page, versionName);
  const url = `${pageUrl}/${name}` + (version ? `?v=${encodeURIComponent(version)}&sr=${SCHEMA_REV}` : "");
  const data = (await (await get(url, "application/json", pageUrl)).json()) as unknown;
  if (!Array.isArray(data)) throw new Error(`${url} wasn't a list`);
  return data;
}

/** Every player (and future pick) on a rankings page, with his values — the records the page itself loads. */
export function fetchPlayerPool(route: KtcRoute): Promise<unknown[]> {
  return dataset(route, "player-pool", "playersVersion");
}

/** One player's value history in each format, as KTC sends it: a day each, "YYMMDD" then the value ("2606163780"). */
export interface KtcHistory {
  playerID: number;
  oneQB?: { valueHistory?: string[] };
  superflex?: { valueHistory?: string[] };
}

/** Every ranked player's value history, both formats. */
export async function fetchHistories(route: KtcRoute): Promise<KtcHistory[]> {
  return (await dataset(route, "histories", "historiesVersion")) as KtcHistory[];
}

/** A history's days as [day, value], oldest first: each entry's first six characters its date, the rest its value. */
export function parseValueHistory(entries: string[] | undefined): [number, number][] {
  const out: [number, number][] = [];
  for (const entry of entries ?? []) {
    if (typeof entry !== "string" || !/^\d{7,}$/.test(entry)) continue;
    out.push([ktcDay(entry.slice(0, 6)), Number(entry.slice(6))]);
  }
  return out.sort((a, b) => a[0] - b[0]);
}
