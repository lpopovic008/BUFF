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
 * The drive on: the latest drive's team and its plays snapped from scrimmage, in order. Once the ball's changed hands
 * (`possession` someone else) and the new drive's had no play yet, that team with none.
 */
export function currentDrive(plays: GamePlay[], possession: string | null): { team: string | null; plays: GamePlay[] } {
  const last = plays[plays.length - 1];
  if (!last) return { team: possession, plays: [] };
  // The latest drive by its id — the last plays the play-by-play gives without one (the scoreboard's latest, added on
  // the end) going with the team that had the ball.
  const withId = [...plays].reverse().find((p) => p.drive);
  const team = last.offense ?? withId?.offense ?? null;
  if (possession && team && possession !== team) return { team: possession, plays: [] };
  let start = plays.length;
  while (start > 0) {
    const p = plays[start - 1];
    const same = withId && p.drive ? p.drive === withId.drive : p.offense === team;
    if (!same) break;
    start--;
  }
  const drive = plays.slice(start).filter((p) => p.yardsToEndzone !== undefined);
  return { team, plays: drive };
}

/** A play as a bar along the field: yards to the end zone it was snapped from, and where it ended up (−10 to 110). */
export interface DriveBar {
  id: string;
  kind: DriveKind;
  from: number;
  to: number;
  yards: number;
  /** What it says by its end: the yards ("+7", "−3"), or "INC", "TD", "INT", "FUM", "PUNT 45", "FG". */
  label: string;
  turnover: boolean;
  scoring: boolean;
  /** A flag thrown and taken (not declined): the bar's the yards it came to, the penalty's and all. */
  flag: boolean;
  /** An incomplete pass (with no flag on it). */
  incomplete: boolean;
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
    const label = p.scoring && kind !== "kick" ? "TD"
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
