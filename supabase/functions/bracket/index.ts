// bracket: the Bracket Challenge's leagues — who's in one, and each member's picks, for the app to score and rank
// (src/lib/cfp-bracket.ts) — and the global league, everyone who's submitted a bracket with every game picked. A Supabase Edge Function (Deno),
// deployed by .github/workflows/supabase-functions.yml.
//
// Each player's bracket (as they last submitted it — not their picks since, till they submit them), username and leagues
// are what their app already syncs to their own row of public.app_data (bracketEntries, username, bracketLeagues — see
// src/lib/localStore.ts); a league is no more than a code its members
// have each saved. A player's shown by their username alone — never their real name, nor anything else of the account —
// or, with none, "Player" and a few letters of an id that isn't their account's. Row Level Security keeps every row to
// its owner, so only this function — with the service role key
// Supabase gives every Edge Function itself, which never leaves here — reads across them, and it hands back no more of
// a row than its bracket: never anything else the row keeps.
//
// POST, with a signed-in user's token (supabase-js's functions.invoke sends it):
//   { action: "league", code, season }  → { code, name, members } — the league by its code, its members' brackets
//   { action: "global", season }        → { members } — everyone who's submitted every game of `season` picked
//   { action: "username", username }    → { username } — takes it as the caller's username, saved to their row, if no
//                                          one else has it (upper or lower case alike); 409 if someone does
// Each member: { id (not the user's own id), name, picks, me }.
//
// "Verify JWT" can stay on: the caller sends a signed-in user's token.

import { createClient } from "jsr:@supabase/supabase-js@2";

const ALLOWED_ORIGINS = [/^https:\/\/(www\.)?commish\.win$/, /^https:\/\/lpopovic008\.github\.io$/, /^http:\/\/localhost(:\d+)?$/, /^capacitor:\/\/localhost$/];
const SITE_ORIGIN = (Deno.env.get("SITE_ORIGIN") ?? "").replace(/\/+$/, "");
/** The bracket's games, by their places in it (as src/lib/cfp-bracket.ts has them): a submitted bracket with every one
 * picked is in the global league. (A bracket's picks keep its tiebreaker too, under "TB": not a game.) */
const SLOTS = ["FR1", "FR2", "FR3", "FR4", "QF1", "QF2", "QF3", "QF4", "SF1", "SF2", "F"];
/** How many rows are read at a time. */
const PAGE = 1000;
/** What a username can be (as the app has it, see src/lib/bracket-leagues.ts). */
const USERNAME = /^[A-Za-z0-9_.-]{3,20}$/;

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
  bracketEntries: Record<string, Record<string, string>> | null;
  bracketLeagues: { code: string; name: string; owner?: boolean }[] | null;
  username: string | null;
}

/** A member's id for the app: the same each time, but not their account's. */
async function memberId(userId: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`bracket:${userId}`));
  return [...new Uint8Array(hash)].slice(0, 6).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** A row's username, if it has one that's a username. */
const usernameOf = (row: { username: unknown }) => (typeof row.username === "string" && USERNAME.test(row.username.trim()) ? row.username.trim() : null);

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

  const body = (await req.json().catch(() => ({}))) as { action?: string; code?: string; season?: string; username?: string };

  // Every row's `select`, a page at a time.
  const readAll = async <T,>(select: string): Promise<T[] | Response> => {
    const out: T[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await admin.from("app_data").select(select).range(from, from + PAGE - 1);
      if (error) return reply({ error: error.message }, 500);
      out.push(...((data ?? []) as T[]));
      if (!data || data.length < PAGE) break;
    }
    return out;
  };

  if (body.action === "username") {
    const wanted = String(body.username ?? "").trim();
    if (!USERNAME.test(wanted)) return reply({ error: "A username's 3 to 20 letters, numbers, dots, dashes or underscores." }, 400);
    const all = await readAll<{ user_id: string; username: unknown }>("user_id, username:data->username");
    if (all instanceof Response) return all;
    if (all.some((row) => row.user_id !== who.user!.id && usernameOf(row)?.toLowerCase() === wanted.toLowerCase())) {
      return reply({ error: "That username's taken." }, 409);
    }
    // Saved to the caller's row as well as the app's own copy, so it's theirs before the app next syncs.
    const { data: own, error: ownError } = await admin.from("app_data").select("data").eq("user_id", who.user.id).maybeSingle();
    if (ownError) return reply({ error: ownError.message }, 500);
    const data = { ...((own?.data as Record<string, unknown>) ?? {}), username: wanted };
    const { error: saveError } = own
      ? await admin.from("app_data").update({ data, updated_at: new Date().toISOString() }).eq("user_id", who.user.id)
      : await admin.from("app_data").insert({ user_id: who.user.id, data });
    if (saveError) return reply({ error: saveError.message }, 500);
    return reply({ username: wanted });
  }

  const season = String(body.season ?? "");
  if (!/^\d{4}$/.test(season)) return reply({ error: "Which season?" }, 400);
  const code = String(body.code ?? "").trim().toUpperCase();
  if (body.action === "league" && !/^[A-Z0-9]{4,12}$/.test(code)) return reply({ error: "That's not a league code." }, 400);
  if (body.action !== "league" && body.action !== "global") return reply({ error: "Unknown action" }, 400);

  // Every row's bracket — only its bracket — a page at a time.
  const read = await readAll<Row>("user_id, bracketEntries:data->bracketEntries, bracketLeagues:data->bracketLeagues, username:data->username");
  if (read instanceof Response) return read;
  const rows = read;
  // Who has each username: the first to (by account, should two ever both have saved it) keeps it as it is.
  const holder = new Map<string, string>();
  for (const row of [...rows].sort((a, b) => a.user_id.localeCompare(b.user_id))) {
    const name = usernameOf(row)?.toLowerCase();
    if (name && !holder.has(name)) holder.set(name, row.user_id);
  }
  /** A name to show: their username (marked with a few of their id's, should someone else hold it) — or "Player" and
   * a few of their id's. */
  const nameOf = (row: Row, id: string) => {
    const name = usernameOf(row);
    if (!name) return `Player ${id.slice(0, 4).toUpperCase()}`;
    return holder.get(name.toLowerCase()) === row.user_id ? name : `${name}·${id.slice(0, 4)}`;
  };

  const inLeague = (row: Row) => Array.isArray(row.bracketLeagues) && row.bracketLeagues.some((l) => l && String(l.code).toUpperCase() === code);
  const picksOf = (row: Row) => {
    const picks = row.bracketEntries?.[season];
    return picks && typeof picks === "object" ? picks : {};
  };
  const chosen = body.action === "league" ? rows.filter(inLeague) : rows.filter((row) => SLOTS.every((slot) => picksOf(row)[slot]));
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
