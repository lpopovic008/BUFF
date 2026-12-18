"use client";

// The Bracket Challenge's leagues, from the app's side: making one (just a code — see newLeagueCode), and asking the
// bracket function (supabase/functions/bracket) who's in one, or in the global league, with their picks to score.

import { supabase } from "@/lib/supabase";
import { LeagueMember } from "@/lib/cfp-bracket";

/** Letters and digits that can't be mistaken for each other when read out or typed (no O and 0, I and 1). */
const CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** A new league's code: six of CODE_LETTERS, at random. */
export function newLeagueCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return [...bytes].map((b) => CODE_LETTERS[b % CODE_LETTERS.length]).join("");
}

/** A code as typed, tidied: capitals, nothing but letters and digits. */
export function cleanCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** The link that brings someone to the bracket to join a league. */
export function inviteLink(code: string): string {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  return `${window.location.origin}${basePath}/bracket?join=${code}`;
}

async function ask<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("bracket", { method: "POST", body });
  if (error) {
    // The function's own reason, where it gave one, over supabase-js's generic one.
    const said = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(said?.error ?? "Couldn't reach the Bracket Challenge.");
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
