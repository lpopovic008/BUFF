// bracket: the Bracket Challenge's leagues — who's in one, and each member's picks, for the app to score and rank
// (src/lib/cfp-bracket.ts) — and the global league, everyone who's picked every game. A Supabase Edge Function (Deno),
// deployed by .github/workflows/supabase-functions.yml.
//
// Each player's picks, name and leagues are what their app already syncs to their own row of public.app_data
// (bracketPicks, bracketName, bracketLeagues — see src/lib/localStore.ts); a league is no more than a code its members
// have each saved. Row Level Security keeps every row to its owner, so only this function — with the service role key
// Supabase gives every Edge Function itself, which never leaves here — reads across them, and it hands back no more of
// a row than its bracket: never anything else the row keeps.
//
// POST, with a signed-in user's token (supabase-js's functions.invoke sends it):
//   { action: "league", code, season }  → { code, name, members } — the league by its code, its members' picks
//   { action: "global", season }        → { members } — everyone with every game of `season` picked
// Each member: { id (not the user's own id), name, picks, me }.
//
// "Verify JWT" can stay on: the caller sends a signed-in user's token.

import { createClient } from "jsr:@supabase/supabase-js@2";

const ALLOWED_ORIGINS = [/^https:\/\/(www\.)?commish\.win$/, /^https:\/\/lpopovic008\.github\.io$/, /^http:\/\/localhost(:\d+)?$/, /^capacitor:\/\/localhost$/];
const SITE_ORIGIN = (Deno.env.get("SITE_ORIGIN") ?? "").replace(/\/+$/, "");
/** The bracket's games: a bracket with every one picked is in the global league. */
const GAMES = 11;
/** How many rows are read at a time. */
const PAGE = 1000;

function cors(origin: string | null): Record<string, string> {
  const ok = origin && (ALLOWED_ORIGINS.some((o) => o.test(origin)) || (SITE_ORIGIN !== "" && origin === SITE_ORIGIN));
  return {
    "Access-Control-Allow-Origin": ok ? origin : "https://commish.win",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    Vary: "Origin",
  };
}

interface Row {
  user_id: string;
  bracketPicks: Record<string, Record<string, string>> | null;
  bracketLeagues: { code: string; name: string; owner?: boolean }[] | null;
  bracketName: string | null;
}

/** A member's id for the app: the same each time, but not their account's. */
async function memberId(userId: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`bracket:${userId}`));
  return [...new Uint8Array(hash)].slice(0, 6).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** A name to show: theirs, held to 24 characters — or "Player" and a few of their id's. */
const nameOf = (row: Row, id: string) => (typeof row.bracketName === "string" && row.bracketName.trim() ? row.bracketName.trim().slice(0, 24) : `Player ${id.slice(0, 4).toUpperCase()}`);

Deno.serve(async (req) => {
  const headers = { ...cors(req.headers.get("Origin")), "Content-Type": "application/json" };
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return reply({ error: "POST only" }, 405);

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: who, error: whoError } = token ? await admin.auth.getUser(token) : { data: { user: null }, error: null };
  if (whoError || !who.user) return reply({ error: "Not signed in" }, 401);

  const body = (await req.json().catch(() => ({}))) as { action?: string; code?: string; season?: string };
  const season = String(body.season ?? "");
  if (!/^\d{4}$/.test(season)) return reply({ error: "Which season?" }, 400);
  const code = String(body.code ?? "").trim().toUpperCase();
  if (body.action === "league" && !/^[A-Z0-9]{4,12}$/.test(code)) return reply({ error: "That's not a league code." }, 400);
  if (body.action !== "league" && body.action !== "global") return reply({ error: "Unknown action" }, 400);

  // Every row's bracket — only its bracket — a page at a time.
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin
      .from("app_data")
      .select("user_id, bracketPicks:data->bracketPicks, bracketLeagues:data->bracketLeagues, bracketName:data->bracketName")
      .range(from, from + PAGE - 1);
    if (error) return reply({ error: error.message }, 500);
    rows.push(...((data ?? []) as Row[]));
    if (!data || data.length < PAGE) break;
  }

  const inLeague = (row: Row) => Array.isArray(row.bracketLeagues) && row.bracketLeagues.some((l) => l && String(l.code).toUpperCase() === code);
  const picksOf = (row: Row) => {
    const picks = row.bracketPicks?.[season];
    return picks && typeof picks === "object" ? picks : {};
  };
  const chosen = body.action === "league" ? rows.filter(inLeague) : rows.filter((row) => Object.keys(picksOf(row)).length >= GAMES);
  if (body.action === "league" && chosen.length === 0) return reply({ error: "No league has that code." }, 404);

  const members = await Promise.all(
    chosen.map(async (row) => {
      const id = await memberId(row.user_id);
      return { id, name: nameOf(row, id), picks: picksOf(row), me: row.user_id === who.user!.id };
    })
  );
  if (body.action === "global") return reply({ members });
  // The league's name: as whoever made it saved it, or else any member.
  const entries = chosen.flatMap((row) => (row.bracketLeagues ?? []).filter((l) => l && String(l.code).toUpperCase() === code));
  const name = (entries.find((l) => l.owner) ?? entries[0])?.name ?? code;
  return reply({ code, name: String(name).slice(0, 40), members });
});
