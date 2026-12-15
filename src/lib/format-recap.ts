import { NO_BRACKET, playoffBracketText } from "./playoff-bracket";
import { WeekRecapData, MatchupGame } from "./league-data";
import { PayoutLedger, summarizeWeek, standingsThroughWeek } from "./payouts";
import { formatPoints, ordinal } from "./format";
import { ExtraSectionKey, RecapModel, RecapSectionKey, SECTION_EMOJI, joinRecapModel } from "./recap-model";

/** The high-scoring team's own top-scoring starters — who "led the scoring" for that team this week, richest first. */
export function findWeekTopStarters(
  rosterId: number,
  games: MatchupGame[],
  count = 3
): { playerId: string; points: number }[] {
  const team = games.flatMap((g) => g.teams).find((t) => t.rosterId === rosterId);
  if (!team) return [];
  return team.starterIds
    .filter((id) => team.playersPoints[id] != null)
    .sort((a, b) => team.playersPoints[b] - team.playersPoints[a])
    .slice(0, count)
    .map((id) => ({ playerId: id, points: team.playersPoints[id] }));
}

/** "X, Y and Z" — the High Scorer callout's "led by" clause, falling back to a bracket placeholder for any of the 3 slots that don't have a real name yet. */
export function joinLeaderNames(names: string[]): string {
  const [a, b, c] = [names[0] ?? "[player]", names[1] ?? "[player]", names[2] ?? "[player]"];
  return `${a}, ${b} and ${c}`;
}

/**
 * The added sections' text (see recap-model.ts's EXTRA_SECTIONS), written
 * from the week's own matchups, standings and transactions — a first draft
 * the commish edits freely, like everything else in the write-up. Commish
 * Notes is theirs to fill.
 */
export function buildExtraSections(data: WeekRecapData): Record<ExtraSectionKey, string> {
  const pts = formatPoints;
  const decided = data.games
    .filter((g) => g.teams.length === 2 && g.teams[0].points !== g.teams[1].points)
    .map((g) => {
      const [w, l] = g.teams[0].points > g.teams[1].points ? [g.teams[0], g.teams[1]] : [g.teams[1], g.teams[0]];
      return { w, l, margin: w.points - l.points };
    });
  const closest = [...decided].sort((a, b) => a.margin - b.margin)[0];
  const blowout = [...decided].sort((a, b) => b.margin - a.margin)[0];
  const luckiest = [...decided].sort((a, b) => a.w.points - b.w.points)[0];
  const unluckiest = [...decided].sort((a, b) => b.l.points - a.l.points)[0];

  // Who climbed and who slid the furthest in the standings this week.
  const before = new Map(data.standingsBefore.map((r) => [r.rosterId, r.rank]));
  const moves = data.standingsAfter
    .map((r) => ({ row: r, change: (before.get(r.rosterId) ?? r.rank) - r.rank }))
    .filter((m) => m.change !== 0);
  const climb = [...moves].sort((a, b) => b.change - a.change)[0];
  const slide = [...moves].sort((a, b) => a.change - b.change)[0];
  const spots = (n: number) => `${n} spot${n === 1 ? "" : "s"}`;
  const movers = [
    climb && climb.change > 0 ? `${climb.row.teamName} climbed ${spots(climb.change)} to ${ordinal(climb.row.rank)}.` : null,
    slide && slide.change < 0 ? `${slide.row.teamName} slid ${spots(-slide.change)} to ${ordinal(slide.row.rank)}.` : null,
  ].filter((line): line is string => line !== null);

  return {
    // The brackets as they stood this week, in lines of text (their cards draw them, see PlayoffBracketView).
    playoffs: playoffBracketText(data.playoffs ?? null, NO_BRACKET.winners),
    midBracket: playoffBracketText(data.midBracket ?? null, NO_BRACKET.mid),
    losersBracket: playoffBracketText(data.losersBracket ?? null, NO_BRACKET.losers),
    playerOfWeek: data.topPlayer
      ? `${data.topPlayer.name} put up ${pts(data.topPlayer.points)} for ${data.topPlayer.teamName} — the best day of any starter in the league!`
      : "[player] put up [points] for [team] — the best day of any starter in the league!",
    lowScorer: data.lowScorer
      ? `${data.lowScorer.teamName} brought up the rear with ${pts(data.lowScorer.points)}. Better luck next week!`
      : "[lowest scoring team] brought up the rear with [points]. Better luck next week!",
    closestGame: closest
      ? `${closest.w.teamName} edged ${closest.l.teamName} ${pts(closest.w.points)}–${pts(closest.l.points)}, decided by ${closest.margin < 10 ? "just " : ""}${pts(closest.margin)}!`
      : "[team] edged [team] by just [margin]!",
    blowout: blowout
      ? `${blowout.w.teamName} ran ${blowout.l.teamName} off the field, ${pts(blowout.w.points)}–${pts(blowout.l.points)}: a ${pts(blowout.margin)}-point beatdown.`
      : "[team] ran [team] off the field by [margin].",
    luck:
      luckiest && unluckiest
        ? [
            `🍀 Luckiest win: ${luckiest.w.teamName} won with just ${pts(luckiest.w.points)}.`,
            `💔 Toughest loss: ${unluckiest.l.teamName} scored ${pts(unluckiest.l.points)} and still lost.`,
          ].join("\n")
        : "🍀 Luckiest win: [team] won with just [points].\n💔 Toughest loss: [team] scored [points] and still lost.",
    movers: movers.length > 0 ? movers.join("\n") : "No movement in the standings this week.",
    transactions: data.transactionSummaries.length > 0 ? data.transactionSummaries.map((t) => `• ${t}`).join("\n") : "No moves this week.",
    commishNotes: "",
  };
}

/** The added sections before the season's started: placeholders, like the rest of the preseason write-up. */
const PRESEASON_EXTRAS: Record<ExtraSectionKey, string> = {
  playerOfWeek: "[player] put up [points] for [team] — the best day of any starter in the league!",
  lowScorer: "[lowest scoring team] brought up the rear with [points]. Better luck next week!",
  closestGame: "[team] edged [team] by just [margin]!",
  blowout: "[team] ran [team] off the field by [margin].",
  luck: "🍀 Luckiest win: [team] won with just [points].\n💔 Toughest loss: [team] scored [points] and still lost.",
  movers: "[team] climbed [n] spots to [rank].",
  transactions: "No moves this week.",
  playoffs: NO_BRACKET.winners,
  midBracket: NO_BRACKET.mid,
  losersBracket: NO_BRACKET.losers,
  commishNotes: "",
};

export interface RecapDetails {
  bowlResult: string;
  honorableResult: string;
  highScorer: string;
  upcomingBowl: string;
  upcomingHonorable: string;
}

const DEFAULT_DETAILS: RecapDetails = {
  bowlResult: "",
  honorableResult: "",
  highScorer: "",
  upcomingBowl: "",
  upcomingHonorable: "",
};

/**
 * Weekly recap in the house style of the Dynasty Write-ups doc, as a
 * structured model — one field per header/box the editor shows, rather than
 * one flat block of text. `formatCommishRecap` below flattens this the same
 * way it always has, for callers (the weekly-recap CI script, the editor's
 * save/copy actions) that just want the final text. The bowl-game
 * result/preview lines are pre-composed from the commish's picks (see
 * bowl-narrative.ts), with brackets filled in for anything not resolvable yet
 * (no pick made, game not played). The 5 free-write "detail" fields default
 * to empty unless `details` is passed, so regenerating the mechanical parts
 * (scores, standings, bowl-game text) after a pick save never loses
 * commentary the commish already wrote.
 */
export function buildWeeklyRecapModel({
  data,
  ledger,
  playerNames,
  bowlResultLine,
  honorableResultLine,
  upcomingBowlLines,
  upcomingHonorableLines,
  details = DEFAULT_DETAILS,
  include = {},
  layout,
}: {
  data: WeekRecapData;
  ledger: PayoutLedger;
  /** Resolved names for the high scorer's top starters — see findWeekTopStarters. */
  playerNames: Record<string, string>;
  bowlResultLine: string;
  honorableResultLine: string;
  upcomingBowlLines: string[];
  upcomingHonorableLines: string[];
  details?: RecapDetails;
  /** Which sections are checked in on screen — carried through so regenerating the mechanical parts after a pick save never resets a section the commish already unchecked. */
  include?: Partial<Record<RecapSectionKey, boolean>>;
  /** Which sections it has, in order — the league's own layout (see RecapModel.layout); the house style's when absent. */
  layout?: RecapSectionKey[];
}): RecapModel {
  const week = data.week;
  const summary = summarizeWeek(ledger, week);

  let highScorer: string;
  if (summary?.highScorer) {
    const hs = summary.highScorer;
    const leaders = findWeekTopStarters(hs.rosterId, data.games, 3);
    const leaderNames = leaders.map((l) => playerNames[l.playerId] ?? "[player]");
    highScorer = `${SECTION_EMOJI.highScorer} ${hs.name} outperformed the league this week! He scored a whopping ${formatPoints(hs.points)}! The team was led by ${joinLeaderNames(leaderNames)}! Congrats to ${hs.name}!`;
  } else {
    highScorer =
      `${SECTION_EMOJI.highScorer} [highest scoring team] outperformed the league this week! He scored a whopping [points of the highest scoring team]! The team was led by [player], [player] and [player]! Congrats to [highest scoring team]!`;
  }

  const winners: string[] = [];
  if (summary && summary.winners.length > 0) {
    for (const w of summary.winners) {
      const isHigh = summary.highScorer?.rosterId === w.rosterId;
      winners.push(`${isHigh ? "🔹" : "▫️"}${w.name}`);
    }
  } else {
    winners.push(
      "🔹[highest scoring team]",
      "▫️[2nd highest scoring winning team]",
      "▫️[3rd highest scoring winning team]",
      "▫️[4th highest scoring winning team]",
      "▫️[5th highest scoring winning team]"
    );
  }

  const lastWeek: string[] = [];
  if (summary) {
    for (const row of summary.scoreboard) {
      lastWeek.push(row.name, `${formatPoints(row.points)} ${row.won ? "✅" : "❌"}`);
    }
  } else {
    lastWeek.push("[team 1]", "[team 1 points] [✅ for a win, ❌ for a loss]");
  }

  const standingsRows = standingsThroughWeek(ledger, week);
  const standings =
    standingsRows.length > 0
      ? standingsRows.map((row) => `$${row.amount} ${row.name}`)
      : ["[most profitable team profit so far] [most profitable team name]"];

  const records = [...data.standingsAfter]
    .sort((a, b) => a.rank - b.rank)
    .map((row) => `${row.teamName} ${row.wins}-${row.losses}${row.ties ? `-${row.ties}` : ""}`);

  return {
    title: `🚨📋 Week ${week} Recap`,
    aiRecap: "",
    aiRecapDetail: "",
    bowlResult: bowlResultLine,
    bowlDetail: details.bowlResult,
    honorableResult: honorableResultLine,
    honorableDetail: details.honorableResult,
    highScorer,
    highScorerDetail: details.highScorer,
    winners: winners.join("\n"),
    winnersDetail: "",
    lastWeek: lastWeek.join("\n"),
    lastWeekDetail: "",
    standings: standings.join("\n"),
    standingsDetail: "",
    records: records.join("\n"),
    recordsDetail: "",
    upcomingWeek: week + 1,
    upcomingBowlLines: upcomingBowlLines.join("\n"),
    upcomingBowlDetail: details.upcomingBowl,
    upcomingHonorableLines: upcomingHonorableLines.join("\n"),
    upcomingHonorableDetail: details.upcomingHonorable,
    extra: buildExtraSections(data),
    layout,
    include,
    detailShown: {},
  };
}

/** Flattens a weekly recap model into the exact text that gets saved/copied/posted. */
export function formatCommishRecap(args: Parameters<typeof buildWeeklyRecapModel>[0]): string {
  return joinRecapModel(buildWeeklyRecapModel(args));
}

/**
 * The same house-style shape as buildWeeklyRecapModel, for the Preseason
 * write-up — there's no season data yet, so every section but the "UPCOMING
 * WEEK 1" preview is a fixed placeholder. Lets the commish set up Week 1's
 * marquee matchup during the offseason, which then resolves into a real
 * result once Week 1 is played.
 */
export function buildPreseasonRecapModel({
  leagueName,
  season,
  upcomingBowlLines,
  upcomingHonorableLines,
  details = DEFAULT_DETAILS,
  include = {},
  layout,
}: {
  leagueName: string;
  season: string;
  upcomingBowlLines: string[];
  upcomingHonorableLines: string[];
  details?: RecapDetails;
  include?: Partial<Record<RecapSectionKey, boolean>>;
  layout?: RecapSectionKey[];
}): RecapModel {
  return {
    title: `🚨📋 ${leagueName} — ${season} Preseason`,
    aiRecap: "",
    aiRecapDetail: "",
    bowlResult: `${SECTION_EMOJI.bowl} [team] won the [bowl game name]! Congrats to [team]!`,
    bowlDetail: details.bowlResult,
    honorableResult: `${SECTION_EMOJI.bowl} [team] won the [bowl game name]! Congrats to [team]!`,
    honorableDetail: details.honorableResult,
    highScorer:
      `${SECTION_EMOJI.highScorer} [highest scoring team] outperformed the league this week! He scored a whopping [points of the highest scoring team]! The team was led by [player], [player] and [player]! Congrats to [highest scoring team]!`,
    highScorerDetail: details.highScorer,
    winners: [
      "🔹[highest scoring team]",
      "▫️[2nd highest scoring winning team]",
      "▫️[3rd highest scoring winning team]",
      "▫️[4th highest scoring winning team]",
      "▫️[5th highest scoring winning team]",
    ].join("\n"),
    winnersDetail: "",
    lastWeek: ["[team 1]", "[team 1 points] [✅ for a win, ❌ for a loss]"].join("\n"),
    lastWeekDetail: "",
    standings: "[most profitable team profit so far] [most profitable team name]",
    standingsDetail: "",
    records: "[team] [wins]-[losses]",
    recordsDetail: "",
    upcomingWeek: 1,
    upcomingBowlLines: upcomingBowlLines.join("\n"),
    upcomingBowlDetail: details.upcomingBowl,
    upcomingHonorableLines: upcomingHonorableLines.join("\n"),
    upcomingHonorableDetail: details.upcomingHonorable,
    extra: PRESEASON_EXTRAS,
    layout,
    include,
    detailShown: {},
  };
}

/** Flattens a preseason recap model into the exact text that gets saved/copied/posted. */
export function formatPreseasonTemplate(args: Parameters<typeof buildPreseasonRecapModel>[0]): string {
  return joinRecapModel(buildPreseasonRecapModel(args));
}

/** Generic recap for leagues without a commissioner profile configured. */
export function formatRecapMarkdown(data: WeekRecapData): string {
  const lines: string[] = [];
  lines.push(`# ${data.league.name} — Week ${data.week} Recap`);
  lines.push("");

  lines.push("## Matchups");
  for (const game of data.games) {
    if (game.teams.length === 2) {
      const [a, b] = [...game.teams].sort((x, y) => y.points - x.points);
      lines.push(
        `- **${a.teamName}** ${formatPoints(a.points)} def. **${b.teamName}** ${formatPoints(b.points)}`
      );
    } else if (game.teams.length === 1) {
      lines.push(
        `- **${game.teams[0].teamName}** had the bye (${formatPoints(game.teams[0].points)} pts)`
      );
    }
  }
  lines.push("");

  lines.push("## Highlights");
  if (data.topScorer)
    lines.push(
      `- Top score: **${data.topScorer.teamName}** — ${formatPoints(data.topScorer.points)} pts`
    );
  if (data.lowScorer)
    lines.push(
      `- Lowest score: **${data.lowScorer.teamName}** — ${formatPoints(data.lowScorer.points)} pts`
    );
  if (data.closestGame) {
    lines.push(
      `- Nail-biter: **${data.closestGame.a}** vs **${data.closestGame.b}** — decided by ${formatPoints(data.closestGame.margin)} pts`
    );
  }
  if (data.biggestBlowout) {
    lines.push(
      `- Blowout of the week: **${data.biggestBlowout.winner}** over **${data.biggestBlowout.loser}** by ${formatPoints(data.biggestBlowout.margin)} pts`
    );
  }
  lines.push(`- League average score: ${formatPoints(data.leagueAverage)} pts`);
  lines.push("");

  lines.push("## Standings");
  for (const row of data.standingsAfter) {
    const before = data.standingsBefore.find((b) => b.rosterId === row.rosterId);
    const movement =
      before && before.rank !== row.rank
        ? ` (${before.rank > row.rank ? "up" : "down"} from ${ordinal(before.rank)})`
        : "";
    lines.push(
      `${row.rank}. **${row.teamName}** — ${row.wins}-${row.losses}${row.ties ? `-${row.ties}` : ""}, ${formatPoints(row.pointsFor)} pts${movement}`
    );
  }
  lines.push("");

  if (data.transactionSummaries.length > 0) {
    lines.push("## Waiver Wire & Trades");
    for (const summary of data.transactionSummaries) {
      lines.push(`- ${summary}`);
    }
    lines.push("");
  }

  return lines.join("\n");
}

export { RECAP_HEADERS, WHO_WILL_PREVAIL, GOOD_LUCK_TO_ALL } from "./recap-model";
export type { RecapModel } from "./recap-model";
