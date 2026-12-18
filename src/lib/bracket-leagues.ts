"use client";

// The Bracket Challenge's groups ("leagues" in the code), from the app's side: making one (just a code — see newLeagueCode), and asking the
// bracket function (supabase/functions/bracket) who's in one, or in the global league, with their picks to score.

import { supabase } from "@/lib/supabase";
import { LeagueMember } from "@/lib/cfp-bracket";

/** How many digits a group's code is. */
export const CODE_DIGITS = 4;

/** A code at random: CODE_DIGITS digits, not starting with 0. */
function randomCode(): string {
  const low = 10 ** (CODE_DIGITS - 1);
  const [n] = crypto.getRandomValues(new Uint32Array(1));
  return String(low + (n % (9 * low)));
}

/**
 * A new group's code: CODE_DIGITS digits at random, that no group has yet — asked of the bracket function (a code no
 * one's saved is "no group"). Throws when the function can't be reached to ask.
 */
export async function newLeagueCode(season: number): Promise<string> {
  for (let tries = 0; tries < 12; tries++) {
    const code = randomCode();
    try {
      await getLeague(code, season);
    } catch (e) {
      if (e instanceof BracketError && e.status === 404) return code;
      throw e;
    }
  }
  throw new Error("Couldn't find a free code — try again.");
}

/** A code as typed, tidied: capitals, nothing but letters and digits (codes are digits now; older ones had letters). */
export function cleanCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** The link that brings someone to the bracket to join a group. */
export function inviteLink(code: string): string {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  return `${window.location.origin}${basePath}/bracket?join=${code}`;
}

/** The bracket function's answer when it isn't what was asked for: its reason, and its HTTP status (none: not reached). */
export class BracketError extends Error {
  constructor(
    message: string,
    readonly status: number | null
  ) {
    super(message);
  }
}

async function ask<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("bracket", { method: "POST", body });
  if (error) {
    // The function's own reason, where it gave one, over supabase-js's generic one.
    const context = (error as { context?: Response }).context;
    const said = await context?.json?.().catch(() => null);
    const status = context instanceof Response ? context.status : null;
    throw new BracketError(said?.error ? String(said.error).replace(/league/g, "group") : "Couldn't reach the Bracket Challenge.", status);
  }
  return data as T;
}

/** A league by its code: its name and members. Throws with the reason when there's none by that code. */
export function getLeague(code: string, season: number): Promise<{ code: string; name: string; members: LeagueMember[] }> {
  return ask({ action: "league", code: cleanCode(code), season: String(season) });
}

/** What a username can be: 3 to 20 letters, digits, dots, dashes and underscores. */
export const USERNAME_PATTERN = /^[A-Za-z0-9_.-]{3,20}$/;

/**
 * Takes `name` as your username, once the bracket function's checked no one else has it (upper or lower case alike),
 * keeping it with your account. Throws with the reason when it's taken, or not a username.
 */
export async function claimUsername(name: string): Promise<string> {
  const got = await ask<{ username: string }>({ action: "username", username: name.trim() });
  return got.username;
}

/** Everyone who's picked every game of `season`. */
export function getGlobalLeague(season: number): Promise<{ members: LeagueMember[] }> {
  return ask({ action: "global", season: String(season) });
}
