// Draws the recap as a single shareable poster, iOS-card style — soft
// shadows and big rounded corners instead of hard borders. The header is
// always the write-up's own first line (never an invented one), and every
// list section is headed by the write-up's own literal header line
// (RECAP_HEADERS) where one exists in the real text. Bowl of the Week and
// Honorable Mention render as poster cards — the bowl/cup name in a
// "college sports" display font, team logos with centered names beneath
// them, a green "W"/red "L" badge on the inside of each decided matchup's
// logos (the not-yet-played upcoming matchup gets no badge — nobody's won
// yet) — and always render, even before there's a real pick to show,
// falling back to bracketed placeholders so the graphic can be previewed at
// any point in the week. High Scorer shows the top-3-scoring teams' logos
// (3rd/2nd/1st left to right) plus the winning team's top 3 players'
// headshots in a triangle, Winners lists usernames with how much they won
// by instead of a bar, Updated Standings stacks bills instead of bars, and
// Last Week's Results is a name/score/W-L table with a faint score bar
// behind each row. Renders to the clipboard as an image (see RecapEditor's
// "Copy graphic" button). Pure canvas 2D drawing, no DOM/layout dependency
// beyond the canvas itself, and not theme-reactive — this is a fixed-look
// card, not a live page.

import {
  RecapModel,
  RecapSectionKey,
  isExtraSection,
  isSectionIncluded,
  isUpcomingSection,
  recapLayout,
  upcomingWeekLabel,
  matchupNumber,
  matchupTitle,
  MoreMatchup,
  sectionTitle,
} from "./recap-model";
import { ordinal, rankTone } from "./format";
import { advancing, BracketGame, BracketSpot, PlayoffBracket } from "./playoff-bracket";

const WIDTH = 1080;
const PADDING = 56;
const CONTENT_WIDTH = WIDTH - PADDING * 2;

const CARD_RADIUS = 24;
const CARD_PAD_X = 26;
const CARD_PAD_Y = 24;
const CARD_GAP = 18;
// The brackets drawn at this many times the editor's sizes (see recap-neon.css's rn-bracket rules).
const BRACKET_SCALE = 1.6;
// An upcoming matchup's stack of a team's PF and PA on its outside: as wide as it gets, each row's height (its label
// and rank over its points), and the whole stack's.
const POINTS_STACK_W = 120;
const POINTS_ROW_H = 56;
const POINTS_STACK_H = POINTS_ROW_H * 2 - 10;

// The commish's neon palette — used as smooth gradients wherever the old
// theme had a flat orange fill, never as abruptly alternating solid blocks.
const NEON = {
  pink: "#ff2e9a",
  blue: "#22d3ee",
  green: "#39ff8e",
};

const COLOR = {
  bgTop: "#181410",
  bgBottom: "#0a0908",
  card: "rgba(255, 255, 255, 0.055)",
  bar: "rgba(255, 255, 255, 0.14)",
  primary: "#ffffff",
  secondary: "#c9c7bc",
  muted: "#87857c",
  // A single representative neon (pink) for small text/labels, where a
  // gradient fill isn't practical — larger filled areas use neonGradient.
  accent: NEON.pink,
  accentInk: "#170a10",
  hairline: "rgba(255, 255, 255, 0.12)",
  win: "#22c55e",
  loss: "#ef4444",
};

const SYSTEM_STACK = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
// The type the graphic's set in — the system's, or (the app's theme) the page's own; set for each graphic by its theme.
let FONT_STACK = SYSTEM_STACK;
// An avatar with no picture: its tile and its initials.
let AVATAR_TILE = "#2c261c";
let AVATAR_INK = "rgba(255, 255, 255, 0.85)";
// The badge's lettering, on its gradient.
let BADGE_INK = "#ffffff";
// A rank in the middle of the league's (see rankTone): the app's "middle" yellow (its --status-warning), in every look.
const MID_TONE = "#fab219";

/** A look for the exported graphic (see RECAP_THEMES): its three accent hues (blended as gradients), its colors, and its type. */
export interface RecapTheme {
  id: string;
  name: string;
  neon: typeof NEON;
  color: typeof COLOR;
  avatarTile: string;
  avatarInk: string;
  badgeInk: string;
  /** Set in the system's type, or the app's own (its page's font). */
  font: "system" | "app";
  /** Light: dark ink on a light ground (the medals darker to read on it). */
  light?: boolean;
}

const NEON_THEME: RecapTheme = {
  id: "neon",
  name: "Neon",
  neon: { ...NEON },
  color: { ...COLOR },
  avatarTile: "#2c261c",
  avatarInk: "rgba(255, 255, 255, 0.85)",
  badgeInk: "#ffffff",
  font: "system",
};

/** Every look the graphic can take: the app's own first (the default), then the original neon, then the rest. */
export const RECAP_THEMES: RecapTheme[] = [
  {
    id: "app",
    name: "Commi$h",
    neon: { pink: "#ffffff", blue: "#b8b8b8", green: "#6e6e6e" },
    color: {
      bgTop: "#141414",
      bgBottom: "#050505",
      card: "rgba(255, 255, 255, 0.05)",
      bar: "rgba(255, 255, 255, 0.16)",
      primary: "#ffffff",
      secondary: "#c4c4c4",
      muted: "#858585",
      accent: "#ffffff",
      accentInk: "#0a0a0a",
      hairline: "rgba(255, 255, 255, 0.14)",
      win: "#22c55e",
      loss: "#ef4444",
    },
    avatarTile: "#262626",
    avatarInk: "rgba(255, 255, 255, 0.85)",
    badgeInk: "#0a0a0a",
    font: "app",
  },
  NEON_THEME,
  {
    id: "gridiron",
    name: "Gridiron",
    neon: { pink: "#ffd21f", blue: "#ffffff", green: "#7fdc8f" },
    color: {
      bgTop: "#123a20",
      bgBottom: "#06170c",
      card: "rgba(255, 255, 255, 0.07)",
      bar: "rgba(255, 255, 255, 0.18)",
      primary: "#ffffff",
      secondary: "#d4e6d6",
      muted: "#8fb397",
      accent: "#ffd21f",
      accentInk: "#132a05",
      hairline: "rgba(255, 255, 255, 0.16)",
      win: "#7fdc8f",
      loss: "#ff6b5e",
    },
    avatarTile: "#1d4a2b",
    avatarInk: "rgba(255, 255, 255, 0.85)",
    badgeInk: "#132a05",
    font: "system",
  },
  {
    id: "midnight",
    name: "Midnight",
    neon: { pink: "#f5c542", blue: "#5ab0ff", green: "#b9d4ff" },
    color: {
      bgTop: "#121c3d",
      bgBottom: "#050914",
      card: "rgba(255, 255, 255, 0.06)",
      bar: "rgba(255, 255, 255, 0.15)",
      primary: "#ffffff",
      secondary: "#c3cde6",
      muted: "#7f8bab",
      accent: "#f5c542",
      accentInk: "#1a1405",
      hairline: "rgba(255, 255, 255, 0.13)",
      win: "#4ade80",
      loss: "#f87171",
    },
    avatarTile: "#1d2a52",
    avatarInk: "rgba(255, 255, 255, 0.85)",
    badgeInk: "#1a1405",
    font: "system",
  },
  {
    id: "sunset",
    name: "Sunset",
    neon: { pink: "#ff6a3d", blue: "#ff3d7f", green: "#ffc24b" },
    color: {
      bgTop: "#2b1233",
      bgBottom: "#0e0511",
      card: "rgba(255, 255, 255, 0.06)",
      bar: "rgba(255, 255, 255, 0.15)",
      primary: "#ffffff",
      secondary: "#e7cfe0",
      muted: "#a2869a",
      accent: "#ff6a3d",
      accentInk: "#1f0802",
      hairline: "rgba(255, 255, 255, 0.13)",
      win: "#4ade80",
      loss: "#ff5c6c",
    },
    avatarTile: "#3e1d47",
    avatarInk: "rgba(255, 255, 255, 0.85)",
    badgeInk: "#1f0802",
    font: "system",
  },
  {
    id: "paper",
    name: "Paper",
    neon: { pink: "#1d3f8f", blue: "#c8102e", green: "#1d3f8f" },
    color: {
      bgTop: "#faf7ef",
      bgBottom: "#ece6d6",
      card: "rgba(0, 0, 0, 0.045)",
      bar: "rgba(0, 0, 0, 0.12)",
      primary: "#141414",
      secondary: "#3d3d3d",
      muted: "#777064",
      accent: "#c8102e",
      accentInk: "#ffffff",
      hairline: "rgba(0, 0, 0, 0.14)",
      win: "#15803d",
      loss: "#c8102e",
    },
    avatarTile: "#d8d0bd",
    avatarInk: "rgba(0, 0, 0, 0.7)",
    badgeInk: "#ffffff",
    font: "system",
    light: true,
  },
];
export const DEFAULT_RECAP_THEME = "app";

/** Sets the graphic about to be drawn in theme `id` (the default, if there's no such one). */
function applyTheme(id: string | undefined): RecapTheme {
  const theme = RECAP_THEMES.find((t) => t.id === id) ?? RECAP_THEMES.find((t) => t.id === DEFAULT_RECAP_THEME)!;
  Object.assign(NEON, theme.neon);
  Object.assign(COLOR, theme.color);
  AVATAR_TILE = theme.avatarTile;
  // The medals darker on a light theme.
  Object.assign(RANK_METAL, theme.light ? DARK_METAL : LIGHT_METAL);
  AVATAR_INK = theme.avatarInk;
  BADGE_INK = theme.badgeInk;
  FONT_STACK =
    theme.font === "app" && typeof document !== "undefined" ? getComputedStyle(document.body).fontFamily || SYSTEM_STACK : SYSTEM_STACK;
  return theme;
}

/** Export theme `id` (the default, if there's no such one) and the type it's set in — for other graphics drawn in the
 * same looks (see trade-graphic.ts), without touching this one's. */
export function exportTheme(id: string | undefined): { theme: RecapTheme; font: string } {
  const theme = RECAP_THEMES.find((t) => t.id === id) ?? RECAP_THEMES.find((t) => t.id === DEFAULT_RECAP_THEME)!;
  const font = theme.font === "app" && typeof document !== "undefined" ? getComputedStyle(document.body).fontFamily || SYSTEM_STACK : SYSTEM_STACK;
  return { theme, font };
}

export interface MatchupTeam {
  name: string;
  avatarUrl: string | null;
}

/** A decided head-to-head result (Bowl of the Week / Honorable Mention) — has a winner, so the poster card can style one bright and the other dimmed. */
export interface DecidedMatchup {
  bowlName: string;
  winner: MatchupTeam;
  loser: MatchupTeam;
}

/** A team's points for and against so far, and where each ranks in the league (1st = the most: for PF the best, for
 * PA the worst) out of `leagueSize`. */
export interface TeamPointsStats {
  pointsFor: string;
  pointsForRank: number;
  pointsAgainst: string;
  pointsAgainstRank: number;
  leagueSize: number;
}

/** The upcoming marquee matchup — picked, not yet played, so both teams render the same way — and each team's points
 * and their ranks, stacked on its outside, where there are any yet. */
export interface PreviewMatchup {
  bowlName: string;
  teamA: MatchupTeam;
  teamB: MatchupTeam;
  statsA?: TeamPointsStats | null;
  statsB?: TeamPointsStats | null;
  /** Their all-time record against each other, team A's first. */
  record?: { wins: number; losses: number } | null;
}

/** The High Scorer section's live data: the week's top-3-scoring teams and the winning team's top 3 individual players. */
export interface HighScorerGraphicData {
  team: MatchupTeam;
  points: string;
  /** 2nd and 3rd place, in that order (0-2 entries). */
  runnersUp: { team: MatchupTeam; points: string }[];
  /** Up to 3, highest-scoring first. */
  topPlayers: { name: string; points: string; photoUrl: string | null }[];
  /** An auto-generated summary sentence (e.g. "X put up the week's highest score."), computed live from the same data as the podium above it — not the write-up's own possibly-stale saved text — and rendered beneath it in the same bright bold white as Detail text. */
  sentence: string;
  /** The write-up's own freeform commentary for this section, rendered bright white and bold beneath the sentence — same treatment. */
  detail: string;
}

/** One row of the Winners section — a username and how much they won their matchup by, not a team name or a bar. */
export interface WinnerGraphicRow {
  name: string;
  avatarUrl: string | null;
  /** e.g. "$30" — how much they won this week, shown above their logo. Blank when there's no payout to show yet. */
  amountLabel: string;
  /** e.g. "+12.34" — blank when there's no real matchup to diff against yet. */
  marginLabel: string;
  highlight: boolean;
}

/** One row of the Updated Standings section — a username's running total, stacked as bills rather than a bar. */
export interface StandingsGraphicRow {
  name: string;
  avatarUrl: string | null;
  amount: number;
  amountLabel: string;
}

/** One row of the Season Standings section — a team's logo and name on the left, their win-loss record tight to the right edge. */
export interface RecordsGraphicRow {
  name: string;
  avatarUrl: string | null;
  /** e.g. "8-2" or "8-2-1" when the league allows ties. */
  record: string;
}

/** The sections that draw a bracket. */
export type BracketSectionKey = "playoffs" | "midBracket" | "losersBracket";
const BRACKET_SECTIONS: readonly string[] = ["playoffs", "midBracket", "losersBracket"];

export interface RecapGraphicExtras {
  /** Its look (see RECAP_THEMES) — the default's, if none. */
  theme?: string;
  bowl?: DecidedMatchup | null;
  honorable?: DecidedMatchup | null;
  upcoming?: PreviewMatchup | null;
  upcomingHonorable?: PreviewMatchup | null;
  /** The Matchups of the Week past the second, by number (3 on): how each turned out, and next week's. */
  more?: Record<number, DecidedMatchup | null>;
  morePreviews?: Record<number, PreviewMatchup | null>;
  highScorer?: HighScorerGraphicData | null;
  winners?: WinnerGraphicRow[] | null;
  /** Live per-team rows for Last Week Results, by team name (not the ledger's real-person manager name, which is what the flattened text's own Last Week block uses). Null falls back to parsing that flattened text. */
  lastWeek?: { name: string; pointsLabel: string; points: number; won: boolean; resolved: boolean }[] | null;
  standings?: StandingsGraphicRow[] | null;
  /** Live per-team season records for the Season Standings section, ranked best to worst. Null falls back to parsing the flattened text. */
  records?: RecordsGraphicRow[] | null;
  /** Every team's logo, keyed by the exact display name used in the write-up text — how sections without their own structured data above (an older/plain recap) find a team's logo, since the underlying text only ever has names. */
  avatarByName?: Record<string, string | null>;
  /** CSS font-family for the "college sports" display font (see fonts.ts) — falls back to the body font stack if omitted or it fails to load in time. */
  displayFontFamily?: string;
  /** The bracket sections' brackets (winners, mid and losers — see league-data's WeekRecapData), drawn as the editor shows them. */
  brackets?: Partial<Record<BracketSectionKey, PlayoffBracket | null>>;
  /** Every team's logo by roster, for the brackets' teams. */
  teamAvatars?: Record<number, string | null>;
  /** Which sections to draw — same shape and meaning as `RecapModel.include` (see recap-model.ts), normally passed straight through from it so the graphic always matches what's checked on screen. */
  include?: Partial<Record<RecapSectionKey, boolean>>;
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    if (paragraph.trim() === "") {
      lines.push("");
      continue;
    }
    let current = "";
    for (const word of paragraph.split(" ")) {
      const attempt = current ? `${current} ${word}` : word;
      if (current && ctx.measureText(attempt).width > maxWidth) {
        lines.push(current);
        current = word;
      } else {
        current = attempt;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

/** Shortens `text` to fit `maxWidth` under the ctx's currently-set font, with a trailing ellipsis — for name labels next to a fixed-width bar. */
function truncateToWidth(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxWidth) t = t.slice(0, -1);
  return `${t}…`;
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** #rrggbb -> rgba(...) at the given alpha — every neon fill goes through this so opacity stays consistent whichever of the 3 hues is in play. */
function hexToRgba(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** The pink → blue → green house gradient, scoped to whatever box it's filling — never a hard cut between hues, always this same smooth 3-stop blend. */
function neonGradient(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, alpha = 1): CanvasGradient {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, hexToRgba(NEON.pink, alpha));
  g.addColorStop(0.5, hexToRgba(NEON.blue, alpha));
  g.addColorStop(1, hexToRgba(NEON.green, alpha));
  return g;
}

/** A soft-shadowed rounded surface — the iOS "card" look — instead of a hard-stroked border. The shadow is scoped to just this fill via save/restore so it never bleeds onto whatever's drawn next. */
function paintCardSurface(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient) {
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.4)";
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 10;
  roundRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
}

/** A bracket placeholder (e.g. "[Team 1]", "[highest scoring team]") has nothing sensible to take an initial from. */
function initialsFor(name: string): string {
  const trimmed = name.trim();
  if (!trimmed || trimmed.startsWith("[")) return "?";
  return trimmed.charAt(0).toUpperCase();
}

function lookupAvatar(avatarByName: Record<string, string | null> | undefined, name: string): string | null {
  return avatarByName?.[name] ?? null;
}

/** A circular logo, or an initials badge when there's no avatar or it failed to load — optionally with a big "W"/"L" badge on the inside, bottom-right. */
function drawAvatarCircle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  img: HTMLImageElement | null,
  name: string,
  opts: { ring?: boolean; alpha?: number } = {}
) {
  ctx.save();
  ctx.globalAlpha = opts.alpha ?? 1;
  if (opts.ring) {
    // A stroked ring (not a filled disk) held a few px off the logo — the
    // gap is simply never painted, so it just shows whatever's already
    // there (the card's own background), rather than relying on a
    // transparency trick that different viewers/paste targets can render
    // differently (some show real alpha as white).
    const gap = 3;
    const thickness = 7;
    const ringRadius = r + gap + thickness / 2;
    ctx.beginPath();
    ctx.arc(cx, cy, ringRadius, 0, Math.PI * 2);
    ctx.lineWidth = thickness;
    ctx.strokeStyle = neonGradient(ctx, cx - ringRadius, cy - ringRadius, cx + ringRadius, cy + ringRadius);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (img) {
    // Crop to a centered square first (like CSS object-fit: cover) instead
    // of stretching the whole source into the circle — player headshots in
    // particular are taller than they are wide, and drawing the full frame
    // into a square squeezed them horizontally, distorting every face.
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    if (iw > 0 && ih > 0) {
      const side = Math.min(iw, ih);
      ctx.drawImage(img, (iw - side) / 2, (ih - side) / 2, side, side, cx - r, cy - r, r * 2, r * 2);
    } else {
      ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2);
    }
  } else {
    ctx.fillStyle = AVATAR_TILE;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    ctx.fillStyle = AVATAR_INK;
    ctx.font = `800 ${Math.round(r)}px ${FONT_STACK}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(initialsFor(name), cx, cy + 1);
  }
  ctx.restore();
}

interface TextOpts {
  size: number;
  color: string | CanvasGradient;
  weight?: string;
  style?: string;
  lineHeight?: number;
  align?: "left" | "center";
  family?: string;
}

/** Wraps and, when `paint` is true, actually draws one block of text — always returning the height it took up, so the measure pass and the paint pass can never disagree about where the next thing goes. */
function drawText(
  ctx: CanvasRenderingContext2D,
  paint: boolean,
  x: number,
  y: number,
  maxWidth: number,
  text: string,
  opts: TextOpts
): number {
  if (!text) return 0;
  const { size, color, weight = "400", style = "normal", align = "left", family = FONT_STACK } = opts;
  const lineHeight = opts.lineHeight ?? size * 1.3;
  ctx.font = `${style} ${weight} ${size}px ${family}`;
  const lines = wrapText(ctx, text, maxWidth);
  if (paint) {
    ctx.fillStyle = color;
    ctx.textBaseline = "alphabetic";
    let cy = y;
    for (const line of lines) {
      // Centering by hand (measure the line, offset from x) rather than
      // ctx.textAlign="center" — team names sometimes end in emoji, and
      // this canvas's native center alignment measurably mispositions
      // strings containing them (the glyph renders off to one side of
      // where the reported width says its center should be).
      if (align === "center") {
        const lineWidth = ctx.measureText(line).width;
        ctx.textAlign = "left";
        ctx.fillText(line, x - lineWidth / 2, cy + size);
      } else {
        ctx.textAlign = align;
        ctx.fillText(line, x, cy + size);
      }
      cy += lineHeight;
    }
  }
  return lines.length * lineHeight;
}

/** "🔹Team A" / "▫️Team B" -> { name: "Team A", highlight: true }. Only used as a fallback for a recap with no structured winners data (an older/plain recap) — matchups.winners is preferred whenever it's present. */
function parseWinners(text: string): { name: string; highlight: boolean }[] {
  return text
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => ({ name: line.replace(/^(🔹|▫️)/, "").trim(), highlight: line.startsWith("🔹") }));
}

/**
 * "Team A\n142.40 ✅\nMarko\n118.90 ❌..." -> one row per team, keeping the
 * original points text verbatim rather than re-formatting the parsed
 * number. A pair that isn't a real score yet (still the bracketed
 * placeholder text, e.g. "[team 1 points] [✅ for a win, ❌ for a loss]")
 * still becomes a row — `resolved: false`, a "–" in place of the score —
 * so the table shows a placeholder instead of silently having nothing to
 * draw.
 */
function parseScoreboardRows(text: string): { name: string; points: number; pointsLabel: string; won: boolean; resolved: boolean }[] {
  const lines = text.split("\n").filter((line) => line.trim() !== "");
  const rows: { name: string; points: number; pointsLabel: string; won: boolean; resolved: boolean }[] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const name = lines[i];
    const match = lines[i + 1].match(/^([\d.,]+)\s*(✅|❌)?/);
    if (match) {
      rows.push({ name, points: parseFloat(match[1].replace(/,/g, "")), pointsLabel: match[1], won: match[2] === "✅", resolved: true });
    } else {
      rows.push({ name, points: 0, pointsLabel: "–", won: false, resolved: false });
    }
  }
  return rows;
}

/**
 * "$75 Team A\n$60 Team B..." -> one row per team, keeping the original dollar
 * text verbatim. Falls back to the whole line as an unresolved placeholder
 * row (amount 0, "–" label) when it isn't in that shape yet. Only used as a
 * fallback for a recap with no structured standings data.
 */
function parseStandingsRows(text: string): { name: string; amount: number; amountLabel: string }[] {
  const rows: { name: string; amount: number; amountLabel: string }[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    const match = line.match(/^\$(-?[\d.,]+)\s+(.+)$/);
    if (match) {
      rows.push({ name: match[2].trim(), amount: parseFloat(match[1].replace(/,/g, "")), amountLabel: `$${match[1]}` });
    } else {
      rows.push({ name: line.trim(), amount: 0, amountLabel: "–" });
    }
  }
  return rows;
}

interface GraphicContext {
  images: Map<string, HTMLImageElement>;
  displayFamily: string;
  avatarByName?: Record<string, string | null>;
  teamAvatars?: Record<number, string | null>;
}

interface TeamColumnOpts {
  alpha: number;
  nameColor: string;
  ring: boolean;
}

interface SectionTitle {
  emoji: string;
  label: string;
}

/** Gold / silver / bronze, each a light-metal-light sweep for a shiny highlight rather than a flat tint. */
const RANK_METAL: Record<1 | 2 | 3, [string, string, string]> = {
  1: ["#fff6d8", "#d4af37", "#fff6d8"],
  2: ["#f6f7f8", "#a7abb0", "#f6f7f8"],
  3: ["#f4c99a", "#a9653a", "#f4c99a"],
};
/** The same, darker — to read on a light theme's paper. */
const DARK_METAL: Record<1 | 2 | 3, [string, string, string]> = {
  1: ["#b8891a", "#7d5a08", "#b8891a"],
  2: ["#7d8288", "#4a4f55", "#7d8288"],
  3: ["#a9653a", "#6e3f1f", "#a9653a"],
};
const LIGHT_METAL = { ...RANK_METAL };

/** One vertical cursor shared by every section. Each card measures its own content once (regardless of `paint`) to size itself, then — only when actually painting — draws its background before its content, so nothing is ever painted over an unsized box. */
class Layout {
  y = PADDING;
  constructor(
    private ctx: CanvasRenderingContext2D,
    private paint: boolean,
    private gctx: GraphicContext,
    /** When given, records `this.y` right after every whole card/poster-card finishes — the Y coordinates a multi-image split (see drawRecapGraphicParts) is allowed to cut at, since a cut anywhere else would slice a section in half. Only meaningful on the measure pass; the paint pass doesn't need it. */
    private boundaries?: number[]
  ) {}

  private markBoundary() {
    this.boundaries?.push(this.y);
  }

  space(px: number) {
    this.y += px;
  }

  text(text: string, opts: TextOpts) {
    this.y += drawText(this.ctx, this.paint, PADDING, this.y, CONTENT_WIDTH, text, opts);
  }

  /** A standalone title between Updated Standings and the upcoming matchup posters — not inside a card, same display font as the bowl names but bigger. */
  upcomingTitle(text: string) {
    const cx = PADDING + CONTENT_WIDTH / 2;
    this.y += drawText(this.ctx, this.paint, cx, this.y, CONTENT_WIDTH, text.toUpperCase(), {
      size: 44,
      weight: "800",
      color: COLOR.primary,
      lineHeight: 50,
      align: "center",
      family: this.gctx.displayFamily,
    });
    this.space(16);
  }

  /** Bowl of the Week / Honorable Mention as a poster: the name in the display font, both logos with centered names beneath, "W  defeated  L" in the middle — not on the logos themselves, which stay clear — and, when there's commentary, the write-up's own Detail text in bright white beneath it all. */
  decidedMatchup(data: DecidedMatchup, detail?: string) {
    this.posterCard((paint, inner) => {
      const cx = inner.x + inner.width / 2;
      let h = drawText(this.ctx, paint, cx, inner.y, inner.width, data.bowlName.toUpperCase(), {
        size: 32,
        color: COLOR.primary,
        lineHeight: 38,
        align: "center",
        family: this.gctx.displayFamily,
      });
      h += 26;

      const avatarR = 44;
      const colWidth = inner.width / 2 - 20;
      const leftCx = inner.x + inner.width * 0.25;
      const rightCx = inner.x + inner.width * 0.75;
      const rowY = inner.y + h;

      const winnerH = this.teamColumn(false, leftCx, rowY, colWidth, avatarR, data.winner, {
        alpha: 1,
        nameColor: COLOR.primary,
        ring: true,
      });
      const loserH = this.teamColumn(false, rightCx, rowY, colWidth, avatarR, data.loser, {
        alpha: 0.5,
        nameColor: COLOR.muted,
        ring: false,
      });

      if (paint) {
        this.teamColumn(true, leftCx, rowY, colWidth, avatarR, data.winner, { alpha: 1, nameColor: COLOR.primary, ring: true });
        this.teamColumn(true, rightCx, rowY, colWidth, avatarR, data.loser, { alpha: 0.5, nameColor: COLOR.muted, ring: false });
        this.resultLine(leftCx, rightCx, rowY + avatarR, avatarR);
      }
      h += Math.max(winnerH, loserH);

      if (detail?.trim()) {
        h += 20;
        h += drawText(this.ctx, paint, cx, inner.y + h, inner.width, detail, {
          size: 18,
          weight: "800",
          color: COLOR.primary,
          lineHeight: 24,
          align: "center",
        });
      }
      return h;
    });
  }

  /**
   * "W  defeated  L" in the space between the two logos, not on top of
   * either. "defeated" sits centered between them; W and L each sit at the
   * midpoint of the actual gap between their own logo's edge and
   * "defeated" — splitting the difference of the visible space, not the
   * distance between logo centers, which would drag them out toward the
   * logos instead of in toward the word. W/L render at half the logos'
   * diameter, so they read as a real result, not a tiny label.
   */
  private resultLine(leftCx: number, rightCx: number, y: number, avatarR: number) {
    const ctx = this.ctx;
    const cx = (leftCx + rightCx) / 2;
    // A bold sans's cap-height runs ~0.72 of its nominal font-size, so hitting
    // an actual glyph height of avatarR (half the logos' diameter, 2*avatarR)
    // needs a bigger font-size than avatarR itself.
    const letterSize = Math.round(avatarR / 0.72);
    const letterFont = `800 ${letterSize}px ${FONT_STACK}`;
    const midFont = `600 ${Math.round(letterSize * 0.24)}px ${FONT_STACK}`;
    const midText = "defeated";

    ctx.font = midFont;
    const midWidth = ctx.measureText(midText).width;
    const midLeft = cx - midWidth / 2;
    const midRight = cx + midWidth / 2;
    const leftLogoEdge = leftCx + avatarR;
    const rightLogoEdge = rightCx - avatarR;
    const wCx = (leftLogoEdge + midLeft) / 2;
    const lCx = (midRight + rightLogoEdge) / 2;

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ctx.font = midFont;
    ctx.fillStyle = COLOR.secondary;
    ctx.fillText(midText, cx, y);

    ctx.font = letterFont;
    ctx.fillStyle = COLOR.win;
    ctx.fillText("W", wCx, y);

    ctx.fillStyle = COLOR.loss;
    ctx.fillText("L", lCx, y);
  }

  /**
   * The upcoming marquee matchup: same poster treatment, centered names
   * beneath both logos, but neither team is bright, dimmed, or badged —
   * nobody's won yet. `detail` (the write-up's own commentary) renders
   * bright white beneath the matchup, and `trailer` (WHO_WILL_PREVAIL /
   * GOOD_LUCK_TO_ALL) renders right after it in the theme's straight
   * green (not a gradient), exactly where the flattened text has it — at
   * the end of the detail.
   */
  previewMatchup(title: SectionTitle, data: PreviewMatchup, detail?: string, trailer?: string) {
    this.posterCard((paint, inner) => {
      const cx = inner.x + inner.width / 2;
      let h = this.sectionHeader(paint, inner, title);
      h += 16;
      // Its title, when it's been given one.
      if (data.bowlName.trim()) {
        h += drawText(this.ctx, paint, cx, inner.y + h, inner.width, data.bowlName.toUpperCase(), {
          size: 30,
          color: COLOR.primary,
          lineHeight: 36,
          align: "center",
          family: this.gctx.displayFamily,
        });
        h += 24;
      } else {
        h += 8;
      }

      const avatarR = 40;
      // Each team's PF and PA (and their ranks) stacked on its outside, where there are any: the teams moved in to
      // make room.
      const stacked = !!(data.statsA || data.statsB);
      const half = inner.width / 2;
      const colWidth = stacked ? half - POINTS_STACK_W - 20 : half - 20;
      const leftCx = stacked ? inner.x + (half + POINTS_STACK_W) / 2 : inner.x + inner.width * 0.25;
      const rightCx = stacked ? inner.x + inner.width - (half + POINTS_STACK_W) / 2 : inner.x + inner.width * 0.75;
      const rowY = inner.y + h;

      const aH = this.teamColumn(false, leftCx, rowY, colWidth, avatarR, data.teamA, { alpha: 1, nameColor: COLOR.primary, ring: false });
      const bH = this.teamColumn(false, rightCx, rowY, colWidth, avatarR, data.teamB, { alpha: 1, nameColor: COLOR.primary, ring: false });

      if (paint) {
        this.teamColumn(true, leftCx, rowY, colWidth, avatarR, data.teamA, { alpha: 1, nameColor: COLOR.primary, ring: false });
        this.teamColumn(true, rightCx, rowY, colWidth, avatarR, data.teamB, { alpha: 1, nameColor: COLOR.primary, ring: false });
        this.ctx.fillStyle = COLOR.accent;
        this.ctx.font = `800 14px ${FONT_STACK}`;
        this.ctx.textAlign = "center";
        this.ctx.textBaseline = "middle";
        // The VS — and under it their record against each other, the two together centred on the logos.
        const mid = rowY + avatarR;
        this.ctx.fillText("VS", cx, data.record ? mid - 10 : mid);
        if (data.record) {
          this.ctx.fillStyle = COLOR.secondary;
          this.ctx.font = `700 15px ${FONT_STACK}`;
          this.ctx.fillText(`${data.record.wins}–${data.record.losses}`, cx, mid + 11);
        }
        if (data.statsA) this.pointsStack(data.statsA, inner.x, "left", rowY + avatarR);
        if (data.statsB) this.pointsStack(data.statsB, inner.x + inner.width, "right", rowY + avatarR);
      }
      h += Math.max(aH, bH, stacked ? POINTS_STACK_H : 0);

      if (detail?.trim()) {
        h += 20;
        h += drawText(this.ctx, paint, cx, inner.y + h, inner.width, detail, {
          size: 18,
          weight: "800",
          color: COLOR.primary,
          lineHeight: 24,
          align: "center",
        });
      }
      if (trailer) {
        h += 14;
        if (paint) {
          const ctx = this.ctx;
          ctx.font = `800 18px ${FONT_STACK}`;
          const w = ctx.measureText(trailer).width;
          ctx.fillStyle = NEON.green;
          ctx.textAlign = "left";
          ctx.textBaseline = "alphabetic";
          ctx.fillText(trailer, cx - w / 2, inner.y + h + 18);
        }
        h += 24;
      }
      return h;
    });
  }

  /** "🏆 High Scorer": the top-3-scoring teams on the left — a shiny gold/silver/bronze rank label above each logo, staggered into a real podium (1st highest, 2nd a bit lower, 3rd lower still), 2nd/3rd dimmed, that team's points below the logo instead of its name — and the winning team's top 3 players on the right, headshots triangled: highest scorer on top, 2nd bottom-left, 3rd bottom-right, each with their score above their photo. The write-up's own sentence + detail render small and gray beneath, like a caption. */
  highScorerPodium(title: SectionTitle, data: HighScorerGraphicData) {
    this.card((paint, inner) => {
      let h = this.sectionHeader(paint, inner, title);
      h += 28;
      const rowY = inner.y + h;

      // Left half: the 3 highest-scoring teams, side by side, staggered
      // into a podium — 1st sits highest (no offset), 2nd a step lower,
      // 3rd lower still.
      const ordered = [...data.runnersUp].reverse(); // [2nd, 3rd] -> [3rd, 2nd]
      ordered.push({ team: data.team, points: data.points }); // -> [3rd, 2nd, 1st]
      const leftW = inner.width * 0.46;
      const teamColW = leftW / ordered.length;
      const labelSize = 17;
      const STAGGER_STEP = 20;
      let teamsH = 0;
      ordered.forEach((entry, i) => {
        const isTop = i === ordered.length - 1;
        const isSecond = i === ordered.length - 2;
        const rank: 1 | 2 | 3 = isTop ? 1 : isSecond ? 2 : 3;
        const rankLabel = rank === 1 ? "1ST" : rank === 2 ? "2ND" : "3RD";
        const r = isTop ? 36 : isSecond ? 30 : 26;
        const cx = inner.x + teamColW * (i + 0.5);
        const stagger = (ordered.length - 1 - i) * STAGGER_STEP;
        const colY = rowY + stagger;

        let labelColor: string | CanvasGradient = COLOR.primary;
        if (paint) {
          this.ctx.font = `800 ${labelSize}px ${FONT_STACK}`;
          const labelW = this.ctx.measureText(rankLabel).width;
          const [c0, c1, c2] = RANK_METAL[rank];
          const g = this.ctx.createLinearGradient(cx - labelW / 2, colY, cx + labelW / 2, colY);
          g.addColorStop(0, c0);
          g.addColorStop(0.5, c1);
          g.addColorStop(1, c2);
          labelColor = g;
        }
        // Extra clearance below the label (on top of its own line-height)
        // so the bigger label never crowds 1st place's outer ring.
        let rowH = drawText(this.ctx, paint, cx, colY, teamColW, rankLabel, {
          size: labelSize,
          weight: "800",
          color: labelColor,
          lineHeight: labelSize + 6,
          align: "center",
        });
        rowH += 14;
        if (paint) {
          const img = entry.team.avatarUrl ? (this.gctx.images.get(entry.team.avatarUrl) ?? null) : null;
          drawAvatarCircle(this.ctx, cx, colY + rowH + r, r, img, entry.team.name, { ring: isTop, alpha: isTop ? 1 : 0.75 });
        }
        rowH += r * 2 + 10;
        rowH += drawText(this.ctx, paint, cx, colY + rowH, teamColW, entry.points, {
          size: isTop ? 16 : 13,
          weight: isTop ? "800" : "600",
          color: isTop ? COLOR.primary : COLOR.secondary,
          lineHeight: 18,
          align: "center",
        });
        teamsH = Math.max(teamsH, stagger + rowH);
      });

      // Right half: the winner's top 3 players, triangled — highest on top, 2nd bottom-left, 3rd bottom-right.
      const players = [0, 1, 2].map((i) => data.topPlayers[i] ?? { name: "?", points: "–", photoUrl: null });
      const rightX = inner.x + inner.width * 0.56;
      const rightW = inner.width * 0.44;
      const centerX = rightX + rightW / 2;
      const offsetX = rightW * 0.3;
      const columnX = [centerX - offsetX, centerX, centerX + offsetX];
      const topR = 36;
      const botR = 30;
      const scoreH = 20;

      if (paint) this.playerPhoto(columnX[1], rowY, topR, scoreH, players[0]);
      const topBlockH = scoreH + topR * 2;
      const botY = rowY + topBlockH + 18;
      if (paint) {
        this.playerPhoto(columnX[0], botY, botR, scoreH, players[1]);
        this.playerPhoto(columnX[2], botY, botR, scoreH, players[2]);
      }
      const playersH = topBlockH + 18 + scoreH + botR * 2;

      h += Math.max(teamsH, playersH);
      h += 26;

      if (data.sentence.trim()) {
        h += 14;
        h += drawText(this.ctx, paint, inner.x, inner.y + h, inner.width, data.sentence, {
          size: 18,
          weight: "800",
          color: COLOR.primary,
          lineHeight: 24,
        });
      }
      if (data.detail.trim()) {
        h += 14;
        h += drawText(this.ctx, paint, inner.x, inner.y + h, inner.width, data.detail, {
          size: 18,
          weight: "800",
          color: COLOR.primary,
          lineHeight: 24,
        });
      }
      return h;
    });
  }

  /** One player photo with their score in accent color directly above it. */
  private playerPhoto(cx: number, y: number, r: number, scoreH: number, player: { name: string; points: string; photoUrl: string | null }) {
    this.ctx.font = `800 15px ${FONT_STACK}`;
    this.ctx.fillStyle = neonGradient(this.ctx, cx - 40, y, cx + 40, y);
    this.ctx.textAlign = "center";
    this.ctx.textBaseline = "alphabetic";
    this.ctx.fillText(player.points, cx, y + scoreH - 4);
    const img = player.photoUrl ? (this.gctx.images.get(player.photoUrl) ?? null) : null;
    drawAvatarCircle(this.ctx, cx, y + scoreH + r, r, img, player.name);
  }

  /** Usernames with how much they won this week (above the logo) and how much they won their matchup by (below the username), highest scorer first — no bars, just who and how much. */
  /**
   * A bracket section (winners, mid or losers) as the editor draws it (see PlayoffBracketView and recap-neon.css's
   * rn-bracket rules, at BRACKET_SCALE): each round a column, its name and weeks over a hairline, its games down it —
   * spread as the editor spreads them, so the next round's sit between the games that feed them — and the byes in a
   * dashed box at the foot of the first. In each game the team moving on is lit, its points green (red where losers
   * move on); the other is faded; a spot with no team yet says where it comes from.
   */
  bracketCard(title: SectionTitle, bracket: PlayoffBracket) {
    const S = BRACKET_SCALE;
    const ctx = this.ctx;
    const gapX = 12 * S;
    const gapY = 10 * S;
    const headH = 12 * S + 6 * S;
    const padX = 8 * S;
    const padY = 6 * S;
    const lineH = 18 * S;
    const lineGap = 2 * S;
    const noteH = 12 * S;
    const seedW = 14 * S;
    const logoR = 9 * S;
    const inGap = 6 * S;
    const lastRound = bracket.rounds.length - 1;
    // A box's height: its note over its lines.
    const boxH = (lines: number, note: boolean) => padY * 2 + (note ? noteH + lineGap : 0) + lines * lineH + (lines - 1) * lineGap;
    const columns = bracket.rounds.map((round, i) => {
      const boxes = round.games.map((game) => ({ game, h: boxH(2, !!game.note) }));
      const byes = i === 0 && bracket.byes.length ? boxH(bracket.byes.length, true) : 0;
      const total = boxes.reduce((sum, b) => sum + b.h, 0) + (byes ? byes + gapY : 0) + gapY * (boxes.length - 1);
      return { round, boxes, byes, total };
    });
    const gamesH = Math.max(0, ...columns.map((c) => c.total));

    this.card((paint, inner) => {
      let h = this.sectionHeader(paint, inner, title);
      h += 22;
      const top = inner.y + h;
      h += headH + 8 * S + gamesH;
      if (!paint) return h;
      const colW = (inner.width - gapX * (columns.length - 1)) / columns.length;
      const font = (size: number, weight = "700", style = "normal") => `${style} ${weight} ${size}px ${FONT_STACK}`;

      // One team's line: its seed, logo, name and points — or, with no team yet, where it comes from.
      const line = (x: number, y: number, w: number, spot: BracketSpot, game: BracketGame | null, last: boolean) => {
        const mid = y + lineH / 2;
        const nameX = x + seedW + inGap + logoR * 2 + inGap;
        ctx.textBaseline = "middle";
        const team = spot.team;
        if (!team) {
          ctx.font = font(13 * S, "700", "italic");
          ctx.fillStyle = COLOR.muted;
          ctx.textAlign = "left";
          ctx.fillText(truncateToWidth(ctx, spot.from ?? "TBD", w - seedW - inGap), x + seedW + inGap, mid);
          return;
        }
        const on = game ? advancing(bracket, game) : null;
        const state = !game || game.winner == null || on == null ? "" : on === team.rosterId ? "won" : "lost";
        ctx.save();
        if (state === "lost") ctx.globalAlpha = 0.5;
        ctx.font = font(11 * S);
        ctx.fillStyle = COLOR.muted;
        ctx.textAlign = "right";
        ctx.fillText(String(team.seed), x + seedW, mid);
        const url = this.gctx.teamAvatars?.[team.rosterId] ?? null;
        drawAvatarCircle(ctx, x + seedW + inGap + logoR, mid, logoR, url ? (this.gctx.images.get(url) ?? null) : null, team.teamName, {
          alpha: state === "lost" ? 0.5 : 1,
        });
        ctx.textBaseline = "middle";
        ctx.font = font(13 * S);
        const points = team.points != null ? team.points.toFixed(2) : "";
        const pointsW = points ? ctx.measureText(points).width + inGap : 0;
        const mark = last && state === "won" ? " 🚽" : "";
        const markW = mark ? ctx.measureText(mark).width : 0;
        const name = truncateToWidth(ctx, team.teamName, x + w - pointsW - markW - nameX);
        ctx.textAlign = "left";
        ctx.fillStyle = state === "won" ? COLOR.primary : COLOR.secondary;
        ctx.fillText(name + mark, nameX, mid);
        if (points) {
          ctx.textAlign = "right";
          ctx.fillStyle = state === "won" ? (bracket.advance === "loser" ? COLOR.loss : COLOR.win) : COLOR.secondary;
          ctx.fillText(points, x + w, mid);
        }
        ctx.restore();
      };
      // A box: its outline (dashed for the byes), its note, its lines.
      const box = (x: number, y: number, height: number, note: string | undefined, dashed: boolean, draw: (lx: number, ly: number, lw: number) => void) => {
        ctx.save();
        roundRectPath(ctx, x, y, colW, height, 10 * S);
        ctx.fillStyle = COLOR.card;
        ctx.fill();
        if (dashed) ctx.setLineDash([4 * S, 3 * S]);
        ctx.lineWidth = S;
        ctx.strokeStyle = COLOR.hairline;
        ctx.stroke();
        ctx.restore();
        let ly = y + padY;
        if (note) {
          ctx.font = font(10 * S);
          ctx.fillStyle = COLOR.muted;
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          ctx.fillText(note.toUpperCase(), x + padX, ly + noteH / 2);
          ly += noteH + lineGap;
        }
        draw(x + padX, ly, colW - padX * 2);
      };

      columns.forEach(({ round, boxes, byes, total }, i) => {
        const x = inner.x + i * (colW + gapX);
        // Its name and weeks over a hairline (a round named by its weeks doesn't say them twice).
        ctx.textBaseline = "alphabetic";
        ctx.font = font(12 * S, "800");
        ctx.fillStyle = NEON.blue;
        ctx.textAlign = "left";
        const weeks = round.weeks.length > 1 ? `Wk ${round.weeks[0]}–${round.weeks[round.weeks.length - 1]}` : `Wk ${round.weeks[0]}`;
        ctx.fillText(round.name.toUpperCase(), x, top + 12 * S);
        if (!/^Weeks? /.test(round.name)) {
          ctx.font = font(11 * S);
          ctx.fillStyle = COLOR.muted;
          ctx.textAlign = "right";
          ctx.fillText(weeks, x + colW, top + 12 * S);
        }
        ctx.fillStyle = COLOR.hairline;
        ctx.fillRect(x, top + headH - S, colW, S);
        // Its games spread down the column as the editor's are (space around each).
        const items = boxes.length + (byes ? 1 : 0);
        const around = (gamesH - total) / items;
        let y = top + headH + 8 * S + around / 2;
        for (const { game, h: bh } of boxes) {
          box(x, y, bh, game.note, false, (lx, ly, lw) =>
            game.spots.forEach((spot, k) => line(lx, ly + k * (lineH + lineGap), lw, spot, game, i === lastRound && bracket.advance === "loser"))
          );
          y += bh + gapY + around;
        }
        if (byes) {
          box(x, y, byes, "Byes", true, (lx, ly, lw) => bracket.byes.forEach((t, k) => line(lx, ly + k * (lineH + lineGap), lw, { team: t }, null, false)));
        }
      });
      return h;
    });
  }

  /** The AI Recap: the ghostwritten paragraph in a card under its header, then any Detail commentary in bright white beneath it — the same treatment every other card gives its Detail. */
  aiRecapCard(title: SectionTitle, text: string, detail?: string) {
    if (!text.trim()) return;
    this.card((paint, inner) => {
      let h = this.sectionHeader(paint, inner, title);
      h += 18;
      h += drawText(this.ctx, paint, inner.x, inner.y + h, inner.width, text.trim(), {
        size: 20,
        color: COLOR.secondary,
        lineHeight: 30,
      });
      if (detail?.trim()) {
        h += 14;
        h += drawText(this.ctx, paint, inner.x, inner.y + h, inner.width, detail.trim(), {
          size: 18,
          weight: "800",
          color: COLOR.primary,
          lineHeight: 26,
        });
      }
      return h;
    });
  }

  winnersRow(title: SectionTitle, rows: WinnerGraphicRow[], detail?: string) {
    if (rows.length === 0) return;
    this.card((paint, inner) => {
      let h = this.sectionHeader(paint, inner, title);
      h += 28;
      const n = rows.length;
      const colW = inner.width / n;
      const avatarR = 34;
      // The dollar amount gets its own reserved band above the avatar row,
      // so it can never climb back up into the header above it.
      const amountBaselineY = inner.y + h + 16;
      h += 34;
      const rowY = inner.y + h;

      if (paint) {
        for (let i = 0; i < n; i++) {
          const row = rows[i];
          const cx = inner.x + i * colW + colW / 2;

          if (row.amountLabel) {
            this.ctx.font = "800 16px " + FONT_STACK;
            this.ctx.fillStyle = COLOR.primary;
            this.ctx.textAlign = "center";
            this.ctx.textBaseline = "alphabetic";
            this.ctx.fillText(row.amountLabel, cx, amountBaselineY);
          }

          const img = row.avatarUrl ? (this.gctx.images.get(row.avatarUrl) ?? null) : null;
          drawAvatarCircle(this.ctx, cx, rowY + avatarR, avatarR, img, row.name, { ring: row.highlight });

          this.ctx.font = `${row.highlight ? "700" : "400"} 14px ${FONT_STACK}`;
          this.ctx.fillStyle = row.highlight ? COLOR.primary : COLOR.secondary;
          this.ctx.textAlign = "center";
          this.ctx.textBaseline = "alphabetic";
          const label = truncateToWidth(this.ctx, row.name, colW - 10);
          this.ctx.fillText(label, cx, rowY + avatarR * 2 + 22);

          if (row.marginLabel) {
            this.ctx.font = `700 13px ${FONT_STACK}`;
            this.ctx.fillStyle = COLOR.win;
            this.ctx.fillText(row.marginLabel, cx, rowY + avatarR * 2 + 42);
          }
        }
      }
      h += avatarR * 2 + 56;

      if (detail?.trim()) {
        h += 6;
        h += drawText(this.ctx, paint, inner.x, inner.y + h, inner.width, detail, {
          size: 18,
          weight: "800",
          color: COLOR.primary,
          lineHeight: 24,
        });
      }
      return h;
    });
  }

  /** A stack of bills per team, taller than a bar chart on purpose — quantized so each bill is worth at least $15 — the dollar total above the stack, the username below it. */
  standingsCashStacks(title: SectionTitle, rows: StandingsGraphicRow[], detail?: string) {
    if (rows.length === 0) return;
    this.card((paint, inner) => {
      let h = this.sectionHeader(paint, inner, title);
      h += 28;

      const BILL_W = 46;
      const BILL_H = 14;
      const BILL_GAP = 3;
      const MAX_BILLS = 16;
      const maxAmount = Math.max(...rows.map((r) => r.amount), 0);
      const unit = Math.max(15, Math.ceil(maxAmount / MAX_BILLS / 15) * 15);
      const billCounts = rows.map((r) => (r.amount > 0 ? Math.max(1, Math.round(r.amount / unit)) : 0));
      const stackH = Math.max(...billCounts, 1) * (BILL_H + BILL_GAP);
      const amountLabelH = 24;

      const n = rows.length;
      const colW = inner.width / n;
      const baselineY = inner.y + h + amountLabelH + stackH;

      if (paint) {
        for (let i = 0; i < n; i++) {
          const row = rows[i];
          const cx = inner.x + i * colW + colW / 2;
          const count = billCounts[i];
          const thisStackH = count * (BILL_H + BILL_GAP);

          this.ctx.font = "800 16px " + FONT_STACK;
          this.ctx.fillStyle = COLOR.primary;
          this.ctx.textAlign = "center";
          this.ctx.textBaseline = "alphabetic";
          this.ctx.fillText(row.amountLabel, cx, baselineY - thisStackH - 12);

          for (let b = 0; b < count; b++) {
            const by = baselineY - (b + 1) * (BILL_H + BILL_GAP);
            roundRectPath(this.ctx, cx - BILL_W / 2, by, BILL_W, BILL_H, 3);
            this.ctx.fillStyle = neonGradient(this.ctx, cx - BILL_W / 2, by, cx + BILL_W / 2, by + BILL_H, 0.9);
            this.ctx.fill();
            this.ctx.lineWidth = 1;
            this.ctx.strokeStyle = "rgba(0, 0, 0, 0.3)";
            this.ctx.stroke();
            this.ctx.fillStyle = "rgba(255, 255, 255, 0.6)";
            this.ctx.font = "700 9px " + FONT_STACK;
            this.ctx.textAlign = "center";
            this.ctx.textBaseline = "middle";
            this.ctx.fillText("$", cx, by + BILL_H / 2 + 1);
          }

          this.ctx.font = "400 13px " + FONT_STACK;
          this.ctx.fillStyle = COLOR.secondary;
          this.ctx.textAlign = "center";
          this.ctx.textBaseline = "alphabetic";
          const label = truncateToWidth(this.ctx, row.name, colW - 10);
          this.ctx.fillText(label, cx, baselineY + 22);
        }
      }
      h += amountLabelH + stackH + 40;

      if (detail?.trim()) {
        h += 6;
        h += drawText(this.ctx, paint, inner.x, inner.y + h, inner.width, detail, {
          size: 18,
          weight: "800",
          color: COLOR.primary,
          lineHeight: 24,
        });
      }
      return h;
    });
  }

  /** Every team's season win-loss record, ranked best to worst — a small logo on the left of the team name, the record ("8-2") held tight to the card's right edge, one row per team. No bar; this is a plain ranked list. */
  recordsStandings(title: SectionTitle, rows: RecordsGraphicRow[], detail?: string) {
    if (rows.length === 0) return;
    this.card((paint, inner) => {
      let h = this.sectionHeader(paint, inner, title);
      h += 28;
      const rowH = 44;
      const avatarR = 16;

      if (paint) {
        const ctx = this.ctx;
        for (const row of rows) {
          const rowY = inner.y + h;
          const cy = rowY + rowH / 2;
          const img = row.avatarUrl ? (this.gctx.images.get(row.avatarUrl) ?? null) : null;
          drawAvatarCircle(ctx, inner.x + avatarR, cy, avatarR, img, row.name);

          ctx.font = `800 18px ${FONT_STACK}`;
          const recordW = ctx.measureText(row.record).width;

          ctx.font = `600 17px ${FONT_STACK}`;
          const nameX = inner.x + avatarR * 2 + 14;
          const maxNameWidth = inner.width - avatarR * 2 - 14 - recordW - 16;
          const name = truncateToWidth(ctx, row.name, maxNameWidth);
          ctx.fillStyle = COLOR.secondary;
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          ctx.fillText(name, nameX, cy);

          ctx.font = `800 18px ${FONT_STACK}`;
          ctx.fillStyle = COLOR.primary;
          ctx.textAlign = "right";
          ctx.fillText(row.record, inner.x + inner.width, cy);

          h += rowH;
        }
      } else {
        h += rowH * rows.length;
      }

      if (detail?.trim()) {
        h += 12;
        h += drawText(this.ctx, paint, inner.x, inner.y + h, inner.width, detail, {
          size: 18,
          weight: "800",
          color: COLOR.primary,
          lineHeight: 24,
        });
      }
      return h;
    });
  }

  /** Name on the left, score in the middle with a faint bar behind the row scaled to that score, a green "W"/red "L" on the right — one row per team. `barFloorPx` is the minimum bar width (past the longest name actually shown here, so a bar never starts underneath its own row's name, and even the lowest scorer's bar isn't a sliver) and `barCeilingPx` the most any bar can reach (short of the W/L column). */
  lastWeekTable(
    title: SectionTitle,
    rows: { name: string; pointsLabel: string; points: number; won: boolean; resolved: boolean }[],
    barFloorPx: number,
    detail?: string
  ) {
    if (rows.length === 0) return;
    this.card((paint, inner) => {
      let h = this.sectionHeader(paint, inner, title);
      h += 28;
      const rowH = 34;
      const iconX = inner.x + inner.width - 6;
      const barCeilingPx = inner.width - 46; // stop short of the W/L column
      const floor = Math.min(barFloorPx, barCeilingPx);

      const resolvedPoints = rows.filter((r) => r.resolved).map((r) => r.points);
      const maxPoints = Math.max(...resolvedPoints, 0);
      const minPoints = Math.min(...resolvedPoints, maxPoints);

      if (paint) {
        const ctx = this.ctx;
        // One gradient spanning the full floor-to-ceiling range, reused for
        // every row's (narrower) fill — so a low scorer's bar only
        // "uncovers" the gradient's early portion, and only the highest
        // scorer's bar (at barCeilingPx) ever shows the whole pink-to-green
        // sweep, rather than every bar re-stretching its own copy across
        // whatever width it happens to be.
        const sharedBarGradient = neonGradient(ctx, inner.x, inner.y, inner.x + barCeilingPx, inner.y, 0.14);
        for (const row of rows) {
          const rowY = inner.y + h;
          const barW = row.resolved
            ? maxPoints === minPoints
              ? barCeilingPx
              : floor + ((row.points - minPoints) / (maxPoints - minPoints)) * (barCeilingPx - floor)
            : floor;

          roundRectPath(ctx, inner.x - 4, rowY + 2, barW + 4, rowH - 6, 8);
          ctx.fillStyle = sharedBarGradient;
          ctx.fill();

          const baseline = rowY + 22;
          ctx.font = `400 18px ${FONT_STACK}`;
          ctx.fillStyle = COLOR.secondary;
          ctx.textAlign = "left";
          ctx.textBaseline = "alphabetic";
          const name = truncateToWidth(ctx, row.name, barCeilingPx * 0.5);
          ctx.fillText(name, inner.x, baseline);

          ctx.font = `700 18px ${FONT_STACK}`;
          ctx.fillStyle = COLOR.primary;
          ctx.textAlign = "right";
          ctx.fillText(row.pointsLabel, iconX - 46, baseline);

          ctx.font = `900 16px ${FONT_STACK}`;
          ctx.fillStyle = row.resolved ? (row.won ? COLOR.win : COLOR.loss) : COLOR.muted;
          ctx.textAlign = "right";
          ctx.fillText(row.resolved ? (row.won ? "W" : "L") : "–", iconX, baseline);

          h += rowH;
        }
      } else {
        h += rowH * rows.length;
      }

      if (detail?.trim()) {
        h += 16;
        h += drawText(this.ctx, paint, inner.x, inner.y + h, inner.width, detail, {
          size: 18,
          weight: "800",
          color: COLOR.primary,
          lineHeight: 24,
        });
      }
      return h;
    });
  }

  /**
   * A section card's title: centered, bigger than the body text (though
   * still smaller than a matchup's own bowl name), the emoji bookending the
   * label on both sides — every section (including the two upcoming-matchup
   * previews) uses this. The emoji are each drawn as their own fillText
   * with a plain fillStyle, not the label's color — a CanvasGradient
   * fillStyle applied across an emoji glyph can make some renderers tint
   * it instead of leaving its native color (moot now the label itself is
   * solid, but the emoji still gets its own fillText either way). The
   * label is solid cyan, the theme's single representative neon.
   */
  /**
   * A team's PF over its PA, each its label and its rank in the league (colored by how good it is, see rankTone) over
   * its points — against `x` on the `side` it's on, centred on `cy`.
   */
  private pointsStack(stats: TeamPointsStats, x: number, side: "left" | "right", cy: number) {
    const ctx = this.ctx;
    const tone = { good: COLOR.win, mid: MID_TONE, bad: COLOR.loss };
    const rows = [
      { label: "PF", rank: stats.pointsForRank, points: stats.pointsFor, tone: tone[rankTone(stats.pointsForRank, stats.leagueSize)] },
      { label: "PA", rank: stats.pointsAgainstRank, points: stats.pointsAgainst, tone: tone[rankTone(stats.pointsAgainstRank, stats.leagueSize, true)] },
    ];
    let y = cy - POINTS_STACK_H / 2;
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    for (const row of rows) {
      const rank = ordinal(row.rank);
      ctx.font = `700 17px ${FONT_STACK}`;
      const labelW = ctx.measureText(`${row.label} `).width;
      ctx.font = `800 19px ${FONT_STACK}`;
      const rankW = ctx.measureText(rank).width;
      ctx.font = `600 16px ${FONT_STACK}`;
      const pointsW = ctx.measureText(row.points).width;
      const lineX = side === "left" ? x : x - labelW - rankW;
      ctx.font = `700 17px ${FONT_STACK}`;
      ctx.fillStyle = COLOR.muted;
      ctx.fillText(`${row.label} `, lineX, y + 19);
      ctx.font = `800 19px ${FONT_STACK}`;
      ctx.fillStyle = row.tone;
      ctx.fillText(rank, lineX + labelW, y + 19);
      ctx.font = `600 16px ${FONT_STACK}`;
      ctx.fillStyle = COLOR.secondary;
      ctx.fillText(row.points, side === "left" ? x : x - pointsW, y + 41);
      y += POINTS_ROW_H;
    }
  }

  private sectionHeader(paint: boolean, inner: { x: number; y: number; width: number }, title: SectionTitle): number {
    const ctx = this.ctx;
    const size = 24;
    const lineHeight = 30;
    if (paint) {
      ctx.font = `800 ${size}px ${FONT_STACK}`;
      const gap = 10;
      const emojiW = ctx.measureText(title.emoji).width;
      const labelW = ctx.measureText(title.label).width;
      const totalW = emojiW * 2 + gap * 2 + labelW;
      const cx = inner.x + inner.width / 2;
      const startX = cx - totalW / 2;
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = COLOR.primary;
      ctx.fillText(title.emoji, startX, inner.y + size);
      ctx.fillStyle = NEON.blue;
      ctx.fillText(title.label, startX + emojiW + gap, inner.y + size);
      ctx.fillStyle = COLOR.primary;
      ctx.fillText(title.emoji, startX + emojiW + gap + labelW + gap, inner.y + size);
    }
    return lineHeight;
  }

  /** A circular logo (or an initials fallback, when there's no avatar or it failed to load) with the team's name centered beneath it — always the same height for a given avatar radius, so measure and paint passes can never disagree. */
  private teamColumn(paint: boolean, cx: number, y: number, colWidth: number, avatarR: number, team: MatchupTeam, opts: TeamColumnOpts): number {
    if (paint) {
      const img = team.avatarUrl ? (this.gctx.images.get(team.avatarUrl) ?? null) : null;
      drawAvatarCircle(this.ctx, cx, y + avatarR, avatarR, img, team.name, { ring: opts.ring, alpha: opts.alpha });
    }
    let h = avatarR * 2 + 12;
    h += drawText(this.ctx, paint, cx, y + h, colWidth, team.name, {
      size: 19,
      weight: "700",
      color: opts.nameColor,
      lineHeight: 24,
      align: "center",
    });
    return h;
  }

  private card(render: (paint: boolean, inner: { x: number; y: number; width: number }) => number) {
    const innerX = PADDING + CARD_PAD_X;
    const innerWidth = CONTENT_WIDTH - CARD_PAD_X * 2;
    const innerHeight = render(false, { x: innerX, y: 0, width: innerWidth });
    const cardHeight = innerHeight + CARD_PAD_Y * 2;

    if (this.paint) {
      paintCardSurface(this.ctx, PADDING, this.y, CONTENT_WIDTH, cardHeight, CARD_RADIUS, COLOR.card);
      render(true, { x: innerX, y: this.y + CARD_PAD_Y, width: innerWidth });
    }
    this.y += cardHeight + CARD_GAP;
    this.markBoundary();
  }

  private posterCard(render: (paint: boolean, inner: { x: number; y: number; width: number }) => number) {
    const padX = CARD_PAD_X + 6;
    const padY = CARD_PAD_Y + 8;
    const innerX = PADDING + padX;
    const innerWidth = CONTENT_WIDTH - padX * 2;
    const innerHeight = render(false, { x: innerX, y: 0, width: innerWidth });
    const cardHeight = innerHeight + padY * 2;

    if (this.paint) {
      const ctx = this.ctx;
      const grad = ctx.createLinearGradient(0, this.y, 0, this.y + cardHeight);
      grad.addColorStop(0, hexToRgba(NEON.pink, 0.14));
      grad.addColorStop(0.5, hexToRgba(NEON.blue, 0.1));
      grad.addColorStop(1, hexToRgba(NEON.green, 0.06));
      paintCardSurface(ctx, PADDING, this.y, CONTENT_WIDTH, cardHeight, CARD_RADIUS + 4, grad);
      render(true, { x: innerX, y: this.y + padY, width: innerWidth });
    }
    this.y += cardHeight + CARD_GAP + 4;
    this.markBoundary();
  }
}

const PLACEHOLDER_MATCHUP: DecidedMatchup = {
  bowlName: "[Bowl Game Name]",
  winner: { name: "[Team 1]", avatarUrl: null },
  loser: { name: "[Team 2]", avatarUrl: null },
};

const PLACEHOLDER_PREVIEW: PreviewMatchup = {
  bowlName: "[Bowl Game Name]",
  teamA: { name: "[Team 1]", avatarUrl: null },
  teamB: { name: "[Team 2]", avatarUrl: null },
};

const PLACEHOLDER_HIGH_SCORER: Omit<HighScorerGraphicData, "sentence" | "detail"> = {
  team: { name: "[highest scoring team]", avatarUrl: null },
  points: "[points]",
  runnersUp: [
    { team: { name: "[2nd]", avatarUrl: null }, points: "[points]" },
    { team: { name: "[3rd]", avatarUrl: null }, points: "[points]" },
  ],
  topPlayers: [
    { name: "?", points: "–", photoUrl: null },
    { name: "?", points: "–", photoUrl: null },
    { name: "?", points: "–", photoUrl: null },
  ],
};

function winnerRowsFromModel(model: RecapModel, avatarByName: Record<string, string | null> | undefined): WinnerGraphicRow[] {
  return parseWinners(model.winners).map((w) => ({
    name: w.name,
    avatarUrl: lookupAvatar(avatarByName, w.name),
    amountLabel: "",
    marginLabel: "",
    highlight: w.highlight,
  }));
}

function standingsRowsFromModel(model: RecapModel, avatarByName: Record<string, string | null> | undefined): StandingsGraphicRow[] {
  return parseStandingsRows(model.standings).map((s) => ({
    name: s.name,
    avatarUrl: lookupAvatar(avatarByName, s.name),
    amount: s.amount,
    amountLabel: s.amountLabel,
  }));
}

/**
 * "Team A 8-2\nIvan 7-3..." -> one row per team, keeping the original record
 * text verbatim. Falls back to the whole line as the name with a "–" record
 * when it isn't in that shape yet. Only used as a fallback for a recap with
 * no structured records data.
 */
function parseRecordsRows(text: string): { name: string; record: string }[] {
  const rows: { name: string; record: string }[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    const match = line.match(/^(.+?)\s+(\d+-\d+(?:-\d+)?)$/);
    if (match) {
      rows.push({ name: match[1].trim(), record: match[2] });
    } else {
      rows.push({ name: line.trim(), record: "–" });
    }
  }
  return rows;
}

function recordsRowsFromModel(model: RecapModel, avatarByName: Record<string, string | null> | undefined): RecordsGraphicRow[] {
  return parseRecordsRows(model.records).map((r) => ({
    name: r.name,
    avatarUrl: lookupAvatar(avatarByName, r.name),
    record: r.record,
  }));
}

/** The longest of `names` at the given font — the floor for Last Week Results' score bars, so a bar's start (and its "0") never lands underneath the name text instead of past the end of it, and even the lowest scorer's bar still reads as a bar rather than a sliver. `font` must match whatever the caller actually renders those names in, or this floor is measuring the wrong thing. */
function measureLongestText(ctx: CanvasRenderingContext2D, texts: string[], font: string): number {
  ctx.font = font;
  return texts.reduce((max, text) => Math.max(max, ctx.measureText(text).width), 0);
}

function runLayout(
  ctx: CanvasRenderingContext2D,
  header: string,
  model: RecapModel | null,
  restBody: string,
  matchups: RecapGraphicExtras,
  gctx: GraphicContext,
  paint: boolean,
  /** Collects the Y coordinate after every whole section, for drawRecapGraphicParts to cut a multi-image split at — see Layout's markBoundary. Omit when a plain single-image render (measure or paint) is all that's needed. */
  boundaries?: number[]
): number {
  const l = new Layout(ctx, paint, gctx, boundaries);

  const badgeW = 92;
  const badgeH = 32;
  if (paint) {
    roundRectPath(ctx, PADDING, l.y, badgeW, badgeH, 8);
    ctx.fillStyle = neonGradient(ctx, PADDING, l.y, PADDING + badgeW, l.y);
    ctx.fill();
    ctx.fillStyle = BADGE_INK;
    ctx.font = `800 15px ${FONT_STACK}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Commi$h", PADDING + badgeW / 2, l.y + badgeH / 2 + 1);
  }
  l.space(badgeH + 24);

  l.text(header, { size: 38, weight: "800", color: COLOR.primary, lineHeight: 46 });
  l.space(14);
  if (paint) {
    ctx.fillStyle = neonGradient(ctx, PADDING, l.y, PADDING + 64, l.y);
    ctx.fillRect(PADDING, l.y, 64, 5);
  }
  l.space(34);

  const included = (key: RecapSectionKey) => isSectionIncluded({ include: matchups.include ?? {} }, key);

  if (model) {
    const winnerRows = matchups.winners ?? winnerRowsFromModel(model, matchups.avatarByName);
    const layout = recapLayout(model);
    // Next week's previews (always last) under their week's title, drawn once either is.
    const upcomingDrawn = layout.find((k) => isUpcomingSection(k) && included(k));
    // Section by section in the recap's own order (see RecapModel.layout).
    for (const key of layout) {
      if (!included(key)) continue;
      if (key === upcomingDrawn) l.upcomingTitle(upcomingWeekLabel(model.upcomingWeek));
      const bracket = BRACKET_SECTIONS.includes(key) ? matchups.brackets?.[key as BracketSectionKey] : null;
      if (bracket) {
        // A bracket section: the bracket itself, as the editor draws it.
        l.bracketCard(sectionTitle(model, key as BracketSectionKey), bracket);
        continue;
      }
      if (isExtraSection(key)) {
        // An added section: its text in a card under its header, like the AI Recap.
        l.aiRecapCard(sectionTitle(model, key), model.extra?.[key] ?? "");
        continue;
      }
      switch (key) {
        case "aiRecap":
          l.aiRecapCard(sectionTitle(model, "aiRecap"), model.aiRecap, model.aiRecapDetail);
          break;
        case "bowl":
          l.decidedMatchup(matchups.bowl ?? PLACEHOLDER_MATCHUP, model.bowlDetail);
          break;
        case "honorable":
          l.decidedMatchup(matchups.honorable ?? PLACEHOLDER_MATCHUP, model.honorableDetail);
          break;
        case "highScorer":
          l.highScorerPodium(
            sectionTitle(model, "highScorer"),
            matchups.highScorer ?? {
              ...PLACEHOLDER_HIGH_SCORER,
              // The header's own trophy emoji already covers this — strip the
              // leading "📈 " format-recap.ts bakes into the saved sentence text.
              sentence: model.highScorer.replace(/^(?:\p{Extended_Pictographic}\uFE0F?)+\s*/u, ""),
              detail: model.highScorerDetail,
            }
          );
          break;
        case "winners":
          l.winnersRow(sectionTitle(model, "winners"), winnerRows, model.winnersDetail);
          break;
        case "lastWeek": {
          const lastWeekRows = matchups.lastWeek ?? parseScoreboardRows(model.lastWeek);
          // Measured at the exact font lastWeekTable renders these names in —
          // the floor has to fit the names actually shown here, not the
          // Winners section's (possibly shorter, possibly differently-cased)
          // usernames.
          const barFloorPx = measureLongestText(
            ctx,
            lastWeekRows.map((r) => r.name),
            `400 18px ${FONT_STACK}`
          );
          l.lastWeekTable(sectionTitle(model, "lastWeek"), lastWeekRows, barFloorPx, model.lastWeekDetail);
          break;
        }
        case "standings":
          l.standingsCashStacks(
            sectionTitle(model, "standings"),
            matchups.standings ?? standingsRowsFromModel(model, matchups.avatarByName),
            model.standingsDetail
          );
          break;
        case "records":
          l.recordsStandings(
            sectionTitle(model, "records"),
            matchups.records ?? recordsRowsFromModel(model, matchups.avatarByName),
            model.recordsDetail
          );
          break;
        case "upcomingBowl":
          l.previewMatchup(matchupTitle(1, true), matchups.upcoming ?? PLACEHOLDER_PREVIEW, model.upcomingBowlDetail);
          break;
        case "upcomingHonorable":
          l.previewMatchup(
            matchupTitle(2, true),
            matchups.upcomingHonorable ?? PLACEHOLDER_PREVIEW,
            model.upcomingHonorableDetail
          );
          break;
        default: {
          // A Matchup of the Week past the second: its result like the first Matchup Recap's, its preview like #1's.
          const n = matchupNumber(key);
          if (n === null) break;
          const more = model.more?.[n as MoreMatchup];
          if (isUpcomingSection(key)) {
            l.previewMatchup(matchupTitle(n, true), matchups.morePreviews?.[n] ?? PLACEHOLDER_PREVIEW, more?.detail ?? "");
          } else {
            l.decidedMatchup(matchups.more?.[n] ?? PLACEHOLDER_MATCHUP, more?.resultDetail ?? "");
          }
        }
      }
    }
  } else if (restBody.trim()) {
    l.text(restBody, { size: 19, color: COLOR.secondary, lineHeight: 27 });
    l.space(20);
  }

  if (paint) {
    ctx.strokeStyle = COLOR.hairline;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(PADDING, l.y);
    ctx.lineTo(WIDTH - PADDING, l.y);
    ctx.stroke();
  }
  l.space(28);
  l.text("Commi$h · Fantasy Recap", { size: 14, weight: "700", color: COLOR.muted });

  return l.y + PADDING;
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    // Anonymous CORS mode: either the CDN allows it and the image loads
    // cleanly (safe to export afterwards), or the request is refused and
    // onerror fires — never a silently-tainted canvas that throws only
    // later, on export.
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/** Loads every distinct avatar URL in parallel; a missing or failed one is simply absent from the map, so callers fall back to an initials badge rather than blocking or failing the whole graphic. */
async function preloadImages(urls: (string | null | undefined)[]): Promise<Map<string, HTMLImageElement>> {
  const unique = Array.from(new Set(urls.filter((u): u is string => !!u)));
  const map = new Map<string, HTMLImageElement>();
  await Promise.all(
    unique.map(async (url) => {
      const img = await loadImage(url);
      if (img) map.set(url, img);
    })
  );
  return map;
}

/** Forces the display font's glyphs to actually download before it's used in canvas text — canvas drawing doesn't wait for async font loads on its own. Falls back to the body font stack if there's no font, or it fails to load (e.g. offline). */
async function ensureDisplayFont(family: string | undefined): Promise<string> {
  if (!family || typeof document === "undefined" || !document.fonts) return FONT_STACK;
  try {
    await document.fonts.load(`400 40px ${family}`);
    return family;
  } catch {
    return FONT_STACK;
  }
}

/**
 * Renders `body` (exactly what gets saved/copied/posted — see
 * joinRecapModel) onto `canvas`, sized to fit the content, so the caller
 * should create it fresh and not assume a fixed height. The header is
 * always `body`'s own first line — never a separately-composed title — and
 * every section header is either that same first-line convention (the bowl
 * results) or one of the write-up's own literal header lines
 * (RECAP_HEADERS, for the podium/table/stacks sections and the upcoming
 * matchup). `model` renders every structured section; a league without the
 * structured house style falls back to the rest of `body` as a single block
 * of text. `matchups` supplies the poster-card data (team names, logos, and
 * — for a decided game — which team won), the High Scorer/Winners/Standings
 * structured data, and the name -> logo lookup sections without their own
 * structured data fall back to; anything missing renders as bracketed
 * placeholders rather than being skipped, so the graphic can be previewed
 * before there's real data to show. Async because it has to wait for the
 * display font and any team logos/player photos to finish loading before it
 * can lay anything out.
 */
/** Everything drawRecapGraphic and drawRecapGraphicParts both need before they can lay a single pixel out: the body split into its header/rest, and every team logo/player photo preloaded plus the display font ready. Pulled out so a multi-image split only preloads once, not once per part. */
async function prepareGraphic(
  body: string,
  model: RecapModel | null,
  matchups: RecapGraphicExtras
): Promise<{ header: string; restBody: string; gctx: GraphicContext }> {
  const lines = body.split("\n");
  const header = lines[0] ?? "";
  const restBody = model ? "" : lines.slice(1).join("\n").replace(/^\n+/, "");

  const avatarUrls = [
    matchups.bowl?.winner.avatarUrl,
    matchups.bowl?.loser.avatarUrl,
    matchups.honorable?.winner.avatarUrl,
    matchups.honorable?.loser.avatarUrl,
    matchups.upcoming?.teamA.avatarUrl,
    matchups.upcoming?.teamB.avatarUrl,
    matchups.upcomingHonorable?.teamA.avatarUrl,
    matchups.upcomingHonorable?.teamB.avatarUrl,
    matchups.highScorer?.team.avatarUrl,
    ...(matchups.highScorer?.runnersUp.map((r) => r.team.avatarUrl) ?? []),
    ...(matchups.highScorer?.topPlayers.map((p) => p.photoUrl) ?? []),
    ...(matchups.winners?.map((w) => w.avatarUrl) ?? []),
    ...(matchups.standings?.map((s) => s.avatarUrl) ?? []),
    ...(matchups.records?.map((r) => r.avatarUrl) ?? []),
    ...Object.values(matchups.avatarByName ?? {}),
    ...Object.values(matchups.teamAvatars ?? {}),
  ];
  // Its look, as picked in Settings (see RECAP_THEMES) — the app's own set in the page's type, headings too.
  const theme = applyTheme(matchups.theme);
  const [images, displayFamily] = await Promise.all([
    preloadImages(avatarUrls),
    theme.font === "app" ? Promise.resolve(FONT_STACK) : ensureDisplayFont(matchups.displayFontFamily),
  ]);
  return { header, restBody, gctx: { images, displayFamily, avatarByName: matchups.avatarByName, teamAvatars: matchups.teamAvatars } };
}

export async function drawRecapGraphic(
  canvas: HTMLCanvasElement,
  body: string,
  model: RecapModel | null,
  matchups: RecapGraphicExtras = {}
): Promise<void> {
  const { header, restBody, gctx } = await prepareGraphic(body, model, matchups);

  const measureCtx = document.createElement("canvas").getContext("2d");
  if (!measureCtx) throw new Error("Couldn't measure the graphic — canvas isn't supported here.");
  const height = runLayout(measureCtx, header, model, restBody, matchups, gctx, false);

  const scale = 2; // draw at 2x for a crisp image on high-density screens
  canvas.width = WIDTH * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Couldn't draw the graphic — canvas isn't supported here.");
  ctx.scale(scale, scale);

  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, COLOR.bgTop);
  grad.addColorStop(1, COLOR.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, WIDTH, height);

  runLayout(ctx, header, model, restBody, matchups, gctx, true);
}

/**
 * The tallest a single image of the split can be: 4:5, the tallest a group chat shows an image at nearly the chat's
 * full width — so each piece holds fewer sections and shows bigger, easier to read, rather than shrunk to fit a tall
 * one (and never collapsed behind "tap to view", as iMessage does a very tall image).
 */
export const MAX_PART_HEIGHT = Math.round((WIDTH * 5) / 4);

/** Greedy cut points no more than `maxHeight` apart, cutting only at section boundaries; a single section taller than `maxHeight` gets an image to itself. */
function greedyCuts(candidates: number[], totalHeight: number, maxHeight: number): number[] {
  const cuts: number[] = [];
  let top = 0;
  while (totalHeight - top > maxHeight) {
    let next: number | null = null;
    for (const b of candidates) {
      if (b <= top) continue;
      if (b - top <= maxHeight) next = b;
      else break;
    }
    // Nothing fits: the next section alone is taller than an image — cut right after it.
    if (next === null) next = candidates.find((b) => b > top) ?? null;
    if (next === null) break;
    cuts.push(next);
    top = next;
  }
  return cuts;
}

/**
 * Where to cut the graphic so it splits into as few images as possible, each
 * no taller than `maxHeight` (see MAX_PART_HEIGHT), and those images as even
 * as possible. Cuts only land on `boundaries` (the Y right after a whole
 * section — see Layout.markBoundary), never through a section. The fewest
 * images comes from packing sections greedily; evening them out is a search
 * for the smallest height cap that still needs no more images than that.
 */
export function choosePartCuts(boundaries: number[], totalHeight: number, maxHeight = MAX_PART_HEIGHT): number[] {
  if (totalHeight <= maxHeight) return [];
  const candidates = Array.from(new Set(boundaries.filter((b) => b > 0 && b < totalHeight))).sort((a, b) => a - b);
  const fewest = greedyCuts(candidates, totalHeight, maxHeight);
  const parts = fewest.length + 1;
  let lo = Math.ceil(totalHeight / parts);
  let hi = maxHeight;
  let best = fewest;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    const cuts = greedyCuts(candidates, totalHeight, mid);
    if (cuts.length + 1 <= parts) {
      best = cuts;
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }
  return best;
}

/**
 * The same graphic as drawRecapGraphic, but sliced into as many separate
 * canvases as it takes for each to be short enough (see MAX_PART_HEIGHT) to
 * display in full inline in a chat app that bubble-collapses very tall
 * images behind a "tap to view" instead of showing them outright (iMessage
 * in particular) — fewer when fewer sections are included. Cuts only ever
 * land between whole sections (see choosePartCuts), so every piece still
 * reads as a complete, self-contained graphic rather than a section sliced
 * in half. Each canvas is painted
 * against the exact same background gradient the single-image graphic
 * would use for that same vertical stretch, so the pieces still look like
 * one continuous picture if someone lines them back up. A graphic that
 * already fits comes back as a single canvas.
 */
export async function drawRecapGraphicParts(
  body: string,
  model: RecapModel | null,
  matchups: RecapGraphicExtras = {}
): Promise<HTMLCanvasElement[]> {
  const { header, restBody, gctx } = await prepareGraphic(body, model, matchups);

  const measureCtx = document.createElement("canvas").getContext("2d");
  if (!measureCtx) throw new Error("Couldn't measure the graphic — canvas isn't supported here.");
  const boundaries: number[] = [];
  const totalHeight = runLayout(measureCtx, header, model, restBody, matchups, gctx, false, boundaries);

  const cuts = choosePartCuts(boundaries, totalHeight);
  const edges = [0, ...cuts, totalHeight];

  const scale = 2;
  const canvases: HTMLCanvasElement[] = [];
  for (let i = 0; i < edges.length - 1; i++) {
    const top = edges[i];
    const bottom = edges[i + 1];
    const canvas = document.createElement("canvas");
    canvas.width = WIDTH * scale;
    canvas.height = (bottom - top) * scale;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Couldn't draw the graphic — canvas isn't supported here.");
    ctx.scale(scale, scale);
    // Shifts this part's slice of the whole [0, totalHeight) drawing down
    // to the canvas's own origin — everything outside [top, bottom) then
    // simply falls outside this (much shorter) canvas and is never
    // rendered, no per-shape clipping logic needed.
    ctx.translate(0, -top);

    const grad = ctx.createLinearGradient(0, 0, 0, totalHeight);
    grad.addColorStop(0, COLOR.bgTop);
    grad.addColorStop(1, COLOR.bgBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, WIDTH, totalHeight);

    runLayout(ctx, header, model, restBody, matchups, gctx, true);
    canvases.push(canvas);
  }
  return canvases;
}
