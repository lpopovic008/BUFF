// The people in a Red Zone play, one line each: who ESPN's play line names
// (matched to a Sleeper player, for their photo and position), what the play
// earned them, and how their game is going.

import { FeedCandidate, GamePlay, playTextActors } from "./play-by-play";
import { PlayStats, pprPoints, PPR_SCORING, scoreStats, statsForPlay } from "./play-points";

/** A player a play's names can be matched to. */
export interface LinePlayer {
  playerId: string;
  name: string;
  position: string;
  team: string | null;
}

/** One person in a play. */
export interface PlayLine {
  /** Stable within a game: the Sleeper id, or the team and ESPN's shorthand when no player matched. */
  key: string;
  /** The Sleeper id (a team defense's is its team), or null when ESPN's name couldn't be matched to anyone. */
  playerId: string | null;
  /** The full name, a defense's "MIA D/ST", or ESPN's shorthand ("J.Allen") when unmatched. */
  name: string;
  /** ESPN's shorthand, as the play names them; null for a team defense. */
  label: string | null;
  /** "" when unknown. */
  position: string;
  team: string | null;
  /** What the play earned them, and their game total through it — null for someone the play can't score (a defender). */
  delta: number | null;
  total: number | null;
  /** Their game's stats through this play (null alongside a null delta) — a defense's with the points it had allowed by then. */
  stats: PlayStats | null;
  /** What they did on this play alone (null alongside a null delta) — see playAction. */
  did: PlayStats | null;
  /** A defense's: the points it had allowed before this play, where the score's known (its bracket before the play). */
  allowedBefore?: number;
}

const SUFFIXES = new Set(["jr", "jr.", "sr", "sr.", "ii", "iii", "iv", "v"]);

/**
 * Whether ESPN's shorthand ("J.Allen", "Jos.Allen", "A.St. Brown") names this
 * player: the same surname, and a first name that starts with the shorthand's
 * letters.
 */
export function labelNames(label: string, fullName: string): boolean {
  const dot = label.indexOf(".");
  if (dot < 1) return false;
  const first = label.slice(0, dot).toLowerCase();
  const surname = label.slice(dot + 1).trim().toLowerCase();
  const parts = fullName.trim().split(/\s+/);
  while (parts.length > 2 && SUFFIXES.has(parts[parts.length - 1].toLowerCase())) parts.pop();
  if (parts.length < 2) return false;
  return parts[0].toLowerCase().startsWith(first) && parts.slice(1).join(" ").toLowerCase() === surname;
}

/** Who a shorthand names on a team: the first match in `pool` (put the likeliest first). */
export function findPlayer(label: string, team: string | null, pool: LinePlayer[]): LinePlayer | null {
  if (!team) return null;
  return pool.find((p) => p.team === team && p.position !== "DEF" && labelNames(label, p.name)) ?? null;
}

/** Whether the play's line has this person taking the ball away, or blocking a kick — a defender. */
function takesAway(text: string, label: string): boolean {
  const name = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:INTERCEPTED|RECOVERED|BLOCKED) by (?:[A-Z]{2,3}-)?${name}(?![A-Za-z])`, "i").test(text);
}

/**
 * A game's plays, each with one line per person in it — in the order the
 * play's line names them, then the defense if the play scored it points.
 * Running totals — points and stats — build up play by play, so pass every
 * play of the game in game order. `pool` is who names can be matched to, likeliest first. A
 * defense is listed when the play scored it points, or when it's one of
 * `keepDefenses` and the play was one it's in on.
 */
export function linesForPlays(
  plays: GamePlay[],
  /** Home, then away. */
  teams: [string, string],
  pool: LinePlayer[],
  /** Defenses to list on every play they're in, scoring or not (your starting D/STs). */
  keepDefenses: Set<string> = new Set()
): Map<string, PlayLine[]> {
  // Everyone's game so far, play by play.
  const running = new Map<string, PlayStats>();
  const addUp = (key: string, play: PlayStats): PlayStats => {
    const sum = { ...running.get(key) };
    for (const [stat, n] of Object.entries(play)) sum[stat] = (sum[stat] ?? 0) + n;
    running.set(key, sum);
    return sum;
  };
  const [home, away] = teams;
  let score: GamePlay["score"];
  const out = new Map<string, PlayLine[]>();
  // What the other side had scored, home's or away's, as of a score.
  const allowedBy = (defense: string, at: GamePlay["score"]) =>
    at ? (defense === home ? at.away : defense === away ? at.home : undefined) : undefined;
  for (const play of plays) {
    const scoreBefore = score;
    score = play.score ?? score;
    const lines: PlayLine[] = [];
    const seen = new Set<string>();
    const defense = play.offense ? (teams.find((t) => t !== play.offense) ?? null) : null;
    for (const { label, candidate } of playTextActors(play)) {
      // Most names are the offense's; a defender making a play (an interception) is the other side's.
      const onOffense = findPlayer(label, play.offense, pool);
      const player = onOffense ?? findPlayer(label, defense, pool);
      const key = player?.playerId ?? candidate.playerId;
      if (seen.has(key)) continue;
      seen.add(key);
      // Unmatched, ESPN's words still give a defender away: "INTERCEPTED by T.Bernard".
      const scored = player ? player.team === play.offense : !takesAway(play.text, label);
      const asCandidate: FeedCandidate = player
        ? { playerId: player.playerId, name: player.name, position: player.position, team: player.team }
        : candidate;
      const playStats = scored ? statsForPlay(play, asCandidate) : null;
      const stats = playStats ? addUp(key, playStats) : null;
      lines.push({
        key,
        playerId: player?.playerId ?? null,
        name: player?.name ?? label,
        label,
        position: player?.position ?? "",
        team: player?.team ?? play.offense,
        delta: playStats ? pprPoints(playStats) : null,
        total: stats ? pprPoints(stats) : null,
        stats,
        did: playStats,
      });
    }
    if (defense) {
      const playStats = statsForPlay(play, { playerId: defense, name: `${defense} D/ST`, position: "DEF", team: defense });
      const stats = addUp(defense, playStats);
      if (pprPoints(playStats) !== 0 || keepDefenses.has(defense)) {
        const allowed = allowedBy(defense, score);
        const line: PlayLine = {
          key: defense,
          playerId: defense,
          name: `${defense} D/ST`,
          label: null,
          position: "DEF",
          team: defense,
          delta: null,
          total: null,
          stats: allowed === undefined ? stats : { ...stats, pts_allow: allowed },
          did: playStats,
          // Before the first score's known, none allowed yet.
          ...(allowed === undefined ? {} : { allowedBefore: allowedBy(defense, scoreBefore) ?? 0 }),
        };
        // Its points as the starters list has them: what it's done, and the bracket of what it's allowed.
        Object.assign(line, defensePoints(line, PPR_SCORING));
        lines.push(line);
      }
    }
    out.set(play.id, lines);
  }
  return out;
}

/**
 * A defense's points through a play under `scoring`: what it's done (sacks, takeaways, scores) and the bracket of the
 * points it's allowed — and what the play added, the bracket moving with a score against it among it.
 */
function defensePoints(line: PlayLine, scoring: Record<string, number>): { delta: number | null; total: number | null } {
  if (!line.stats || !line.did) return { delta: line.delta, total: line.total };
  const total = scoreStats(line.stats, scoring, "DEF");
  const before: PlayStats = { ...line.stats };
  for (const [key, value] of Object.entries(line.did)) before[key] = (before[key] ?? 0) - value;
  if (line.allowedBefore !== undefined) before.pts_allow = line.allowedBefore;
  return { delta: Math.round((total - scoreStats(before, scoring, "DEF")) * 100) / 100, total };
}

/**
 * A line's points under a league's own scoring (see scoreStats): its game total through the play, and what the
 * play added — worked out from ESPN's play-by-play alone, the same way the player graphs score it. Standard PPR (the
 * line's own) without a league's scoring. A defense's with the bracket of the points it's allowed (see defensePoints).
 */
export function linePoints(line: PlayLine, scoring?: Record<string, number>): { delta: number | null; total: number | null } {
  if (!scoring || !line.stats || !line.did) return { delta: line.delta, total: line.total };
  if (line.position === "DEF") return defensePoints(line, scoring);
  const before: PlayStats = { ...line.stats };
  for (const [key, value] of Object.entries(line.did)) before[key] = (before[key] ?? 0) - value;
  const total = scoreStats(line.stats, scoring, line.position);
  return { delta: Math.round((total - scoreStats(before, scoring, line.position)) * 100) / 100, total };
}

const n = (stats: Record<string, number>, key: string) => Math.round(stats[key] ?? 0);

/**
 * What someone did on one play, in a few words — "-1 yard rush", "28 yard TD catch", "incomplete pass",
 * "45 yard FG", a defense's "sack" — for the Red Zone's simple descriptions. Empty when they did nothing to count.
 */
export function playAction(did: Record<string, number> | null): string {
  if (!did) return "";
  const yards = (key: string, what: string, td: string) => `${n(did, key)} yard ${n(did, td) > 0 ? "TD " : ""}${what}`;
  return [
    n(did, "pass_att") > 0 ? (n(did, "pass_int") > 0 ? "interception thrown" : n(did, "pass_cmp") > 0 ? yards("pass_yd", "pass", "pass_td") : "incomplete pass") : "",
    n(did, "pass_sack") > 0 ? "sacked" : "",
    n(did, "rush_att") > 0 ? yards("rush_yd", "rush", "rush_td") : "",
    n(did, "rec") > 0 ? yards("rec_yd", "catch", "rec_td") : n(did, "rec_tgt") > 0 ? "incomplete target" : "",
    n(did, "fum_lost") > 0 ? "fumble lost" : "",
    n(did, "pass_2pt") + n(did, "rush_2pt") + n(did, "rec_2pt") > 0 ? "2-pt conversion" : "",
    n(did, "fga") > 0 ? (n(did, "fgm") > 0 ? `${n(did, "fgm_yds")} yard FG` : "missed FG") : "",
    n(did, "xpa") > 0 ? (n(did, "xpm") > 0 ? "extra point" : "missed extra point") : "",
    n(did, "sack") > 0 ? "sack" : "",
    n(did, "int") > 0 ? "interception" : "",
    n(did, "fum_rec") > 0 ? "fumble recovery" : "",
    n(did, "def_td") > 0 ? "TD" : "",
    n(did, "safe") > 0 ? "safety" : "",
    n(did, "blk_kick") > 0 ? "blocked kick" : "",
  ]
    .filter(Boolean)
    .join(", ");
}

/** A piece of a stat line, and — a number this play moved — whether for the better or the worse. */
export interface StatPart {
  text: string;
  tone?: "good" | "bad";
}

/**
 * A player's game in a few words: "18/26 214 YDS 2 TD" for a passer,
 * "9 CAR 41 YDS" for a runner, "5/7 REC 63 YDS 1 TD" for a catcher — whichever
 * they've done, their main job first — "FG 2/2 XP 3/3" for a kicker, sacks
 * and takeaways for a defense. Empty when they've done nothing yet.
 */
export function statLine(position: string, stats: Record<string, number> | undefined): string {
  return statParts(position, stats, null)
    .map((p) => p.text)
    .join("");
}

/**
 * The same stat line in pieces, each number this play moved (`did`) marked good or bad: what went its way (a catch,
 * its target, yards gained, a completion and its attempt, a touchdown, a field goal) and what didn't (an
 * incompletion's attempt and target, yards lost, an interception thrown, a miss). Words never.
 */
export function statParts(position: string, stats: Record<string, number> | undefined, did: Record<string, number> | null): StatPart[] {
  if (!stats) return [];
  const d = (key: string) => Math.round(did?.[key] ?? 0);
  const tone = (key: string): StatPart["tone"] => {
    if (d(key) === 0) return undefined;
    switch (key) {
      case "pass_att":
        return d("pass_cmp") > 0 ? "good" : "bad";
      case "rec_tgt":
        return d("rec") > 0 ? "good" : "bad";
      case "rush_att":
        return d("rush_yd") > 0 ? "good" : d("rush_yd") < 0 ? "bad" : undefined;
      case "fga":
        return d("fgm") > 0 ? undefined : "bad";
      case "xpa":
        return d("xpm") > 0 ? undefined : "bad";
      case "pass_int":
        return "bad";
      case "pass_yd":
      case "rush_yd":
      case "rec_yd":
        return d(key) > 0 ? "good" : "bad";
      default:
        return "good";
    }
  };
  const num = (key: string): StatPart => ({ text: String(n(stats, key)), tone: tone(key) });
  const word = (text: string): StatPart => ({ text });
  const td = (key: string): StatPart[] => (n(stats, key) > 0 ? [word(" "), num(key), word(" TD")] : []);
  const joined = (groups: StatPart[][]) => groups.filter((g) => g.length > 0).flatMap((g, i) => (i > 0 ? [word(" · "), ...g] : g));
  if (position === "DEF") {
    return joined([
      n(stats, "sack") > 0 ? [num("sack"), word(" SCK")] : [],
      n(stats, "int") > 0 ? [num("int"), word(" INT")] : [],
      n(stats, "fum_rec") > 0 ? [num("fum_rec"), word(" FR")] : [],
      n(stats, "def_td") > 0 ? [num("def_td"), word(" TD")] : [],
      "pts_allow" in stats ? [{ text: String(n(stats, "pts_allow")) }, word(" PA")] : [],
    ]);
  }
  // Kicks — a kicker's whole line, and shown for anyone else who has them (someone ESPN's name couldn't be matched to).
  const kicks = [
    n(stats, "fga") > 0 ? [word("FG "), num("fgm"), word("/"), num("fga")] : [],
    n(stats, "xpa") > 0 ? [word("XP "), num("xpm"), word("/"), num("xpa")] : [],
  ];
  if (position === "K") return joined(kicks);
  const pass =
    n(stats, "pass_att") > 0
      ? [
          num("pass_cmp"),
          word("/"),
          num("pass_att"),
          word(" "),
          num("pass_yd"),
          word(" YDS"),
          ...td("pass_td"),
          ...(n(stats, "pass_int") > 0 ? [word(" "), num("pass_int"), word(" INT")] : []),
        ]
      : [];
  const rush = n(stats, "rush_att") > 0 ? [num("rush_att"), word(" CAR "), num("rush_yd"), word(" YDS"), ...td("rush_td")] : [];
  // Catches out of targets, "4/6 REC", where the targets are known.
  const catches = n(stats, "rec_tgt") > 0 ? [num("rec"), word("/"), num("rec_tgt")] : [num("rec")];
  const rec = n(stats, "rec") > 0 || n(stats, "rec_tgt") > 0 ? [...catches, word(" REC "), num("rec_yd"), word(" YDS"), ...td("rec_td")] : [];
  const order = position === "QB" ? [pass, rush, rec] : position === "RB" ? [rush, rec, pass] : [rec, rush, pass];
  return joined([...order, ...kicks]);
}

/** The stats a play's line keeps a running count of that Sleeper's official stat line counts the same way — what a
 * line's matched to Sleeper's by (see checkAgainstOfficial). */
const CHECKED_STATS = [
  "pass_att", "pass_cmp", "pass_yd", "pass_td", "pass_int", "pass_2pt",
  "rush_att", "rush_yd", "rush_td", "rush_2pt",
  "rec", "rec_tgt", "rec_yd", "rec_td", "rec_2pt",
  "fum_lost", "fgm", "fga", "xpm", "xpa",
];

/**
 * Whether a stat on Sleeper's line is taken onto a play's line (see checkAgainstOfficial): not the points a defense has
 * allowed (the score's, ahead of Sleeper's), nor what scoring works out from the rest itself — a bonus, a bracket of
 * points or yards allowed — nor Sleeper's own points for the line.
 */
const TAKEN = (key: string) => key !== "pts_allow" && !/^(?:bonus_|pts_|yds_allow_)/.test(key);

/** How long after a play Sleeper's official stats are taken to have counted it (ms). */
export const OFFICIAL_LAG_MS = 3 * 60_000;

/**
 * Each player's running stat line checked against Sleeper's official one (`official`, by player id), so a call
 * overturned or changed after it came in doesn't throw his line off for the rest of the game. Plays from at least
 * `OFFICIAL_LAG_MS` ago (by ESPN's time for them, or `seenAt`) are Sleeper's to have counted: where its line says
 * otherwise than they add up to, the difference is made up from the latest of them on — every line of his from there
 * carrying it, its points worked out again — and the plays since go on top. (Where Sleeper's already counted some of
 * those since, from the latest it matches.) Every stat on Sleeper's line is taken, not only those a play's line keeps
 * — so everything Sleeper scores is there to score — and a defense's too, but for the points it's allowed (the score's
 * own, ahead of Sleeper's). Lines are changed in place; `plays` in game order.
 */
export function checkAgainstOfficial(
  plays: GamePlay[],
  lines: Map<string, PlayLine[]>,
  official: Record<string, Record<string, number>> | undefined,
  now: number,
  seenAt: (play: GamePlay) => number
): void {
  if (!official) return;
  // Each player's lines in game order, and the last of them from a play Sleeper's had time to count.
  const byPlayer = new Map<string, { lines: PlayLine[]; counted: number }>();
  for (const play of plays) {
    const counted = (play.at ?? seenAt(play)) <= now - OFFICIAL_LAG_MS;
    for (const line of lines.get(play.id) ?? []) {
      if (!line.playerId || !line.stats || !official[line.playerId]) continue;
      const entry = byPlayer.get(line.playerId) ?? { lines: [], counted: -1 };
      entry.lines.push(line);
      if (counted) entry.counted = entry.lines.length - 1;
      byPlayer.set(line.playerId, entry);
    }
  }
  for (const [playerId, { lines: his, counted }] of byPlayer) {
    if (counted < 0) continue;
    const theirs = official[playerId];
    // How far his line at `i` is off Sleeper's, stat by stat: in `keys` (every one either has, but the points a
    // defense has allowed — the score's, which is ahead of Sleeper's).
    const offFrom = (i: number, keys: Iterable<string>) => {
      const ours = his[i].stats!;
      const off: Record<string, number> = {};
      for (const key of keys) {
        if (!TAKEN(key)) continue;
        const d = Math.round(((theirs[key] ?? 0) - (ours[key] ?? 0)) * 100) / 100;
        if (d !== 0) off[key] = d;
      }
      return off;
    };
    const size = (off: Record<string, number>) => Object.values(off).reduce((sum, d) => sum + Math.abs(d), 0);
    // Sleeper's may have counted plays since, too: made up from the latest line of his it's nearest (by what a play's
    // line counts the same way) — the one it's caught up to — so a play it's already counted isn't counted again on top
    // of it.
    let from = counted;
    let near = offFrom(counted, CHECKED_STATS);
    for (let i = counted + 1; i < his.length; i++) {
      const next = offFrom(i, CHECKED_STATS);
      if (size(next) <= size(near)) [from, near] = [i, next];
    }
    // And there, all of it: whatever Sleeper counts that a play's line doesn't show (first downs, return yards, a
    // defense's yards allowed, Sleeper's own say on a bonus), so his points are scored from what Sleeper's are.
    const off = offFrom(from, new Set([...Object.keys(theirs), ...Object.keys(his[from].stats!)]));
    if (Object.keys(off).length === 0) continue;
    for (const line of his.slice(from)) {
      const fixed: PlayStats = { ...line.stats };
      for (const [key, d] of Object.entries(off)) fixed[key] = Math.max(0, (fixed[key] ?? 0) + d);
      line.stats = fixed;
      line.total = line.position === "DEF" ? defensePoints(line, PPR_SCORING).total : pprPoints(fixed);
    }
  }
}
