// A live game's current drive, as the floor's fields show it (see DriveFields): its plays, each a bar along the
// field from where it was snapped to where it ended, side by side across the field in the order they were run.

import { GamePlay } from "./play-by-play";

/** What kind of play a bar is: told apart by its color on the field. */
export type DriveKind = "run" | "pass" | "punt" | "kick" | "penalty" | "other";

/** A play's kind, from ESPN's type for it ("Rush", "Pass Reception", "Sack", "Punt"...). */
export function playKind(play: Pick<GamePlay, "type" | "text">): DriveKind {
  const type = play.type.toLowerCase();
  if (/punt/.test(type)) return "punt";
  if (/field goal|extra point|two-point|kickoff/.test(type)) return "kick";
  if (/pass|sack|interception/.test(type)) return "pass";
  if (/rush|run|fumble|scramble|kneel/.test(type)) return "run";
  if (/penalty/.test(type)) return "penalty";
  const text = play.text.toLowerCase();
  if (/\bpunts\b/.test(text)) return "punt";
  if (/\bpass\b|\bsacked\b/.test(text)) return "pass";
  if (/\b(left|right|up the middle)\b.*\bfor\b/.test(text)) return "run";
  return "other";
}

/**
 * Whether a play's a snap from scrimmage (or a kick) — not the end of a quarter, half or game, a timeout, the
 * two-minute warning or the coin toss, which ESPN lists among the plays (with a spot on the field) but nothing happened on.
 */
export function isSnap(play: Pick<GamePlay, "type" | "text">): boolean {
  const what = `${play.type} ${play.text}`;
  return !/\bend (of )?(period|quarter|half|game|regulation|overtime)\b|\btime ?out\b|two[- ]minute warning|coin toss/i.test(what) || /\b(rush|pass|punt|kick|field goal|sack|penalty)\b/i.test(play.type);
}

/** Whether a play's a kickoff (not an onside try's recovery or a free kick's — those too, as kicked off). */
export function isKickoff(play: Pick<GamePlay, "type" | "text">): boolean {
  return /kickoff/i.test(play.type) || /^\S+(\s+\S+)?\s+kicks\s+-?\d+\s+yards?\s+from\b/i.test(play.text);
}

/**
 * The drive on: the latest drive's team and its plays snapped from scrimmage, in order — and the kickoff it started
 * with, if it did (the play it opens with, or the one just before it). Once the ball's changed hands (`possession`
 * someone else) and the new drive's had no play yet, that team with none (and the kickoff, if that's what it was).
 */
export function currentDrive(
  plays: GamePlay[],
  possession: string | null
): { team: string | null; plays: GamePlay[]; kickoff?: GamePlay } {
  const last = plays[plays.length - 1];
  if (!last) return { team: possession, plays: [] };
  // The latest drive by its id — the last plays the play-by-play gives without one (the scoreboard's latest, added on
  // the end) going with the team that had the ball.
  const withId = [...plays].reverse().find((p) => p.drive);
  const team = last.offense ?? withId?.offense ?? null;
  if (possession && team && possession !== team) return isKickoff(last) ? { team: possession, plays: [], kickoff: last } : { team: possession, plays: [] };
  let start = plays.length;
  while (start > 0) {
    const p = plays[start - 1];
    const same = withId && p.drive ? p.drive === withId.drive : p.offense === team;
    if (!same) break;
    start--;
  }
  const drive = plays.slice(start).filter((p) => p.yardsToEndzone !== undefined && isSnap(p));
  const kickoff = plays.slice(start).find(isKickoff) ?? (start > 0 && isKickoff(plays[start - 1]) ? plays[start - 1] : undefined);
  return kickoff ? { team, plays: drive, kickoff } : { team, plays: drive };
}

/**
 * A kickoff's return, for the team that got the ball (`team`): from where the kick came down (yards to the end zone
 * they're driving at — past 100, in their own end zone) to where the return got it, `end` (their first snap, or the line
 * of scrimmage now), else where the play says. None for a touchback, a kick that can't be read, or `team` being the
 * one that kicked it.
 */
export function kickReturn(kick: Pick<GamePlay, "id" | "text" | "scoring">, team: string | null, end?: number): DriveBar | null {
  if (/touchback/i.test(kick.text)) return null;
  const m = /kicks\s+(-?\d+)\s+yards?\s+from\s+([A-Z]{2,4})\s+(-?\d+)/.exec(kick.text);
  if (!m) return null;
  const [length, side, line] = [Number(m[1]), m[2], Number(m[3])];
  // Kicked from the team's own side: they're the ones who kicked it, not the ones it's returned for (the feed can
  // still have the kickers as the team with the ball for a moment) — no return of theirs.
  if (side === team) return null;
  // The spot kicked from on the kickers' side (the line, in yards to go for those receiving), then on the kick's length.
  const kickedFrom = line;
  const from = Math.min(110, kickedFrom + length);
  let to = end;
  if (kick.scoring) to = 0;
  if (to === undefined) {
    // The last spot it names ("… to CIN 28 for 28 yards"), after the kick's own.
    const spots = [...kick.text.slice(m.index + m[0].length).matchAll(/\bto\s+([A-Z]{2,4})\s+(-?\d+)/g)];
    const spot = spots[spots.length - 1];
    if (!spot) return null;
    to = spot[1] === team ? 100 - Number(spot[2]) : Number(spot[2]);
  }
  to = Math.max(-10, Math.min(110, to));
  const yards = from - to;
  return {
    id: kick.id,
    kind: "kick",
    from,
    to,
    yards,
    label: kick.scoring ? "TD" : `KR ${yards}`,
    turnover: false,
    scoring: kick.scoring,
    flag: false,
    incomplete: false,
    kickoff: true,
  };
}

/** A play as a bar along the field: yards to the end zone it was snapped from, and where it ended up (−10 to 110). */
export interface DriveBar {
  id: string;
  kind: DriveKind;
  from: number;
  to: number;
  yards: number;
  /** What it says by its end: the yards ("+7", "−3"), or "INC", "TD", "SAF", "INT", "FUM", "PUNT 45", "FG". */
  label: string;
  turnover: boolean;
  scoring: boolean;
  /** A flag thrown and taken (not declined): the bar's the yards it came to, the penalty's and all. */
  flag: boolean;
  /** An incomplete pass (with no flag on it). */
  incomplete: boolean;
  /** The kickoff's return the drive started with. */
  kickoff?: boolean;
}

/** Whether a play had a flag on it that was taken — not declined. */
export function hasFlag(play: Pick<GamePlay, "type" | "text">): boolean {
  return (/penalty/i.test(play.type) || /\bPENALTY\b/.test(play.text)) && !/\bdeclined\b/i.test(play.text);
}

/**
 * A drive's plays as bars. Each play from scrimmage that kept the ball ends where the next was snapped from (the
 * latest, at `end`: the line of scrimmage now) — what it came to, a flag's yards and all; a score, a turnover, a punt or
 * a kick, by its own yards.
 */
export function driveBars(plays: GamePlay[], end?: number): DriveBar[] {
  return plays.map((p, i) => {
    const kind = playKind(p);
    const from = p.yardsToEndzone ?? 50;
    const type = p.type.toLowerCase();
    const flag = hasFlag(p);
    const next = i < plays.length - 1 ? plays[i + 1].yardsToEndzone : end;
    const kept = !p.scoring && !p.turnover && kind !== "punt" && kind !== "kick" && next !== undefined;
    const to = Math.max(-10, Math.min(110, kept ? next! : from - p.yards));
    const yards = kept ? from - to : p.yards;
    const incomplete = !flag && /incomplet/i.test(`${type} ${p.text}`);
    const signed = yards > 0 ? `+${yards}` : yards < 0 ? `\u2212${-yards}` : "0";
    const label = /safety/.test(type) ? "SAF"
      : p.scoring && kind !== "kick" ? "TD"
      : /interception/.test(type) ? "INT"
      : p.turnover && /fumble/.test(type + p.text.toLowerCase()) ? "FUM"
      : kind === "punt" ? `PUNT ${Math.abs(p.yards)}`
      : kind === "kick" ? (/good/.test(type) ? "FG" : /missed|blocked/.test(type) ? "FG \u2717" : "KICK")
      : incomplete ? "INC"
      : signed;
    return { id: p.id, kind, from, to, yards, label, turnover: p.turnover, scoring: p.scoring, flag, incomplete };
  });
}

/** The middle of the `i`th of `n` bars `w` wide, a quarter of that apart, the lot centered on 0. */
export function barCenter(i: number, n: number, w: number): number {
  const step = w * 1.25;
  return (i - (n - 1) / 2) * step;
}
