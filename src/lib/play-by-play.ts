// Play-by-play for the Red Zone feed, from ESPN's public game summary
// endpoint (CORS-open, no auth, the same family as the scoreboard). Its plays
// name players only in ESPN's own shorthand ("A.Rodgers pass short left to
// D.Washington"), with no ids, so your starters are found in each play by
// name, checked against which team had the ball.

import { LastPlay, normalizeTeam } from "./nfl-schedule";

const SUMMARY_URL = "https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary";

export interface GamePlay {
  id: string;
  gameId: string;
  /** ESPN's order within the game. */
  sequence: number;
  /** ESPN's play-by-play line, minus the formation note ("(Shotgun)") it opens with. */
  text: string;
  /** "Pass Reception", "Rush", "Sack", "Field Goal Good"... */
  type: string;
  /** 1–4, 5+ for overtime; 0 when unknown. */
  period: number;
  /** Game clock when the play started, e.g. "4:31". */
  clock: string;
  /** The team with the ball, when known. */
  offense: string | null;
  /** ESPN's id for the drive it's part of, when it gives one. */
  drive?: string;
  scoring: boolean;
  turnover: boolean;
  /** Yards gained (negative for a loss). */
  yards: number;
  /** Snapped from inside the defense's 20. */
  redZone: boolean;
  /** The down and distance it was snapped on, e.g. "3rd & 4", "1st & Goal" — null for kickoffs, extra points and the like. */
  downDistance: string | null;
  /** How far the offense had to go when it snapped the ball, 0–100 — unset off a down. */
  yardsToEndzone?: number;
  /** ESPN's own reading of where it was snapped, e.g. "MIA 22", when it gives one. */
  yardLine?: string;
  /** When the play happened, in ms. Null if ESPN didn't say. */
  at: number | null;
  /** The game's score once the play was over, when ESPN gives it. */
  score?: { home: number; away: number };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

const ORDINALS = ["", "1st", "2nd", "3rd", "4th"];

/** "3rd & 4", or "1st & Goal" when the line to gain is the goal line; null off a down (kickoffs, tries). */
export function downAndDistance(down: number, distance: number, yardsToEndzone: number): string | null {
  if (!(down >= 1 && down <= 4) || !Number.isFinite(distance)) return null;
  const goal = Number.isFinite(yardsToEndzone) && yardsToEndzone <= distance;
  return `${ORDINALS[down]} & ${goal ? "Goal" : distance}`;
}

/** Drops the formation note ESPN opens a play with: "(Shotgun) ", "(No Huddle, Shotgun) ". */
// ESPN's shorthand for a player, as it names them in a play line: "J.Allen", "Jos.Allen", "A.St. Brown".
export const SHORT_NAME = String.raw`[A-Z][A-Za-z']{0,3}\.\s?(?:St\.\s)?[A-Z][A-Za-z'-]+`;
// One or more of them: "L.Borom", "L.Borom and B.Miller", "L.Borom, B.Miller and T.Smith".
const SHORT_NAMES = String.raw`${SHORT_NAME}(?:(?:,\s*(?:and\s+)?|\s+and\s+)${SHORT_NAME})*`;
// The notes ESPN can open a play's line with before the play itself — linemen reporting in as eligible
// receivers, the snap going straight to a runner — each its own sentence: "A.Palczewski reported in as
// eligible. Direct snap to R.Harvey. R.Harvey right tackle for 1 yard, TOUCHDOWN."
const PRE_SNAP = new RegExp(String.raw`^(?:\s*(?:${SHORT_NAMES} report(?:s|ed)? in as (?:an )?eligible(?: receivers?)?|Direct snap to ${SHORT_NAME})\.)+\s*`, "i");

/**
 * A play's line as it stands after any replay review: a call that was reversed is told first as it was ruled on the
 * field, then "...and the play was REVERSED." and the play again as it stands — only that last part counts.
 */
export function afterReview(text: string): string {
  const m = /\bplay was REVERSED\b[^.]*\.\s*/i.exec(text) ?? /\bREVERSED\.\s*/.exec(text);
  return m ? text.slice(m.index + m[0].length) : text;
}

/**
 * A play's line from where the play itself starts: the formation notes ("(Shotgun)") and tacklers in
 * parentheses blanked, and the pre-snap notes it can open with dropped, so the line starts with whoever
 * ran, passed or kicked — the lineman who reported in as eligible isn't taken for the runner.
 */
export function playAction(text: string): string {
  return afterReview(text)
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(PRE_SNAP, "");
}

export function cleanPlayText(text: string): string {
  return text.replace(/^\s*\([^)]*\)\s*/, "").trim();
}

// Clock stoppages and period markers — nothing anyone did.
const NON_PLAYS = /^(official timeout|timeout|end period|end of half|end of game|end of regulation|two-minute warning|coin toss)/i;

/** Every play in an ESPN game summary, in game order. Tolerates any missing or unexpected field. */
export function parseSummaryPlays(gameId: string, data: unknown): GamePlay[] {
  const drivesRoot = isRecord(data) && isRecord(data.drives) ? data.drives : null;
  if (!drivesRoot) return [];
  const drives = [
    ...(Array.isArray(drivesRoot.previous) ? drivesRoot.previous : []),
    ...(isRecord(drivesRoot.current) ? [drivesRoot.current] : []),
  ];
  const plays: GamePlay[] = [];
  const seen = new Set<string>();
  for (const drive of drives) {
    if (!isRecord(drive)) continue;
    const driveTeam = isRecord(drive.team) && typeof drive.team.abbreviation === "string" ? normalizeTeam(drive.team.abbreviation) : null;
    const driveId = typeof drive.id === "string" || typeof drive.id === "number" ? String(drive.id) : undefined;
    for (const p of Array.isArray(drive.plays) ? drive.plays : []) {
      if (!isRecord(p) || typeof p.text !== "string") continue;
      const id = typeof p.id === "string" || typeof p.id === "number" ? String(p.id) : null;
      if (!id || seen.has(id)) continue;
      const type = isRecord(p.type) && typeof p.type.text === "string" ? p.type.text : "";
      if (NON_PLAYS.test(type)) continue;
      seen.add(id);
      const start = isRecord(p.start) ? p.start : {};
      const toEndzone = Number(start.yardsToEndzone);
      const down = Number(start.down);
      const at = typeof p.wallclock === "string" ? Date.parse(p.wallclock) : NaN;
      const distance = Number(start.distance);
      plays.push({
        id,
        gameId,
        sequence: Number(p.sequenceNumber) || 0,
        text: cleanPlayText(p.text),
        type,
        period: isRecord(p.period) ? Number(p.period.number) || 0 : 0,
        clock: isRecord(p.clock) && typeof p.clock.displayValue === "string" ? p.clock.displayValue : "",
        offense: driveTeam,
        ...(driveId ? { drive: driveId } : {}),
        scoring: p.scoringPlay === true,
        turnover: p.isTurnover === true,
        yards: Number(p.statYardage) || 0,
        redZone: down > 0 && Number.isFinite(toEndzone) && toEndzone <= 20,
        downDistance:
          typeof start.shortDownDistanceText === "string" && start.shortDownDistanceText
            ? start.shortDownDistanceText
            : downAndDistance(down, distance, toEndzone),
        ...(down >= 1 && down <= 4 && Number.isFinite(toEndzone) && toEndzone >= 0 && toEndzone <= 100 ? { yardsToEndzone: toEndzone } : {}),
        ...(down >= 1 && typeof start.possessionText === "string" && start.possessionText ? { yardLine: start.possessionText } : {}),
        at: Number.isFinite(at) ? at : null,
        ...(typeof p.homeScore === "number" && typeof p.awayScore === "number" ? { score: { home: p.homeScore, away: p.awayScore } } : {}),
      });
    }
  }
  return plays.sort((a, b) => a.sequence - b.sequence);
}

/**
 * Where a play was snapped from, as the field reads: the side of the field
 * and the yard line ("MIA 22" — the defense's 22, nearly in; "BUF 35" — the
 * offense's own 35), or "50". ESPN's own reading when it gave one; null off a down.
 */
export function yardLineLabel(play: GamePlay, defense: string | null): string | null {
  if (play.yardLine) return play.yardLine;
  const togo = play.yardsToEndzone;
  if (togo === undefined) return null;
  if (togo === 50) return "50";
  const side = togo < 50 ? defense : play.offense;
  const yard = togo < 50 ? togo : 100 - togo;
  return side ? `${side} ${yard}` : String(yard);
}

const firstSeen = new Map<string, number>();

/** When this page first saw a play — the time a scoreboard-only play sorts by until the play-by-play, with ESPN's own time, replaces it. */
export function playFirstSeenAt(playId: string): number {
  let at = firstSeen.get(playId);
  if (at === undefined) {
    at = Date.now();
    firstSeen.set(playId, at);
  }
  return at;
}

/** A snap as the scoreboard shows it: when in the game, the down and distance, where the ball is, and who has it. */
export interface ScoreboardSnap {
  period: number;
  clock: string;
  downDistance: string | null;
  yardsToEndzone?: number;
  yardLine?: string;
  offense: string | null;
}

/** The game clock in ESPN's status line ("4:31 - 2nd", "2:00 - OT") as a period and a clock; nothing between quarters. */
export function runningClock(detail: string | null | undefined): { period: number; clock: string } {
  const m = /^(\d{1,2}:\d{2})\s*-\s*(1st|2nd|3rd|4th|(\d*)\s*OT)$/i.exec((detail ?? "").trim());
  if (!m) return { period: 0, clock: "" };
  const quarter = ["1st", "2nd", "3rd", "4th"].indexOf(m[2].toLowerCase()) + 1;
  return { period: quarter > 0 ? quarter : 4 + Number(m[3] || 1), clock: m[1] };
}

// Each game's snap coming up as the scoreboard last showed it, with the play it came after — and, by play,
// the snap each new play was run from: the one showing just before that play turned up as the latest.
const comingSnap = new Map<string, { afterPlayId: string | null; snap: ScoreboardSnap }>();
const snapOfPlay = new Map<string, ScoreboardSnap>();

/**
 * Notes a game's scoreboard: the snap coming up (its situation and clock), and the latest play. When a new
 * latest play turns up, the snap the scoreboard showed just before it is the one it was run from — so a play
 * the play-by-play hasn't caught up to yet still has its down and distance, its spot and its time.
 */
export function noteScoreboardSnap(gameId: string, latestPlayId: string | null, snap: ScoreboardSnap): void {
  const prev = comingSnap.get(gameId);
  if (prev && latestPlayId && prev.afterPlayId !== latestPlayId && !snapOfPlay.has(latestPlayId)) snapOfPlay.set(latestPlayId, prev.snap);
  comingSnap.set(gameId, { afterPlayId: latestPlayId, snap });
}

/**
 * Who had the ball on the scoreboard's latest play. ESPN's own team on it can be the side with the ball once it's
 * over — the one fielding a punt — so for a snap it's whoever the line opens with (the passer, the runner, the
 * punter), from the play's athletes; else the team that had the ball just before it came in. A kickoff keeps ESPN's
 * team, as the play-by-play has it: the side fielding it, starting its drive.
 */
function offenseOf(last: LastPlay, snap: ScoreboardSnap | undefined): string | null {
  const action = playAction(cleanPlayText(last.text));
  if (/kickoff/i.test(last.type) || /^\S+\s+kicks\b/i.test(action)) return last.team ?? snap?.offense ?? null;
  const lead = last.athletes.find((a) => a.team && playTextNamePattern(a.name)?.exec(action)?.index === 0);
  return lead?.team ?? snap?.offense ?? last.team ?? null;
}

/**
 * The scoreboard's latest play, shaped like a summary play so it can sit in the feed until the summary
 * catches up — with the snap it was run from (see noteScoreboardSnap), or, not seen, at least the game's
 * time now, so it reads like every other play.
 */
export function playFromLastPlay(gameId: string, last: LastPlay, seenAt: number, now?: { period: number; clock: string }): GamePlay {
  const snap = snapOfPlay.get(last.id);
  const when = snap && snap.period > 0 ? snap : (now ?? { period: 0, clock: "" });
  return {
    id: last.id,
    gameId,
    sequence: Number.MAX_SAFE_INTEGER,
    text: cleanPlayText(last.text),
    type: last.type,
    period: when.period,
    clock: when.clock,
    offense: offenseOf(last, snap),
    scoring: last.scoreValue > 0,
    turnover: /interception|fumble recovery \(opponent\)/i.test(last.type),
    yards: 0,
    redZone: !!snap?.downDistance && snap.yardsToEndzone !== undefined && snap.yardsToEndzone <= 20,
    downDistance: snap?.downDistance ?? null,
    ...(snap?.downDistance && snap.yardsToEndzone !== undefined ? { yardsToEndzone: snap.yardsToEndzone } : {}),
    ...(snap?.downDistance && snap.yardLine ? { yardLine: snap.yardLine } : {}),
    at: seenAt,
  };
}

/** A starter the feed is watching for. */
export interface FeedCandidate {
  playerId: string;
  name: string;
  position: string;
  team: string | null;
}

const SUFFIXES = new Set(["jr", "jr.", "sr", "sr.", "ii", "iii", "iv", "v"]);

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * How ESPN abbreviates a player in play text: first initial, up to three
 * more letters when two players share an initial and surname ("Jos.Allen"),
 * a period, then the surname — "Amon-Ra St. Brown" is "A.St. Brown",
 * "Kenneth Walker III" is "K.Walker". Null for a name with no surname.
 */
export function playTextNamePattern(fullName: string): RegExp | null {
  const parts = fullName.trim().split(/\s+/);
  while (parts.length > 2 && SUFFIXES.has(parts[parts.length - 1].toLowerCase())) parts.pop();
  if (parts.length < 2) return null;
  const initial = parts[0][0];
  if (!initial || !/[A-Za-z]/.test(initial)) return null;
  const surname = parts.slice(1).join(" ");
  return new RegExp(`(?<![A-Za-z.'])${escapeRegExp(initial.toUpperCase())}[A-Za-z']{0,3}\\.\\s?${escapeRegExp(surname)}(?![A-Za-z])`);
}

// The defense's plays a fantasy D/ST scores on.
const DEFENSIVE_TYPES = /sack|interception|fumble recovery \(opponent\)|safety|blocked|fumble return|defensive/i;

/**
 * Which of these starters a play involved. Players are found by name in the
 * play text, leaving out tacklers and other defenders (ESPN lists them in
 * parentheses and brackets), and only for the team that had the ball — so a
 * same-named defender on the other side doesn't count. A team defense (DEF)
 * is in on the other team's sacks, takeaways and safeties.
 */
export function playersInPlay(play: GamePlay, candidates: FeedCandidate[]): FeedCandidate[] {
  const actors = playAction(play.text);
  const out: FeedCandidate[] = [];
  for (const c of candidates) {
    if (c.position === "DEF") {
      if (play.offense && c.team && c.team !== play.offense && (play.turnover || DEFENSIVE_TYPES.test(play.type))) out.push(c);
      continue;
    }
    if (play.offense && c.team && c.team !== play.offense) continue;
    const pattern = playTextNamePattern(c.name);
    if (pattern && pattern.test(actors)) out.push(c);
  }
  return out;
}

/**
 * Everyone a play's line names as doing something — "B.Mayfield", "M.Evans",
 * "A.St. Brown" — leaving out tacklers and other defenders in parentheses and
 * brackets, and names tied to a team ("PENALTY on PIT-D.Metcalf", "RECOVERED
 * by MIA-J.Phillips"). Each comes back as a stand-in starter on the team with
 * the ball, ready for pprPointsForPlay, so anyone's play can be scored the same
 * way your own players' are.
 */
export function playTextActors(play: GamePlay): { label: string; candidate: FeedCandidate }[] {
  const text = playAction(play.text);
  const out: { label: string; candidate: FeedCandidate }[] = [];
  const seen = new Set<string>();
  for (const m of text.matchAll(/(?<![A-Za-z.'-])([A-Z][A-Za-z']{0,3})\.\s?((?:St\.\s)?[A-Z][A-Za-z'-]+)/g)) {
    const label = `${m[1]}.${m[2]}`;
    if (seen.has(label)) continue;
    seen.add(label);
    out.push({
      label,
      candidate: { playerId: `${play.offense ?? ""}:${label}`, name: `${m[1]} ${m[2]}`, position: "", team: play.offense },
    });
  }
  return out;
}

/**
 * Whether `play` (from the play-by-play) is the one the scoreboard's latest play, `last`, stands for — the same id or
 * line, or, the scoreboard putting a score its own shorter way ("J.Waddle 20 yard pass from T.Tagovailoa" for "...
 * pass short right to J.Waddle for 20 yards, TOUCHDOWN"), a score with everyone it names in it, for as many yards.
 */
export function isSamePlay(play: GamePlay, last: GamePlay): boolean {
  if (play.id === last.id || play.text === last.text) return true;
  if (!last.scoring || !play.scoring) return false;
  const names = new Set(playTextActors(play).map((a) => a.label));
  const theirs = playTextActors(last).map((a) => a.label);
  if (theirs.length === 0 || !theirs.every((label) => names.has(label))) return false;
  const yards = /(-?\d+) yards?\b/i.exec(playAction(last.text));
  return !yards || Number(yards[1]) === play.yards || new RegExp(`for ${yards[1]} yards?\\b`, "i").test(play.text);
}

/** How many fresh reads of the play-by-play in a row a play it already showed can be missing from before it's taken as removed. */
const MISSES_TO_REMOVE = 3;

/** A game's plays as last shown, and how many fresh reads in a row each one kept on has been missing from. */
export interface HeldPlays {
  plays: GamePlay[];
  misses: Record<string, number>;
}

/** What sort of snap a play is, so a correction is only taken for one of its own sort: a try isn't the touchdown before it. */
function playKind(play: GamePlay): string {
  if (/extra point|two-point|conversion|\bpat\b/i.test(play.type)) return "try";
  if (/kickoff/i.test(play.type)) return "kickoff";
  if (/punt/i.test(play.type)) return "punt";
  if (/field goal/i.test(play.type)) return "field goal";
  return "scrimmage";
}

/** Run from the same snap: the same moment of the game, down, distance and spot, and the same sort of play. */
function sameSnap(a: GamePlay, b: GamePlay): boolean {
  return (
    a.period === b.period &&
    a.clock !== "" &&
    a.clock === b.clock &&
    a.downDistance === b.downDistance &&
    a.yardsToEndzone === b.yardsToEndzone &&
    playKind(a) === playKind(b) &&
    (a.offense === b.offense || !a.offense || !b.offense)
  );
}

/**
 * A game's plays from a fresh read of the play-by-play, keeping on any play already shown that the read left out —
 * as ESPN can, for a moment, while it corrects a play or adds the try after a score — until a new play turns up
 * that replaces it (the same play reworded, or another run from the same snap), or it's been missing from
 * MISSES_TO_REMOVE reads in a row and so was really taken out. The final read, at the whistle, is taken as it is.
 */
export function holdPlays(held: HeldPlays | undefined, fresh: GamePlay[], final: boolean): HeldPlays {
  if (!held || final) return { plays: fresh, misses: {} };
  const freshIds = new Set(fresh.map((p) => p.id));
  const heldIds = new Set(held.plays.map((p) => p.id));
  const newcomers = fresh.filter((p) => !heldIds.has(p.id));
  const used = new Set<string>();
  const kept: GamePlay[] = [];
  const misses: Record<string, number> = {};
  for (const play of held.plays) {
    if (freshIds.has(play.id)) continue;
    const replacement = newcomers.find((q) => !used.has(q.id) && ((q.period === play.period && isSamePlay(q, play)) || sameSnap(q, play)));
    if (replacement) {
      used.add(replacement.id);
      continue;
    }
    const missed = (held.misses[play.id] ?? 0) + 1;
    if (missed >= MISSES_TO_REMOVE) continue;
    misses[play.id] = missed;
    kept.push(play);
  }
  return { plays: kept.length > 0 ? [...fresh, ...kept].sort((a, b) => a.sequence - b.sequence) : fresh, misses };
}

/** A play's "big play" marks, for the feed's filter and badges. */
export function isBigPlay(play: GamePlay): boolean {
  return play.scoring || play.turnover || play.yards >= 20 || play.redZone;
}

const summaryCache = new Map<string, { fetchedAt: number; promise: Promise<GamePlay[] | null> }>();

/**
 * A game's plays, from ESPN's summary. Reuses a copy fetched within
 * `ttlSeconds` (Infinity for a finished game). Null when the fetch failed,
 * so the caller can keep what it had.
 */
export function getGamePlays(gameId: string, ttlSeconds: number): Promise<GamePlay[] | null> {
  const cached = summaryCache.get(gameId);
  if (cached && Date.now() - cached.fetchedAt < ttlSeconds * 1000) return cached.promise;
  const promise = (async () => {
    try {
      const res = await fetch(`${SUMMARY_URL}?event=${encodeURIComponent(gameId)}`);
      if (!res.ok) return null;
      return parseSummaryPlays(gameId, await res.json());
    } catch {
      return null;
    }
  })();
  summaryCache.set(gameId, { fetchedAt: Date.now(), promise });
  promise.then((plays) => {
    if (plays === null && summaryCache.get(gameId)?.promise === promise) summaryCache.delete(gameId);
  });
  return promise;
}

/** Where a touchdown's try starts in its line ("... TOUCHDOWN. T.Bass extra point is GOOD, Center-R.Ferguson."). */
const TRY_START = new RegExp(String.raw`TWO-POINT CONVERSION ATTEMPT|${SHORT_NAME}\s+extra point is`, "i");
/** The end of a try's own play's id, after its touchdown's. */
export const TRY_ID_SUFFIX = "~try";

/**
 * Each touchdown's try (its extra point or two-point attempt, which ESPN tacks onto the touchdown's own line) taken
 * out into a play of its own just after it: the touchdown's line up to the try, the score as it was before the try,
 * and the try with the rest. Everything else as it was.
 */
export function splitTries(plays: GamePlay[], teams: [home: string, away: string]): GamePlay[] {
  const out: GamePlay[] = [];
  for (const play of plays) {
    const at = play.text.search(TRY_START);
    if (at <= 0) {
      out.push(play);
      continue;
    }
    const attempt = play.text.slice(at).trim();
    const two = /^TWO-POINT/i.test(attempt);
    const good = two ? /ATTEMPT SUCCEEDS/i.test(attempt) : /extra point is GOOD/i.test(attempt);
    const worth = good ? (two ? 2 : 1) : 0;
    // The try's the scoring team's: the offense's, or on a touchdown off a turnover, the other team's.
    const [home, away] = teams;
    const scorer = play.turnover ? (play.offense === home ? away : home) : play.offense;
    const before =
      play.score && worth > 0 && scorer
        ? { home: play.score.home - (scorer === home ? worth : 0), away: play.score.away - (scorer === away ? worth : 0) }
        : play.score;
    out.push({ ...play, text: play.text.slice(0, at).trim(), ...(before ? { score: before } : {}) });
    out.push({
      ...play,
      id: `${play.id}${TRY_ID_SUFFIX}`,
      sequence: play.sequence + 0.5,
      text: attempt,
      type: two ? "Two-Point Conversion" : good ? "Extra Point Good" : "Extra Point Missed",
      offense: scorer,
      scoring: good,
      turnover: false,
      yards: 0,
      redZone: false,
      downDistance: null,
      yardsToEndzone: undefined,
      yardLine: undefined,
    });
  }
  return out;
}
