import Link from "next/link";
import { rankTone } from "@/lib/format";
import { PointsRanks, Streak, TeamStanding } from "@/lib/league-data";

export type { TeamStanding };

/**
 * The marks around a team's name and score — standings rank, streak, PF/PA
 * ranks — in their usual colors on the page, or in the --on-tag-* set when
 * they sit on a map-tag plate (a highlighted block), which flips light and
 * dark between themes.
 */
// Good, middling and bad marks — the middling one the app's "middle" yellow (see --tone-mid), apart from the cyan of a
// team's standing by its name (STANDING_CLASS).
const TONE_CLASS = { good: "text-status-good", mid: "text-[var(--tone-mid)]", bad: "text-status-critical" } as const;
const ON_TAG_TONE_CLASS = {
  good: "text-[var(--on-tag-good)]",
  mid: "text-[var(--on-tag-tone-mid)]",
  bad: "text-[var(--on-tag-bad)]",
} as const;
/** A team's place in the standings, by its name: the accent cyan, on the page and on a plate. */
const STANDING_CLASS = { page: "text-accent", tag: "text-[var(--on-tag-accent)]" } as const;
const toneClass = (onTag: boolean) => (onTag ? ON_TAG_TONE_CLASS : TONE_CLASS);
/** Secondary text (records, PF/PA labels): bold, a step down from the name — secondary ink on the page, the plate's ink dimmed on a plate. */
const mutedClass = (onTag: boolean) => (onTag ? "font-semibold text-[var(--map-tag-ink)] opacity-80" : "font-semibold text-ink-secondary");

/** A green up-triangle for a winning streak, red down-triangle for a losing one, then its length — `large`, as big as a score. */
export function StreakBadge({
  streak,
  onTag = false,
  large = false,
  sizeClass,
}: {
  streak?: Streak | null;
  onTag?: boolean;
  large?: boolean;
  /** Its text size, in place of the usual. */
  sizeClass?: string;
}) {
  if (!streak) return null;
  const winning = streak.result === "W";
  return (
    <span
      className={`flex shrink-0 items-baseline gap-0.5 font-bold tabular-nums ${sizeClass ?? (large ? "text-[0.9375rem] sm:text-lg" : "text-xs")} ${toneClass(onTag)[winning ? "good" : "bad"]}`}
      title={`${streak.length}-game ${winning ? "winning" : "losing"} streak`}
    >
      {/* Sized to the text, its middle at the middle of the number's digits (the app font's stand 0.64em tall) — at any size. */}
      <svg viewBox="0 0 10 10" className="relative bottom-[0.045em] h-[0.55em] w-[0.55em] shrink-0" aria-hidden>
        <path d={winning ? "M5 1 9.5 9h-9z" : "M5 9 .5 1h9z"} fill="currentColor" />
      </svg>
      {streak.length}
    </span>
  );
}

/** Your own team's name, styled like the map's game tags: solid contrasting fill and ink, bold. */
export const MY_TEAM_NAME_CLASS = "bg-[var(--map-tag)] px-[0.35em] font-bold text-[var(--map-tag-ink)]";
const OTHER_TEAM_NAME_CLASS = "font-medium text-ink-primary";

/**
 * A team's line: its place in the standings, its name, its record in
 * parentheses, then its streak just right of the record — one line, where
 * only the name ever truncates. With `stackOnPhone`, phones give the name a
 * line to itself (still truncating if it's longer than its half) and put the
 * rank, record and streak underneath.
 */
export function TeamNameLabel({
  name,
  standing,
  align,
  mine = false,
  href,
  onTag = false,
  stackOnPhone = false,
}: {
  name: string;
  standing: TeamStanding;
  align: "left" | "right";
  /** Your own team, marked out like a map tag. */
  mine?: boolean;
  /** Where the name links to, when it isn't already inside a link. */
  href?: string;
  /** Sitting on a map-tag plate: the plate's ink, and marks colored to read on it. */
  onTag?: boolean;
  stackOnPhone?: boolean;
}) {
  const { rank, record, streak } = standing;
  const nameStyle = onTag ? "font-bold" : mine ? MY_TEAM_NAME_CLASS : OTHER_TEAM_NAME_CLASS;
  const nameEl = (className: string) =>
    href ? (
      <Link href={href} className={`${className} ${nameStyle} hover:underline`}>
        {name}
      </Link>
    ) : (
      <span className={`${className} ${nameStyle}`}>{name}</span>
    );
  const rankEl = rank != null ? <span className={`shrink-0 text-xs font-bold tabular-nums ${onTag ? STANDING_CLASS.tag : STANDING_CLASS.page}`}>{rank}</span> : null;
  const recordEl = record ? (
    <span className={`shrink-0 text-xs tabular-nums ${mutedClass(onTag)}`}>
      <RecordText wins={record.wins} losses={record.losses} ties={record.ties} parens />
    </span>
  ) : null;
  const justify = align === "right" ? "justify-end" : "";

  const oneLine = (
    <div className={`min-w-0 items-baseline gap-1.5 ${justify} ${stackOnPhone ? "hidden sm:flex" : "flex"}`}>
      {rankEl}
      {nameEl("min-w-0 truncate text-sm")}
      {recordEl}
      <StreakBadge streak={streak} onTag={onTag} />
    </div>
  );
  if (!stackOnPhone) return oneLine;
  return (
    <>
      <div className={`flex min-w-0 flex-col gap-0.5 sm:hidden ${align === "right" ? "items-end text-right" : ""}`}>
        {nameEl("max-w-full truncate text-sm leading-tight")}
        <div className={`flex items-baseline gap-1.5 ${justify}`}>
          {rankEl}
          {recordEl}
          <StreakBadge streak={streak} onTag={onTag} />
        </div>
      </div>
      {oneLine}
    </>
  );
}

/**
 * A record ("8-5", "10-3", "6-6-1") set so its dash always falls at the same place: the wins right-aligned in room
 * for two digits, the losses (and any ties) after it, left-aligned in room for two — in the text's own size, so a
 * column of them lines up at any size. `parens` wraps it ("(8-5)"), the closing one right after the losses.
 */
export function RecordText({ wins, losses, ties, parens = false }: { wins: number; losses: number; ties: number; parens?: boolean }) {
  return (
    <span className="inline-flex whitespace-nowrap tabular-nums">
      {parens ? "(" : null}
      {/* (In parentheses, tight to them: no room held for a second digit.) */}
      <span className={`inline-block text-right ${parens ? "" : "min-w-[2ch]"}`}>{wins}</span>-
      <span className={`inline-block text-left ${parens ? "" : "min-w-[2ch]"}`}>
        {losses}
        {ties > 0 ? `-${ties}` : null}
      </span>
      {parens ? ")" : null}
    </span>
  );
}

// Between a label and its number (PF 6): a hair tighter than a space
// below desktop width, where a matchup header's score line has no room to spare
// (on a tablet it shares the row with the matchups list).
const LABEL_GAP = "ml-0.5 lg:ml-1";

/**
 * Where a team's points for and points against rank in the league, PF then
 * PA side by side, each rank colored by how good it is (see rankTone). Sits
 * tight to the outside edge of the team's half; the score sits innermost.
 * With `only`, just the one of them.
 */
export function PointsRankBadges({
  pointsRanks,
  leagueSize,
  onTag = false,
  only,
  sizeClass = "text-[0.625rem] lg:text-[0.6875rem]",
  rankClass,
  fixed = false,
}: {
  pointsRanks?: PointsRanks;
  leagueSize: number;
  onTag?: boolean;
  only?: "for" | "against";
  /** Its text size, in place of the usual. */
  sizeClass?: string;
  /** Each rank in this color, in place of its tone. */
  rankClass?: string;
  /** Each rank in room for two digits, so it's as wide whatever the ranks are (and what's beside it lines up). */
  fixed?: boolean;
}) {
  const width = fixed ? "inline-block min-w-[2ch]" : "";
  if (!pointsRanks) return null;
  const toned = toneClass(onTag);
  const tones = rankClass ? { good: rankClass, bad: rankClass, mid: rankClass } : toned;
  return (
    <span className={`flex items-baseline gap-1 whitespace-nowrap font-normal lg:gap-2 ${sizeClass}`}>
      {only === "against" ? null : <span title="Points for — rank in the league (1st = most)">
        <span className={mutedClass(onTag)}>PF</span>
        <span className={`${LABEL_GAP} ${width} font-bold tabular-nums ${tones[rankTone(pointsRanks.pointsFor, leagueSize)]}`}>{pointsRanks.pointsFor}</span>
      </span>}
      {only === "for" ? null : <span title="Points against — rank in the league (1st = most scored against)">
        <span className={mutedClass(onTag)}>PA</span>
        <span className={`${LABEL_GAP} ${width} font-bold tabular-nums ${tones[rankTone(pointsRanks.pointsAgainst, leagueSize, true)]}`}>
          {pointsRanks.pointsAgainst}
        </span>
      </span>}
    </span>
  );
}

/**
 * A team's all-time head-to-head record against this week's opponent,
 * across every linked season — green when it's ahead, red when behind.
 * Just the record, "7-4" ("0-0" when they've never met) — no label; its size
 * (`className`) small unless given.
 */
export function HeadToHeadBadge({
  wins,
  losses,
  onTag = false,
  className = "text-[0.625rem] lg:text-[0.6875rem]",
}: {
  wins: number;
  losses: number;
  onTag?: boolean;
  className?: string;
}) {
  const tone = wins > losses ? "good" : wins < losses ? "bad" : null;
  return (
    <span
      className={`whitespace-nowrap font-bold tabular-nums ${tone ? toneClass(onTag)[tone] : mutedClass(onTag)} ${className}`}
      title="All-time head-to-head record against this opponent, every season of the league"
    >
      {wins}-{losses}
    </span>
  );
}

