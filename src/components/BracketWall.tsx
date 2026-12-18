"use client";

import { useEffect, useImperativeHandle, useRef, useState } from "react";
import { BRACKET, CfpTeam, formatBracketPoints, pickWorth, ROUND_LABEL, ROUND_POINTS, slotChance, SlotSide, SlotView, slotWorth } from "@/lib/cfp-bracket";

// The playoff's bracket as it's drawn on the back wall, in its own px (scaled to the wall): tall, its rounds in columns
// from left to right — the first round, the quarterfinals, the semifinals, the championship — each game its two teams,
// a row each, stacked down its column. The first round's a size smaller than the rest. Each game's two rows are joined at
// their right by a bracket's bar, and from its middle a line runs on to the row its winner fills in the next round. Each
// first-round game sits beside the quarterfinal its winner goes to, level with the row it fills (the top seed waiting in
// the other); each later game midway between the two it's fed by.
const ROW_H = 28;
const FR_ROW_H = 22;
const BOX_W = 150;
const FR_W = 122;
const COL_GAP = 52;
const HEAD = 24;
/** Where the first quarterfinal's middle sits, and how far apart the quarterfinals are. */
const QF_TOP = HEAD + 44;
const QF_STEP = 150;
const NOTE = 16;
/** Each round's column: its left, and how wide its games are. */
const COLUMNS = [
  { x: 0, w: FR_W },
  { x: FR_W + COL_GAP, w: BOX_W },
  { x: FR_W + BOX_W + 2 * COL_GAP, w: BOX_W },
  { x: FR_W + 2 * BOX_W + 3 * COL_GAP, w: BOX_W },
];
export const BRACKET_W = COLUMNS[3].x + BOX_W;
const qfY = (i: number) => QF_TOP + i * QF_STEP;
export const BRACKET_H = qfY(3) + ROW_H / 2 + FR_ROW_H + NOTE + 12;

/** Where each slot's game is: its left, its middle, how wide it is, and how tall each of its two rows. */
export interface SlotBox {
  x: number;
  cy: number;
  w: number;
  row: number;
}
const fr = (i: number): SlotBox => ({ x: COLUMNS[0].x, cy: qfY(i) + ROW_H / 2, w: FR_W, row: FR_ROW_H });
const later = (col: number, cy: number): SlotBox => ({ x: COLUMNS[col].x, cy, w: BOX_W, row: ROW_H });
export const SLOT_BOX: Record<string, SlotBox> = {
  FR1: fr(0),
  FR2: fr(1),
  FR3: fr(2),
  FR4: fr(3),
  QF1: later(1, qfY(0)),
  QF2: later(1, qfY(1)),
  QF3: later(1, qfY(2)),
  QF4: later(1, qfY(3)),
  SF1: later(2, (qfY(0) + qfY(1)) / 2),
  SF2: later(2, (qfY(2) + qfY(3)) / 2),
  F: later(3, (qfY(0) + qfY(3)) / 2),
};

/** What a starred number's worth (see TeamRow): said under the bracket, after its star. */
export const BEFORE_ODDS = `Even odds till there's a line. A right pick pays its round's ${Object.values(ROUND_POINTS).join(" · ")} points × its team's chance of losing, at kickoff.`;

/** The star by a number, up at its top right. */
export function Star() {
  return (
    <span aria-hidden className="relative -top-[0.6em] ml-px text-[0.85em] leading-none">
      *
    </span>
  );
}

/** The round names over the columns. */
const COLUMN_HEADS = [ROUND_LABEL.first, ROUND_LABEL.quarter, ROUND_LABEL.semi, ROUND_LABEL.final];

/** The lines joining each game to the next, as [x1, y1, x2, y2] runs in the bracket's px: each game's bar at its right,
 * joining its two rows (but the championship's), and from its middle the line on to the row its winner fills. */
export function bracketLines(): [number, number, number, number][] {
  const lines: [number, number, number, number][] = [];
  const barX = (box: SlotBox) => box.x + box.w + 8;
  // (The championship's leads on to no game: no bar.)
  for (const slot of BRACKET.filter((s) => s.round !== "final")) {
    const box = SLOT_BOX[slot.id];
    const [top, bottom, x] = [box.cy - box.row / 2, box.cy + box.row / 2, barX(box)];
    // ] — out from each row, and down between them.
    lines.push([box.x + box.w + 2, top, x, top], [box.x + box.w + 2, bottom, x, bottom], [x, top, x, bottom]);
  }
  for (const slot of BRACKET) {
    const to = SLOT_BOX[slot.id];
    slot.from.forEach((from, i) => {
      if (typeof from === "number") return;
      const box = SLOT_BOX[from];
      // From the feeding game's bar, across to this game's row the winner fills.
      const [startX, endX] = [barX(box), to.x - 2];
      const rowY = to.cy + (i === 0 ? -1 : 1) * (to.row / 2);
      if (rowY === box.cy) {
        lines.push([startX, box.cy, endX, rowY]);
        return;
      }
      const midX = (startX + endX) / 2;
      lines.push([startX, box.cy, midX, box.cy], [midX, box.cy, midX, rowY], [midX, rowY, endX, rowY]);
    });
  }
  return lines;
}
const LINES = bracketLines();

/** How much bigger than its own px the bracket's drawn on the wall, at the least — and the most. */
const ZOOM = 1.35;
const ZOOM_MAX = 1.8;

/** What part of the bracket's in view on the wall, in the bracket's px. */
export interface BracketViewport {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface BracketWallHandle {
  /** Brings the bracket's point (`x`, `y`) to the middle of the wall, as far as it'll scroll. */
  centerOn: (x: number, y: number, smooth?: boolean) => void;
}

/** A kickoff, short: "1/1 12:20" (month/day, then the hour on the 12-hour clock). */
export function dateLabel(at: number | null): string {
  if (at === null) return "";
  const d = new Date(at);
  return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/**
 * The bracket on the back wall: as wide as the wall, within limits, scrolling down it (and across, where it's too
 * narrow) — telling `onViewport` what's in view as it does, for the floor's map
 * of it. A team in a game still to kick off is picked to win it by a tap (`onPick`), when `canPick`. Under it, scrolling
 * with it, `footer` — across the wall's width, wherever it's scrolled across.
 */
export function BracketWall({
  slots,
  canPick,
  onPick,
  onViewport,
  handle,
  footer,
  tiebreaker,
}: {
  slots: Map<string, SlotView>;
  canPick: boolean;
  onPick: (slotId: string, teamId: string) => void;
  onViewport: (view: BracketViewport) => void;
  handle: React.Ref<BracketWallHandle>;
  footer?: React.ReactNode;
  /** The championship's total points, as guessed (see Tiebreaker): open to change while `editable`. */
  tiebreaker?: { value: string; editable: boolean; onChange: (value: string) => void };
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const measure = () => setBox((was) => (was && was.width === el.clientWidth && was.height === el.clientHeight ? was : { width: el.clientWidth, height: el.clientHeight }));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  // The footer's height: the bracket's centred in what's left over it.
  const foot = useRef<HTMLDivElement>(null);
  const [footH, setFootH] = useState(0);
  const hasFooter = footer !== undefined;
  useEffect(() => {
    const el = foot.current;
    if (!el) return;
    const measure = () => setFootH(el.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasFooter]);
  // Zoomed in, for teams big enough to tap: as wide as the wall where that's bigger still (up to ZOOM_MAX), else
  // scrolling across it — and, however tall that makes it, down.
  const scale = box ? Math.max(ZOOM, Math.min(box.width / BRACKET_W, ZOOM_MAX)) : ZOOM;
  const [w, h] = [BRACKET_W * scale, BRACKET_H * scale];
  // Centred where it's smaller than the wall.
  const pad = box ? { x: Math.max(0, (box.width - w) / 2), y: Math.max(0, (box.height - h - footH) / 2) } : { x: 0, y: 0 };

  const report = useRef(onViewport);
  useEffect(() => {
    report.current = onViewport;
  });
  useEffect(() => {
    const el = scroller.current;
    if (!el || !box) return;
    let frame = 0;
    const tell = () => {
      frame = 0;
      report.current({
        left: Math.max(0, (el.scrollLeft - pad.x) / scale),
        top: Math.max(0, (el.scrollTop - pad.y) / scale),
        width: Math.min(BRACKET_W, el.clientWidth / scale),
        height: Math.min(BRACKET_H, el.clientHeight / scale),
      });
    };
    tell();
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(tell);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [box, scale, pad.x, pad.y]);

  useImperativeHandle(
    handle,
    () => ({
      centerOn: (x, y, smooth = false) => {
        const el = scroller.current;
        if (!el) return;
        el.scrollTo({ left: pad.x + x * scale - el.clientWidth / 2, top: pad.y + y * scale - el.clientHeight / 2, behavior: smooth ? "smooth" : "auto" });
      },
    }),
    [scale, pad.x, pad.y]
  );

  return (
    <div
      ref={scroller}
      className="absolute inset-0 overflow-auto overscroll-contain [scrollbar-width:none] [touch-action:pan-x_pan-y] [&::-webkit-scrollbar]:hidden"
    >
      <div className="relative" style={{ width: w + 2 * pad.x, height: h + 2 * pad.y }}>
        <div className="absolute origin-top-left" style={{ left: pad.x, top: pad.y, width: BRACKET_W, height: BRACKET_H, transform: `scale(${scale})` }}>
          {COLUMN_HEADS.map((label, col) => (
            <span
              key={col}
              className="absolute top-0 text-center text-[0.625rem] font-bold uppercase tracking-wide text-ink-muted"
              style={{ left: COLUMNS[col].x, width: COLUMNS[col].w }}
            >
              {label}
            </span>
          ))}
          <svg className="absolute inset-0 overflow-visible" width={BRACKET_W} height={BRACKET_H} aria-hidden>
            {LINES.map(([x1, y1, x2, y2], i) => (
              <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--ink-muted)" strokeWidth={1} />
            ))}
          </svg>
          <Champion view={slots.get("F")} />
          {tiebreaker ? <Tiebreaker view={slots.get("F")} {...tiebreaker} /> : null}
          {BRACKET.map((slot) => {
            const view = slots.get(slot.id);
            return view ? <GameBox key={slot.id} view={view} canPick={canPick} onPick={(teamId) => onPick(slot.id, teamId)} /> : null;
          })}
        </div>
      </div>
      {hasFooter ? (
        <div ref={foot} className="sticky left-0 flex items-end justify-between gap-3 pb-1 pt-2" style={{ width: box?.width }}>
          {footer}
        </div>
      ) : null}
    </div>
  );
}

/** Over the championship: who won it — or, till then, who you've picked to. */
function Champion({ view }: { view: SlotView | undefined }) {
  const team = view?.winner ?? view?.pick ?? null;
  const box = SLOT_BOX.F;
  const height = 96;
  return (
    <div className="absolute flex flex-col items-center gap-1 text-center" style={{ left: box.x, width: box.w, top: box.cy - box.row - height - 22, height }}>
      <span className="text-[0.5625rem] font-bold uppercase tracking-wide text-ink-muted">{view?.winner ? "Champion" : "Your champion"}</span>
      {team ? (
        <span className="flex min-h-0 flex-1 flex-col items-center justify-center gap-1">
          <TeamLogo team={team} size={40} />
          <span className="text-xs font-extrabold uppercase tracking-wide text-ink-primary">{team.name}</span>
        </span>
      ) : (
        <span className="flex flex-1 items-center text-[0.625rem] text-ink-muted">Pick the championship</span>
      )}
    </div>
  );
}

/**
 * A team's logo, on a faint light in the ink — white on the dark theme, black on the light — just the size of the
 * logo's place, so a logo all black (or all white) still shows against the wall.
 */
/**
 * Under the championship, small: the tiebreaker — its two teams (as they stand, or as your picks have them), and the
 * total points you guess they'll score between them, under TOTAL. Closest wins a tie in the standings.
 */
function Tiebreaker({ view, value, editable, onChange }: { view: SlotView | undefined; value: string; editable: boolean; onChange: (value: string) => void }) {
  const box = SLOT_BOX.F;
  const [a, b] = (view?.sides ?? []).map((s) => (s.actual ?? s.picked)?.abbr || "TBD");
  return (
    <div className="absolute flex flex-col gap-1 px-1.5" style={{ left: box.x, width: box.w, top: box.cy + box.row + 18 }}>
      <span className="flex items-baseline justify-between gap-2 text-[0.5625rem] font-bold uppercase tracking-wide text-ink-muted">
        Tiebreaker
        <span aria-hidden className="w-12 text-center">
          Total
        </span>
      </span>
      <label className="flex items-center gap-2 text-[0.625rem] uppercase tracking-wide text-ink-secondary" title="The championship's total points, both teams together">
        <span className="min-w-0 flex-1 truncate">
          {a ?? "TBD"} · {b ?? "TBD"}
        </span>
        <input
          inputMode="numeric"
          value={value}
          disabled={!editable}
          maxLength={3}
          aria-label="Tiebreaker: the championship's total points"
          onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 3))}
          className="w-12 border border-ink-muted/60 bg-page/70 px-1 py-0.5 text-right text-[0.6875rem] normal-case tabular-nums text-ink-primary placeholder:text-ink-muted focus:border-ink-primary focus:outline-none disabled:opacity-60"
        />
      </label>
    </div>
  );
}

function TeamLogo({ team, size }: { team: CfpTeam; size: number }) {
  const inset = Math.max(1, Math.round(size / 16));
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-[3px] bg-[color-mix(in_srgb,var(--ink-primary)_13%,transparent)] shadow-[0_0_4px_color-mix(in_srgb,var(--ink-primary)_18%,transparent)]"
      style={{ width: size, height: size }}
    >
      {team.logo ? (
        // eslint-disable-next-line @next/next/no-img-element -- ESPN's own logo, on a static export
        <img src={team.logo} alt="" width={size - 2 * inset} height={size - 2 * inset} draggable={false} className="object-contain" style={{ width: size - 2 * inset, height: size - 2 * inset }} />
      ) : null}
    </span>
  );
}

/** A game: its two teams, a row each — floating on the wall, no box round them — and over it, its bowl at the left and
 * when it kicks off (or how it stands) at the right. */
function GameBox({ view, canPick, onPick }: { view: SlotView; canPick: boolean; onPick: (teamId: string) => void }) {
  const box = SLOT_BOX[view.slot.id];
  const game = view.game;
  const live = game?.state === "in";
  // Its bowl (the round's name over its column already), and when it kicks off — or how it stands.
  const bowl = game && game.name !== ROUND_LABEL[view.slot.round] ? game.name : "";
  const when = game ? (game.state === "pre" ? dateLabel(game.at) : game.status) : "";
  return (
    <div className="absolute" style={{ left: box.x, top: box.cy - box.row, width: box.w }}>
      {bowl || when ? (
        <div className="absolute inset-x-0 bottom-full mb-1 flex items-baseline justify-between gap-2 px-1.5 text-[0.5625rem] leading-none">
          <span className="min-w-0 truncate text-ink-muted" title={bowl}>
            {bowl}
          </span>
          <span className={`shrink-0 tabular-nums ${live ? "font-bold text-ink-primary" : "text-ink-muted"}`}>{when}</span>
        </div>
      ) : null}
      <div className="flex flex-col">
        {view.sides.map((side, i) => (
          <TeamRow key={i} side={side} view={view} canPick={canPick} onPick={onPick} small={box.row < ROW_H} />
        ))}
      </div>
    </div>
  );
}

/**
 * One of a game's teams: the one in it — or, till that's known, the one your picks put there, faint — its seed, logo
 * and name, and its score once it's on. Till then, with odds to go by, what picking it is worth (+7: the bigger the
 * underdog, the more), at its right edge — or, with no odds yet, what it's worth at even odds, starred (see
 * BEFORE_ODDS); your pick, once it's won, what it scored. Your pick to win the game is marked by a light fading out
 * from its left: in the good color once it has, the bad once it can't. Tapped, while the game's still to kick off, it's your
 * pick — or, your pick already, it's taken off.
 */
function TeamRow({ side, view, canPick, onPick, small }: { side: SlotSide; view: SlotView; canPick: boolean; onPick: (teamId: string) => void; small: boolean }) {
  const team = side.actual ?? side.picked;
  const yours = !side.actual && !!side.picked;
  const game = view.game;
  const score = side.actual && game ? (game.sides.find((s) => s.team?.id === side.actual!.id)?.score ?? null) : null;
  const picked = !!team && view.pick?.id === team.id;
  const lost = !!view.winner && !!side.actual && view.winner.id !== side.actual.id;
  const won = !!view.winner && view.winner.id === side.actual?.id;
  const color = picked ? (view.right === true ? "var(--status-good)" : view.right === false ? "var(--status-critical)" : "var(--ink-primary)") : null;
  const tappable = canPick && view.open && !!team;
  const seed = team?.seed ?? (typeof side.from === "number" ? side.from : null);
  // What picking it's worth (with odds to go by, the game still to be played), or what your pick scored.
  const chance = side.actual ? slotChance(view, side.actual.id) : null;
  const worth = side.actual && (chance !== null || (picked && view.right === true)) ? slotWorth(view, side.actual.id) : null;
  const scored = picked && view.right === true;
  const shownWorth = worth !== null && (scored || (!view.winner && game?.state !== "post")) ? worth : null;
  // No odds yet (and nothing scored): what it's worth at even odds — half its round's points, the two sides adding up
  // to them, as a first-round game's do.
  const roundWorth = shownWorth === null && team && chance === null && !view.winner && game?.state !== "post" ? pickWorth(view.slot.round, null) : null;
  return (
    <button
      type="button"
      disabled={!tappable}
      onClick={() => team && onPick(team.id)}
      aria-pressed={tappable ? picked : undefined}
      aria-label={team ? `${team.name}${picked ? ", your pick" : ""}${chance !== null ? `, ${Math.round(chance * 100)}% to win` : ""}${shownWorth !== null ? `, worth ${formatBracketPoints(shownWorth)}` : roundWorth !== null ? `, worth ${roundWorth} before odds` : ""}` : "To be decided"}
      title={team && chance !== null ? `${Math.round(chance * 100)}% to win · a right pick's worth ${formatBracketPoints(worth ?? 0)}` : undefined}
      className={`relative flex items-center gap-1.5 px-1.5 text-left leading-none transition-colors ${small ? "text-[0.625rem]" : "text-[0.75rem]"} ${
        tappable ? "cursor-pointer hover:bg-[color-mix(in_srgb,var(--ink-primary)_10%,transparent)] active:scale-[0.98]" : "cursor-default"
      }`}
      style={{
        height: small ? FR_ROW_H : ROW_H,
        ...(color ? { background: `linear-gradient(90deg, color-mix(in srgb, ${color} 18%, transparent), transparent 75%)` } : {}),
      }}
    >
      <span className="w-3.5 shrink-0 text-right text-[0.5625rem] tabular-nums text-ink-muted">{seed ?? ""}</span>
      {team ? <TeamLogo team={team} size={small ? 14 : 18} /> : <span className="shrink-0" style={{ width: small ? 14 : 18 }} />}
      <span
        className={`min-w-0 flex-1 truncate uppercase tracking-wide ${
          !team ? "text-ink-muted" : yours ? "italic text-ink-muted" : lost ? "text-ink-muted" : won ? "font-extrabold text-ink-primary" : "font-semibold text-ink-primary"
        } ${picked && view.right === false ? "line-through" : ""}`}
      >
        {team ? team.abbr || team.name : "TBD"}
      </span>
      {score !== null ? <span className={`shrink-0 tabular-nums ${won ? "font-extrabold text-ink-primary" : "text-ink-secondary"}`}>{score}</span> : null}
      {shownWorth !== null ? (
        <span className={`shrink-0 text-[0.5625rem] tabular-nums ${scored ? "font-bold text-[var(--status-good)]" : "text-ink-muted"}`}>+{formatBracketPoints(shownWorth)}</span>
      ) : roundWorth !== null ? (
        <span className="shrink-0 text-[0.5625rem] tabular-nums text-ink-muted">
          +{roundWorth}
          <Star />
        </span>
      ) : null}
    </button>
  );
}
