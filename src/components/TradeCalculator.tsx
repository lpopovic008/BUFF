"use client";

import { useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { CalcPiece, TradeCalcFloorContext } from "@/components/FloorTradeCalc";
import { useRestOfSeason } from "@/hooks/useRestOfSeason";
import { FloatingList, FloatingOption, Select, type SelectOption } from "@/components/ui/Dropdown";
import { playSound } from "@/lib/sound";
import { useProMember } from "@/lib/billing";
import { TradeMonitor } from "@/hooks/useTradeMonitor";
import { abbreviateFirstName, ordinal } from "@/lib/format";
import { shownGrade, valueGrade } from "@/lib/player-values";
import { POSITION_TEXT_COLOR } from "@/lib/position-colors";
import { Crown } from "@/components/Crown";
import { CountUp } from "@/components/CountUp";
import { LIST_MOVE, listPosition } from "@/hooks/useListScroll";
import { useKeyboardOpen } from "@/hooks/useKeyboardOpen";
import { NEON_GRADIENT } from "@/lib/neon";
import { afterMoves, evenUps, MONITOR_POSITIONS, MonitorPlayer, PICK_TIERS, positionalNeeds, weighTrade, weighTrades } from "@/lib/trade-monitor";

/** A piece a team could trade: a player, or a future draft pick — and whose it is (none: a pick not yet anyone's). */
interface Piece {
  id: string;
  label: string;
  /** A player's position, or "PICK". */
  position: string;
  value: number | null;
  owner: number;
  player?: MonitorPlayer;
}

/** The owner a pick that's no one's in particular has: one landing early, in the middle or late, with no team picked. */
const ANY_TEAM = -1;
/** A pick that's no one's in particular is added as many times as it's wanted: each one its id, then `#` and a count. */
const baseId = (id: string) => id.split("#")[0];

const grade = (value: number) => shownGrade(valueGrade(value));

/**
 * Finding a piece to add by its name: typed, every match offered under it as it's typed (names starting with it first,
 * then any with it in them), the first taken with Enter. Focused before anything's typed, every one there is to add,
 * most valuable first. Offered as every dropdown's options are (see FloatingList), as many at once as there's room for
 * under it, the rest scrolled to.
 */
function PieceSearch({
  pool,
  label,
  onAdd,
  autoFocus = false,
  onLeave,
}: {
  pool: Piece[];
  label: string;
  onAdd: (id: string) => void;
  /** Focused as soon as it's shown (opened from a team's "+"). */
  autoFocus?: boolean;
  /** Left with nothing typed: put it away. */
  onLeave?: () => void;
}) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [lit, setLit] = useState(0);
  const listId = useId();
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const offered = useMemo(() => {
    const typed = text.trim().toLowerCase();
    if (!typed) return pool;
    const words = (p: Piece) => p.label.toLowerCase();
    const starts = pool.filter((p) => words(p).startsWith(typed) || words(p).split(" ").some((w) => w.startsWith(typed)));
    const within = pool.filter((p) => !starts.includes(p) && words(p).includes(typed));
    return [...starts, ...within];
  }, [pool, text]);
  // The one lit from the keyboard's arrows kept in sight as it moves down the list — by scrolling the list alone. (Not
  // scrollIntoView, which scrolls the page too to bring it into view; nor when it's lit by a touch, as a finger
  // scrolling the list on a phone lights what it lands on.)
  const fromKeys = useRef(false);
  useEffect(() => {
    if (!open || !fromKeys.current) return;
    fromKeys.current = false;
    const list = document.getElementById(listId);
    const option = list?.children[lit] as HTMLElement | undefined;
    if (!list || !option) return;
    if (option.offsetTop < list.scrollTop) list.scrollTop = option.offsetTop;
    else if (option.offsetTop + option.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = option.offsetTop + option.offsetHeight - list.clientHeight;
  }, [lit, open, listId]);
  const add = (piece: Piece | undefined) => {
    if (!piece) return;
    // The sound of something added (as a player picked out in Starters by Game makes), however it's picked.
    playSound("toggleOn");
    onAdd(piece.id);
    setText("");
    setLit(0);
    // Put away once one's added (typing brings it back), so it isn't left over what's under it.
    setOpen(false);
  };
  return (
    <div ref={setBox} className="relative">
      <input
        type="search"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setLit(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          // Put away a moment after it's left — so a tap that left it lands where it was aimed before what's under it
          // moves up into its place.
          if (!text.trim() && onLeave) window.setTimeout(onLeave, 200);
        }}
        autoFocus={autoFocus}
        onKeyDown={(e) => {
          if (e.key === "Escape") return setOpen(false);
          if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Enter") return;
          e.preventDefault();
          fromKeys.current = e.key !== "Enter";
          if (e.key === "ArrowDown") setLit((i) => Math.min(offered.length - 1, i + 1));
          else if (e.key === "ArrowUp") setLit((i) => Math.max(0, i - 1));
          else add(offered[lit]);
        }}
        placeholder="Player or pick"
        aria-label={label}
        aria-controls={listId}
        aria-expanded={open}
        role="combobox"
        aria-autocomplete="list"
        className="w-full min-w-0 border-b border-border bg-transparent py-1 text-xs text-ink-primary outline-none placeholder:text-ink-muted focus:border-ink-primary"
      />
      <FloatingList anchor={box} open={open && offered.length > 0} onClose={() => setOpen(false)} id={listId} label={label} takeFocus={false} maxHeight={480}>
        {offered.map((p, i) => (
          <FloatingOption
            key={p.id}
            lit={i === lit}
            keepFocus
            // (Its sound's made by add, a key's Enter too.)
            sound="none"
            onSelect={() => add(p)}
            onPointerEnter={() => setLit(i)}
            note={
              <span className="flex items-center gap-1.5">
                {p.player ? <span className={`text-[0.625rem] font-semibold uppercase ${i === lit ? "" : (POSITION_TEXT_COLOR[p.position] ?? "text-ink-muted")}`}>{p.position}</span> : null}
                <span className="tabular-nums">{p.value != null ? grade(p.value) : "–"}</span>
              </span>
            }
            className="font-bold"
          >
            {p.label}
          </FloatingOption>
        ))}
      </FloatingList>
    </div>
  );
}

/**
 * A side's team, picked in a circle in the middle of its column: empty with its side's letter in it (`letter`) until
 * one's picked, then its
 * team's logo (its initial, with none), its name under it. A tap on it picks from the league's teams (as a dropdown
 * does). `shown`: the team in it — picked, or taken to be yours (see TradeCalculator).
 */
function TeamCircle({
  label,
  letter,
  shown,
  value,
  onPick,
  options,
  blank,
  blankClass,
  mineClass = "text-ink-primary",
  onRemove,
  crowned = false,
  neon = false,
  onAddClick,
}: {
  label: string;
  /** The side's letter: A, B, C… */
  letter: string;
  shown: { name: string; logo: string | null; mine?: boolean } | null;
  value: number | null;
  onPick: (rosterId: number | null) => void;
  options: SelectOption<number>[];
  /** What "no team picked" reads as in the list — and its look there (your own team's, lit). */
  blank: string;
  blankClass?: string;
  /** Your own team's name's look (lit, in place of a "you" by it). */
  mineClass?: string;
  /** Taking the side out of the trade (with three sides or more). */
  onRemove?: () => void;
  /** Ahead in value: a crown sat on its circle (see Crown) — in the neon for a Commish Pro member (`neon`). */
  crowned?: boolean;
  neon?: boolean;
  /** Adding to what it gives, from a "+" at the circle's bottom right (under its ×). */
  onAddClick?: () => void;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const logo = shown?.logo && failed !== shown.logo ? shown.logo : null;
  return (
    <div className="flex min-w-0 flex-col items-center gap-1 pb-1 pt-6">
      <div className="relative">
        <span
          className={`flex h-12 w-12 items-center justify-center overflow-hidden rounded-full border-[1.5px] ${
            shown ? "border-ink-primary" : "border-ink-muted text-ink-muted"
          }`}
          aria-hidden
        >
          {shown ? (
            logo ? (
              // eslint-disable-next-line @next/next/no-img-element -- a remote Sleeper avatar on a static export
              <img src={logo} alt="" className="h-full w-full object-cover" onError={() => setFailed(logo)} />
            ) : (
              <span className="text-lg font-extrabold uppercase text-ink-primary">{shown.name.charAt(0)}</span>
            )
          ) : (
            <span className="text-lg font-extrabold leading-none">{letter}</span>
          )}
        </span>
        {/* The league's teams, opened by a tap anywhere on the circle. */}
        <Select<number | "">
          aria-label={label}
          value={value ?? ""}
          options={[{ value: "", label: blank, className: blankClass }, ...options]}
          onChange={(v) => onPick(v === "" ? null : v)}
          align="center"
          chevron={false}
          className="absolute inset-0 cursor-pointer rounded-full opacity-0"
        />
        {/* Ahead: its crown, worn on the circle as on a head — 40px wide, most of the circle's 48, its band over the
            circle's top with its ends on the circle's sides — and tipped a little, round the circle's middle so it stays
            on. (Its band's ends are 35px apart, so they're on the circle 8px down it; they're 32.5px down the crown, so
            its top's 24.5px over the circle's, and the circle's middle 48.5px down it.) */}
        {crowned ? (
          <span
            className="pointer-events-none absolute left-1/2 top-[-24.5px] -ml-[20px] block h-[34.1px] w-[40px] -rotate-[10deg]"
            style={{ transformOrigin: "20px 48.5px" }}
            title="Ahead in value"
          >
            <Crown neon={neon} className="block h-full w-full" />
          </span>
        ) : null}
        {/* Taking the side out, at the circle's bottom left (a red ×); adding to what it gives, at its bottom right (a
            green +) — each a little way off it, its arms thick. */}
        {onRemove ? (
          <button
            type="button"
            onClick={onRemove}
            aria-label={`Take ${shown?.name ?? `Side ${letter}`} out of the trade`}
            className="absolute -bottom-1.5 -left-2.5 flex h-6 w-6 items-center justify-center text-status-critical hover:brightness-125"
          >
            <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden>
              <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke="currentColor" strokeWidth={3.2} strokeLinecap="round" />
            </svg>
          </button>
        ) : null}
        {onAddClick ? (
          <button
            type="button"
            onClick={onAddClick}
            aria-label={`Add to what ${shown?.name ?? `Side ${letter}`} gives`}
            className="absolute -bottom-1.5 -right-2.5 flex h-6 w-6 items-center justify-center text-status-good hover:brightness-125"
          >
            <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden>
              <path d="M8 2.5v11M2.5 8h11" stroke="currentColor" strokeWidth={3.2} strokeLinecap="round" />
            </svg>
          </button>
        ) : null}
      </div>
      {shown ? (
        <span className={`max-w-full truncate text-[0.625rem] font-bold uppercase tracking-wide ${shown.mine ? mineClass : "text-ink-primary"}`}>{shown.name}</span>
      ) : null}
    </div>
  );
}

/** Where a side's piece goes, among the trade's other sides (by their keys) — none yet — shown with three sides or more. */
interface Destination {
  to: number | null;
  /** Each other side: its name, its team's logo, and the letter in its circle without one (its team's initial, or with
   * no team, the side's own letter). */
  options: { key: number; name: string; logo: string | null; initial: string; className?: string }[];
  onMove: (to: number) => void;
  /** Its list dropped down at once (the piece just added). */
  openNow: boolean;
}

/**
 * Where a piece goes, picked in a small circle at the right of its row, as a side's team is (see TeamCircle): empty
 * with an arrow in it until it's picked, then that side's team's logo (its initial, with none). A tap on it picks.
 */
function DestinationCircle({ dest, label }: { dest: Destination; label: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  const shown = dest.options.find((o) => o.key === dest.to) ?? null;
  const logo = shown?.logo && failed !== shown.logo ? shown.logo : null;
  return (
    <span className="relative shrink-0" title={shown ? `To ${shown.name}` : "Where it goes"}>
      <span
        className={`flex h-7 w-7 items-center justify-center overflow-hidden rounded-full border-[1.5px] ${shown ? "border-ink-primary" : "border-ink-muted text-ink-muted"}`}
        aria-hidden
      >
        {shown ? (
          logo ? (
            // eslint-disable-next-line @next/next/no-img-element -- a remote Sleeper avatar on a static export
            <img src={logo} alt="" className="h-full w-full object-cover" onError={() => setFailed(logo)} />
          ) : (
            <span className="text-xs font-extrabold uppercase text-ink-primary">{shown.initial}</span>
          )
        ) : (
          <span className="text-sm leading-none">→</span>
        )}
      </span>
      <Select<number>
        aria-label={label}
        value={dest.to}
        options={dest.options.map((o) => ({ value: o.key, label: `To ${o.name}`, className: o.className }))}
        onChange={dest.onMove}
        align="end"
        chevron={false}
        autoOpen={dest.openNow}
        className="absolute inset-0 cursor-pointer rounded-full opacity-0"
      />
    </span>
  );
}

/**
 * One side of a trade between two, a column of its own: its team in the middle at its top, what it gives under it —
 * each piece's name (a tap on it takes it out), its position and its value — and KTC's added value it's due; the search
 * to add more over them while it's open (from its circle's "+"). (Among three or more, see TeamBlock.)
 */
function Side({
  team,
  adding,
  onAddDone,
  pieces,
  pool,
  label,
  added,
  onAdd,
  onRemove,
  hold,
}: {
  /** The side's team to pick, over the rest. */
  team: React.ReactNode;
  /** The search to add to what it gives, opened from its circle's "+" — and put away (`onAddDone`). */
  adding: boolean;
  onAddDone: () => void;
  pieces: Piece[];
  pool: Piece[];
  label: string;
  /** KTC's added value this side's due on top of its pieces (see weighTrades), shown as a line of its own. */
  added: number;
  onAdd: (id: string) => void;
  onRemove: (id: string) => void;
  /** Its values held where they are, not yet counting up, while the keyboard's up (see CountUp). */
  hold: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      {/* Its team in the middle of its column, the search under it while it's open. */}
      {team}
      {adding ? <PieceSearch pool={pool} label={label} onAdd={onAdd} autoFocus onLeave={onAddDone} /> : null}
      <ul className="flex flex-col">
        {pieces.map((p) => (
          <li key={p.id} className="flex items-center gap-1.5 py-1">
            <button
              type="button"
              onClick={() => onRemove(p.id)}
              title={`${p.label} — tap to take out`}
              aria-label={`Take ${p.label} out`}
              className="min-w-0 flex-1 truncate text-left text-xs font-bold text-ink-primary hover:line-through"
            >
              {p.label}
            </button>
            {p.player ? <span className={`shrink-0 text-[0.625rem] font-semibold uppercase ${POSITION_TEXT_COLOR[p.position] ?? "text-ink-muted"}`}>{p.position}</span> : null}
            <span className="w-6 shrink-0 text-right text-xs font-extrabold tabular-nums text-ink-primary">{p.value != null ? <CountUp value={grade(p.value)} hold={hold} /> : "–"}</span>
          </li>
        ))}
        {/* KTC's adjustment, as its calculator shows it: a line under the pieces, for fewer, better ones. */}
        {added > 0 ? (
          <li className="flex items-center gap-1.5 py-1" title="KTC's value adjustment: fewer, better pieces are worth more than the plain sum">
            <span className="min-w-0 flex-1 truncate text-xs text-ink-secondary">
              <span className="font-extrabold text-status-good">+</span> Value adjustment
            </span>
            <span className="w-6 shrink-0 text-right text-xs font-extrabold tabular-nums text-status-good">
              <CountUp value={grade(added)} hold={hold} />
            </span>
          </li>
        ) : null}
      </ul>
    </div>
  );
}

/**
 * A team in a trade among three or more, as a block of its own: its circle at the left (a "+" on it to add more);
 * beside it, what it gives — each piece's name (a tap on it takes it out), its value, and where it goes (see
 * DestinationCircle) — with the search to add more under them while it's open; and at the right, the names of what it
 * gets from the others (a tap on one takes it out too).
 */
function TeamBlock({
  team,
  adding,
  onAddDone,
  pieces,
  gets,
  pool,
  label,
  added,
  destination,
  onAdd,
  onRemove,
  onRemoveGot,
  hold,
}: {
  /** The team to pick, at the block's left. */
  team: React.ReactNode;
  /** The search to add to what it gives, opened from its circle's "+" — and put away (`onAddDone`). */
  adding: boolean;
  onAddDone: () => void;
  pieces: Piece[];
  gets: Piece[];
  pool: Piece[];
  label: string;
  /** KTC's added value it's due on top of what it gives (see weighTrades), a line of its own under it. */
  added: number;
  destination: (p: Piece) => Destination;
  onAdd: (id: string) => void;
  onRemove: (id: string) => void;
  /** Taking out one of what it gets (from the team that gives it). */
  onRemoveGot: (id: string) => void;
  /** Its values held where they are, not yet counting up, while the keyboard's up (see CountUp). */
  hold: boolean;
}) {
  // A name as short as reads ("J. Jefferson"), to leave room beside it; a pick's as it is.
  const short = (p: Piece) => (p.player ? abbreviateFirstName(p.label) : p.label);
  // A name, a tap on which takes it out of the trade (from whichever team gives it).
  const name = (p: Piece, out: (id: string) => void) => (
    <button
      type="button"
      onClick={() => out(p.id)}
      title={`${p.label} — tap to take out`}
      aria-label={`Take ${p.label} out`}
      className="min-w-0 flex-1 truncate text-left text-xs font-bold text-ink-primary hover:line-through"
    >
      {short(p)}
    </button>
  );
  const worth = (p: Piece) => (
    <span className="w-6 shrink-0 text-right text-xs font-extrabold tabular-nums text-ink-primary">{p.value != null ? <CountUp value={grade(p.value)} hold={hold} /> : "–"}</span>
  );
  return (
    <div className="grid grid-cols-[4rem_minmax(0,1.25fr)_minmax(0,1fr)] items-start gap-x-2">
      {/* Its circle (its column as wide as it and its buttons, however long its team's name under it), its middle
          level with the middle of its first two rows (each 2.25rem: 2.25rem down, its top 0.75rem — and the room over
          it for a crown, 1.5rem, above that). */}
      <div className="-mt-3 min-w-0">{team}</div>
      {/* What it gives, where each goes, and the search to add more. */}
      <div className="flex min-w-0 flex-col">
        <ul className="flex flex-col">
          {pieces.map((p) => (
            <li key={p.id} className="flex items-center gap-1.5 py-1">
              {name(p, onRemove)}
              {worth(p)}
              <DestinationCircle dest={destination(p)} label={`Where ${p.label} goes`} />
            </li>
          ))}
          {added > 0 ? (
            <li className="flex items-center gap-1.5 py-1" title="KTC's value adjustment: fewer, better pieces are worth more than the plain sum">
              <span className="min-w-0 flex-1 truncate text-xs text-ink-secondary">
                <span className="font-extrabold text-status-good">+</span> Adjustment
              </span>
              <span className="w-6 shrink-0 text-right text-xs font-extrabold tabular-nums text-status-good">
                <CountUp value={grade(added)} hold={hold} />
              </span>
              <span className="w-7 shrink-0" aria-hidden />
            </li>
          ) : null}
        </ul>
        {adding ? <PieceSearch pool={pool} label={label} onAdd={onAdd} autoFocus onLeave={onAddDone} /> : null}
      </div>
      {/* What it gets: their names, a little way off where what it gives goes. */}
      <ul className="flex min-w-0 flex-col pl-2">
        {gets.map((p) => (
          <li key={p.id} className="flex h-9 items-center">
            {name(p, onRemoveGot)}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A ring of the color round a bar, a little off it: the neon's a ring of its gradient (cut out of a box of it), the
 * cyan a border — over the bar, so it doesn't move what's round it. */
function FairRing({ neon }: { neon: boolean }) {
  return neon ? (
    <span
      className="pointer-events-none absolute -inset-[3px] p-px"
      style={{ background: NEON_GRADIENT, WebkitMask: "linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)", WebkitMaskComposite: "xor", maskComposite: "exclude" }}
    />
  ) : (
    <span className="pointer-events-none absolute -inset-[3px] border border-accent" />
  );
}

/**
 * A trade, weighed in one bar: a section for each team, as wide as its share of all that changes hands — what it gets.
 * In each section its team's logo (or letter) and how far up or down it comes out (what it gets less what it gives);
 * under each, a week of the projected points of the players it gets. The team that comes out furthest up (`lit`) in
 * the neon for a Commish Pro member (`neon`), else the theme's cyan, the rest in the ink; every team fair (`fair`),
 * the whole bar ringed in the color instead.
 */
function TeamsBar({
  teams,
  lit,
  fair,
  neon,
  weeks,
  hold,
}: {
  teams: { key: number; letter: string; logo: string | null; gets: number; net: number; points: number | null }[];
  lit: number | null;
  fair: boolean;
  neon: boolean;
  weeks: number;
  hold: boolean;
}) {
  return (
    <div className="relative flex w-full min-w-0 gap-0.5">
      {teams.map((t, i) => (
        // Each as wide as its share (however little, room for what's in it).
        <div key={t.key} className="flex min-w-[3.75rem] flex-col gap-1" style={{ flex: `${Math.max(1, t.gets)} 1 0%` }}>
          <span
            className={`flex h-6 min-w-0 items-center gap-1 overflow-hidden px-1 text-page ${i === lit ? (neon ? "" : "bg-accent") : "bg-ink-primary"}`}
            style={i === lit && neon ? { background: NEON_GRADIENT } : undefined}
          >
            <BarBadge letter={t.letter} logo={t.logo} />
            <span className="truncate whitespace-nowrap text-xs font-extrabold tabular-nums">
              {t.net > 0 ? "+" : t.net < 0 ? "−" : ""}
              <CountUp value={Math.abs(t.net)} hold={hold} />
            </span>
          </span>
          {t.points != null && weeks > 0 ? (
            <span className="truncate whitespace-nowrap px-0.5 text-[0.625rem] font-bold tabular-nums text-ink-secondary">
              <CountUp value={t.points / weeks} digits={2} hold={hold} />
              /wk
            </span>
          ) : null}
        </div>
      ))}
      {fair ? (
        // (Round the bar alone, not the points under it.)
        <span className="pointer-events-none absolute inset-x-0 top-0 h-6">
          <FairRing neon={neon} />
        </span>
      ) : null}
    </div>
  );
}

/** A team in the eval bar: its logo in a little circle, or its letter. */
function BarBadge({ letter, logo }: { letter: string; logo: string | null }) {
  const [failed, setFailed] = useState<string | null>(null);
  const shown = logo && failed !== logo ? logo : null;
  return (
    <span className="flex h-4 w-4 shrink-0 items-center justify-center overflow-hidden rounded-full border border-current text-[0.5625rem] font-extrabold leading-none">
      {shown ? (
        // eslint-disable-next-line @next/next/no-img-element -- a remote Sleeper avatar on a static export
        <img src={shown} alt="" className="h-full w-full object-cover" onError={() => setFailed(shown)} />
      ) : (
        letter
      )}
    </span>
  );
}

/** How far the wall's pulled down past its top (px) for letting go to clear the trade. */
const PULL_TO_CLEAR_PX = 70;

/**
 * How far the wall a trade calculator's on (`root`'s list, see useListScroll) is pulled down past its top (px) — by
 * the list's own bounce (a phone's, or a mouse's drag), or by a finger dragging down while it's at its top (where a
 * browser doesn't bounce: `dragged`, for the wall to be moved down that far itself) — and on letting go that far or
 * more, `onClear` (none: nothing to clear).
 */
function usePullToClear(root: HTMLElement | null, onClear: (() => void) | null): { pull: number; dragged: number } {
  const [pull, setPull] = useState({ pull: 0, dragged: 0 });
  const clearRef = useRef(onClear);
  useEffect(() => {
    clearRef.current = onClear;
  });
  useEffect(() => {
    const list = root?.closest<HTMLElement>("[data-scroll-list]");
    if (!list) return;
    let finger: number | null = null;
    let dragged = 0;
    let most = 0;
    const read = () => {
      const bounced = Math.max(0, -listPosition(list), -list.scrollTop);
      const now = Math.max(bounced, dragged);
      most = Math.max(most, now);
      setPull({ pull: now, dragged });
    };
    const start = (e: TouchEvent) => {
      finger = list.scrollTop <= 0 ? e.touches[0].clientY : null;
      dragged = most = 0;
    };
    const move = (e: TouchEvent) => {
      if (finger === null) return;
      dragged = list.scrollTop <= 0 ? Math.max(0, (e.touches[0].clientY - finger) * 0.5) : 0;
      read();
    };
    const down = () => {
      most = 0;
    };
    const end = () => {
      if (most >= PULL_TO_CLEAR_PX) clearRef.current?.();
      finger = null;
      dragged = most = 0;
      setPull({ pull: 0, dragged: 0 });
    };
    list.addEventListener(LIST_MOVE, read);
    list.addEventListener("scroll", read, { passive: true });
    list.addEventListener("touchstart", start, { passive: true });
    list.addEventListener("touchmove", move, { passive: true });
    list.addEventListener("touchend", end);
    list.addEventListener("touchcancel", end);
    list.addEventListener("pointerdown", down);
    window.addEventListener("pointerup", end);
    return () => {
      list.removeEventListener(LIST_MOVE, read);
      list.removeEventListener("scroll", read);
      list.removeEventListener("touchstart", start);
      list.removeEventListener("touchmove", move);
      list.removeEventListener("touchend", end);
      list.removeEventListener("touchcancel", end);
      list.removeEventListener("pointerdown", down);
      window.removeEventListener("pointerup", end);
    };
  }, [root]);
  return pull;
}

/** Over the wall's top, as it's pulled down: what letting go will do — once it's pulled far enough, lit. */
function PullToClear({ pull, armed }: { pull: number; armed: boolean }) {
  if (pull < 8) return null;
  return (
    <span
      className={`pointer-events-none absolute inset-x-0 flex justify-center text-[0.625rem] font-extrabold uppercase tracking-wide ${armed ? "text-ink-primary" : "text-ink-muted"}`}
      style={{ top: -22, opacity: Math.min(1, pull / PULL_TO_CLEAR_PX) }}
    >
      {armed ? "Let go to clear" : "Pull to clear"}
    </span>
  );
}

/** A side of the trade: its team (none picked, anyone's), and what it gives — each piece and where it goes (a side's
 * key; none yet, among three or more, till it's picked). */
interface SideState {
  key: number;
  team: number | null;
  gives: { id: string; to: number | null }[];
}

/** The most sides a trade can have. */
const MOST_SIDES = 4;

/**
 * A trade among two or more sides in the league, weighed the way KTC's calculator weighs one: what each gives —
 * players and future picks — each side's value with the added value fewer, better pieces are due, and who comes out
 * ahead (or that it's fair). With three or more, each piece goes to the side picked under it, and the trade's weighed
 * one pair of sides at a time, as two-team swaps (see weighTrades). A team picked for a side narrows what it can give
 * to that team's own; with only the others' picked, the first side's is yours. With no teams picked, anyone in the
 * league can go on any side, found by name. With every side's team known, what it'd do to their rosters' ranks at
 * each position, and, between two, what would even it out. Cleared at the top right. In a room with a floor for it
 * (see TradeCalcFloorContext), what's in it stands on the floor too.
 */
export function TradeCalculator({
  monitor,
  stacked = false,
}: {
  monitor: TradeMonitor;
  /** In a column of its own: each team's position ranks one over the other, not side by side. */
  stacked?: boolean;
}) {
  const mine = monitor.teams.find((t) => t.mine);
  // Your own team's name lit wherever it's named — the theme's cyan, or the neon for a Commish Pro member.
  const member = useProMember();
  // While the keyboard's up (a phone's, adding players), the numbers hold; they count up once it's put away.
  const keyboard = useKeyboardOpen();
  const mineInk = member ? "pro-ink" : "text-accent";
  const nextKey = useRef(2);
  // Among three or more, the team whose search is open (from its circle's "+") — none.
  const [adding, setAdding] = useState<number | null>(null);
  const [sides, setSides] = useState<SideState[]>([
    { key: 0, team: null, gives: [] },
    { key: 1, team: null, gives: [] },
  ]);
  const teamName = (rosterId: number) => monitor.teams.find((t) => t.rosterId === rosterId)?.name ?? `Team ${rosterId}`;
  // Each side's team: its own, or for the first, with only the others' picked, yours (where you're on none of them).
  const ownersOf = (list: SideState[]) => {
    const others = list.slice(1).map((s) => s.team);
    const yoursFirst = list[0].team === null && others.some((t) => t !== null) && mine && !others.includes(mine.rosterId) ? mine.rosterId : null;
    return list.map((s, i) => (i === 0 ? (s.team ?? yoursFirst) : s.team));
  };
  const owners = ownersOf(sides);
  const many = sides.length > 2;
  // Where a piece goes: where it was sent, if that side's still in it; else, between two, the other side — among more,
  // nowhere yet, till it's picked.
  const toOf = (list: SideState[], i: number, to: number | null) =>
    to !== null && list.some((s, j) => j !== i && s.key === to) ? to : list.length === 2 ? list[(i + 1) % 2].key : null;

  // Every team's pieces, most valuable first: its players and its picks.
  const all = useMemo(() => {
    const out: Piece[] = [];
    for (const team of monitor.teams) {
      for (const id of team.players) {
        const p = monitor.players.get(id);
        if (p) out.push({ id, label: p.name, position: p.position, value: p.value, owner: team.rosterId, player: p });
      }
    }
    // Each team's own picks, where in the round its first team's are taken to land (see pickTiers).
    for (const p of monitor.picks) {
      const name = monitor.teams.find((t) => t.rosterId === p.originalRosterId)?.name;
      out.push({
        id: p.id,
        label: `${p.season} ${p.tier ? `${p.tier} ` : ""}${ordinal(p.round)}${p.originalRosterId !== p.rosterId ? ` (${name ?? `Team ${p.originalRosterId}`})` : ""}`,
        position: "PICK",
        value: p.value,
        owner: p.rosterId,
      });
    }
    return out.sort((a, b) => (b.value ?? -1) - (a.value ?? -1));
  }, [monitor]);
  // Picks no one's in particular, for a side with no team picked: each draft's rounds, early, in the middle and late.
  const anyPicks = useMemo(
    (): Piece[] =>
      monitor.pickSeasons
        .flatMap((season) =>
          Array.from({ length: monitor.pickRounds }, (_, r) => r + 1).flatMap((round) =>
            PICK_TIERS.map((tier) => ({
              id: `tier:${season}-${round}-${tier}`,
              label: `${season} ${tier} ${ordinal(round)}`,
              position: "PICK",
              value: monitor.pickValue(season, round, tier),
              owner: ANY_TEAM,
            }))
          )
        )
        .sort((a, b) => (b.value ?? -1) - (a.value ?? -1)),
    [monitor]
  );
  const byId = useMemo(() => new Map([...all, ...anyPicks].map((p) => [p.id, p])), [all, anyPicks]);
  const pieceOf = (id: string) => byId.get(baseId(id));
  // Each side's pieces, the most valuable first.
  const piecesOf = (side: SideState) =>
    side.gives
      .flatMap((g) => {
        const p = pieceOf(g.id);
        return p ? [{ ...p, id: g.id }] : [];
      })
      .sort((a, b) => (b.value ?? -1) - (a.value ?? -1));
  // What a side can still add: its team's, where it's known; else anyone's not another side's team, and picks no one's
  // in particular (as many of each as it likes) — and nothing already in the trade.
  const chosen = new Set(sides.flatMap((s) => s.gives.map((g) => g.id)));
  const poolFor = (i: number) => {
    const owner = owners[i];
    if (owner !== null) return all.filter((p) => !chosen.has(p.id) && p.owner === owner);
    const taken = owners.filter((o, j) => j !== i && o !== null);
    return [...all.filter((p) => !chosen.has(p.id) && p.player && !taken.includes(p.owner)), ...anyPicks].sort((a, b) => (b.value ?? -1) - (a.value ?? -1));
  };
  // A pick no one's in particular, added again: a copy of its own.
  const added = useRef(0);
  const instanceOf = (id: string) => (byId.get(id)?.owner === ANY_TEAM ? `${id}#${++added.current}` : id);

  const update = (change: (list: SideState[]) => SideState[]) =>
    setSides((list) => {
      const next = change(list);
      // Whatever's not its side's team's any more taken off it, and each piece sent somewhere that's still in it.
      const known = ownersOf(next);
      return next.map((s, i) => ({
        ...s,
        gives: s.gives.filter((g) => known[i] === null || pieceOf(g.id)?.owner === known[i]).map((g) => ({ ...g, to: toOf(next, i, g.to) })),
      }));
    });
  const pickTeam = (i: number, rosterId: number | null) => update((list) => list.map((s, j) => (j === i ? { ...s, team: rosterId } : s)));
  // Among three or more, where a piece just added goes is asked at once (see DestinationCircle).
  const [askWhere, setAskWhere] = useState<string | null>(null);
  const addPiece = (i: number, id: string) => {
    const instance = instanceOf(id);
    if (sides.length > 2) setAskWhere(instance);
    update((list) => list.map((s, j) => (j === i ? { ...s, gives: [...s.gives, { id: instance, to: list.length === 2 ? list[(i + 1) % 2].key : null }] } : s)));
  };
  const removePiece = (i: number, id: string) => update((list) => list.map((s, j) => (j === i ? { ...s, gives: s.gives.filter((g) => g.id !== id) } : s)));
  // A piece taken out from whichever side gives it.
  const removeAnywhere = (id: string) => update((list) => list.map((s) => ({ ...s, gives: s.gives.filter((g) => g.id !== id) })));
  const movePiece = (i: number, id: string, to: number) => {
    setAskWhere(null);
    update((list) => list.map((s, j) => (j === i ? { ...s, gives: s.gives.map((g) => (g.id === id ? { ...g, to } : g)) } : s)));
  };
  const addSide = () => update((list) => [...list, { key: nextKey.current++, team: null, gives: [] }]);
  const removeSide = (i: number) => update((list) => list.filter((_, j) => j !== i));
  const clear = () => {
    nextKey.current = 2;
    setSides([
      { key: 0, team: null, gives: [] },
      { key: 1, team: null, gives: [] },
    ]);
  };

  // Each side by its team's name — yours too, lit (see mineInk) rather than called "you".
  const sideName = (i: number) => (owners[i] === null ? `Side ${"ABCD"[i]}` : teamName(owners[i]!));
  const yours = (i: number) => !!mine && owners[i] === mine.rosterId;
  const names = sides.map((_, i) => sideName(i));
  const logoOf = (i: number) => (owners[i] === null ? null : (monitor.teams.find((t) => t.rosterId === owners[i])?.logo ?? null));
  const gives = (name: string) => `${name} gives`;
  const any = chosen.size > 0;
  const fresh = !any && sides.length === 2 && sides.every((s) => s.team === null);
  // Pulled down past the wall's top and let go: cleared, as the trade calculator's own refresh.
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const { pull, dragged } = usePullToClear(root, fresh ? null : clear);

  // Each player's projected points for the rest of the season (see useRestOfSeason).
  const ros = useRestOfSeason(monitor.season, monitor.lastWeek, monitor.scoring);
  const rosOf = (p: Piece) => (p.player && ros ? (ros.points.get(baseId(p.id)) ?? 0) : null);
  const value = (id: string) => pieceOf(id)?.value ?? 0;
  const indexOfKey = (key: number) => sides.findIndex((s) => s.key === key);
  // Every side weighed, one pair of sides at a time (see weighTrades).
  const tallies = weighTrades(
    sides.length,
    sides.flatMap((s, i) => s.gives.flatMap((g) => (g.to === null ? [] : [{ value: value(g.id), from: i, to: indexOfKey(g.to) }])))
  );

  // What each side gets: the other's, between two; among more, every other side's sent its way.
  const getsOf = (i: number) =>
    sides.flatMap((o, j) => (j === i ? [] : piecesOf(o).filter((p) => (many ? o.gives.find((g) => g.id === p.id)?.to === sides[i].key : true))));
  // Some pieces' players' projected points for the rest of the season together — none till they're in.
  const rosTotal = (list: Piece[]) => (ros ? list.reduce((t, p) => t + (rosOf(p) ?? 0), 0) : null);
  // What's in it, on the room's floor where there's one: each side's circle, and its pieces (and among three or more,
  // what it gets).
  const toFloor = useContext(TradeCalcFloorContext);
  const floorKey = JSON.stringify([names, sides.map((s) => s.gives), sides.map((_, i) => logoOf(i))]);
  useEffect(() => {
    if (!toFloor) return;
    const asPiece = (p: Piece): CalcPiece => ({
      id: p.id,
      playerId: p.player ? baseId(p.id) : undefined,
      label: p.label,
      position: p.position,
      value: p.value,
    });
    toFloor(
      any
        ? {
            sides: sides.map((s, i) => ({
              title: many ? names[i] : "",
              // Its circle, as the calculator shows it: its team's logo, or its initial — or the side's own letter.
              badge: { letter: owners[i] === null ? "ABCD"[i] : names[i].charAt(0).toUpperCase(), logo: logoOf(i) },
              pieces: piecesOf(s).map(asPiece),
              gets: many ? getsOf(i).map(asPiece) : undefined,
            })),
          }
        : null
    );
    // (What's in it is the key's: it says when that changes.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toFloor, floorKey]);
  useEffect(() => (toFloor ? () => toFloor(null) : undefined), [toFloor]);

  // Between two, as before: the first side's view of it.
  const [left, right] = [sides[0].gives.map((g) => g.id), sides[1].gives.map((g) => g.id)];
  const verdict = weighTrade(left.map(value), right.map(value));
  const known = owners.every((o) => o !== null);
  const ownersKey = owners.join(",");
  const ranks = useMemo(() => {
    if (!known || !any) return null;
    const moves = sides.flatMap((s, i) => s.gives.flatMap((g) => (g.to === null ? [] : [{ id: g.id, from: owners[i]!, to: owners[indexOfKey(g.to)]! }])));
    const before = positionalNeeds(monitor.teams, monitor.players, monitor.starters);
    const after = positionalNeeds(afterMoves(monitor.teams, moves), monitor.players, monitor.starters);
    const at = (needs: typeof before, rosterId: number) => needs.find((n) => n.rosterId === rosterId)!.positions;
    return owners.map((rosterId) => ({ rosterId: rosterId!, was: at(before, rosterId!), will: at(after, rosterId!) }));
    // (The sides and their owners are the key's.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [known, any, monitor, floorKey, ownersKey]);
  // Between two: ahead, pieces of the first side's would even it; behind, pieces of the second's — with both teams known.
  const ahead = verdict.margin > 0;
  const balancers =
    !many && known && !verdict.fair && left.length > 0 && right.length > 0
      ? evenUps(
          left.map(value),
          right.map(value),
          poolFor(ahead ? 0 : 1).map((p) => ({ id: p.id, value: p.value })),
          ahead ? "give" : "get"
        )
      : [];
  // Who's ahead in value, crowned (and lit in the bar): the team that comes out furthest up — gets the most more than
  // it gives. None while it's fair, or nothing's in it.
  const crowned = (() => {
    if (!any) return null;
    let best: number | null = null;
    tallies.forEach((t, i) => {
      if (!t.fair && t.shownNet > 0 && (best === null || t.shownNet > tallies[best].shownNet)) best = i;
    });
    return best;
  })();
  const [leftName, rightName] = names;
  const pickedElsewhere = (i: number) => new Set(sides.filter((_, j) => j !== i).map((s) => s.team));
  const teamOptions = (i: number) =>
    monitor.teams.map((t) => ({ value: t.rosterId, label: t.name, className: t.mine ? mineInk : undefined, disabled: pickedElsewhere(i).has(t.rosterId) }));

  // Each side's team, picked in its circle (crowned when it's ahead).
  const circleFor = (side: SideState, i: number) => (
    <TeamCircle
      label={`Side ${"ABCD"[i]}'s team`}
      letter={"ABCD"[i]}
      shown={owners[i] === null ? null : { name: teamName(owners[i]!), logo: monitor.teams.find((t) => t.rosterId === owners[i])?.logo ?? null, mine: yours(i) }}
      mineClass={mineInk}
      value={side.team}
      onPick={(rosterId) => pickTeam(i, rosterId)}
      options={teamOptions(i)}
      blank={i === 0 && owners[0] !== null && side.team === null && mine ? mine.name : "Any team"}
      blankClass={i === 0 && owners[0] !== null && side.team === null && mine ? mineInk : undefined}
      onRemove={many ? () => removeSide(i) : undefined}
      crowned={crowned === i}
      neon={member}
      onAddClick={() => setAdding(side.key)}
    />
  );

  return (
    <div
      ref={setRoot}
      className={`@container relative flex flex-col gap-2 ${dragged ? "" : "transition-transform duration-300 ease-out"}`}
      // Pulled down by a finger where the browser doesn't bounce the wall itself: moved down with it.
      style={dragged ? { transform: `translateY(${Math.min(dragged, PULL_TO_CLEAR_PX * 1.4)}px)` } : undefined}
    >
      {/* Pulled down past the wall's top: the trade cleared on letting go (see usePullToClear). */}
      <PullToClear pull={pull} armed={pull >= PULL_TO_CLEAR_PX} />
      {/* Among three or more, a block for each team, one over the other; between two, their columns side by side —
          then how it comes out, in one bar. (Room over the first for its circle's crown.) */}
        <div className="flex flex-col gap-3 pt-5">
          {many ? (
            sides.map((side, i) => (
                <div key={side.key} className="flex flex-col gap-2">
                  <TeamBlock
                    team={circleFor(side, i)}
                    adding={adding === side.key}
                    onAddDone={() => setAdding((k) => (k === side.key ? null : k))}
                    pieces={piecesOf(side)}
                    gets={getsOf(i)}
                    pool={poolFor(i)}
                    label={`Add to what ${gives(names[i])}`}
                    added={tallies[i].added}
                    destination={(p) => ({
                      to: side.gives.find((g) => g.id === p.id)?.to ?? null,
                      options: sides.flatMap((s, j) =>
                        j === i ? [] : [{ key: s.key, name: names[j], logo: logoOf(j), initial: owners[j] === null ? "ABCD"[j] : names[j].charAt(0), className: yours(j) ? mineInk : undefined }]
                      ),
                      onMove: (to) => movePiece(i, p.id, to),
                      openNow: many && askWhere === p.id,
                    })}
                    onAdd={(id) => addPiece(i, id)}
                    onRemove={(id) => removePiece(i, id)}
                    onRemoveGot={removeAnywhere}
                    hold={keyboard}
                  />
                </div>
            ))
          ) : (
            // Two: side by side, or one over the other in a column of its own.
            <div className={stacked ? "flex flex-col gap-4" : "grid grid-cols-2 gap-3"}>
              {sides.map((side, i) => (
                <Side
                  key={side.key}
                  team={circleFor(side, i)}
                  adding={adding === side.key}
                  onAddDone={() => setAdding((k) => (k === side.key ? null : k))}
                  pieces={piecesOf(side)}
                  pool={poolFor(i)}
                  label={`Add to what ${gives(names[i])}`}
                  added={tallies[i].added}
                  onAdd={(id) => addPiece(i, id)}
                  onRemove={(id) => removePiece(i, id)}
                  hold={keyboard}
                />
              ))}
            </div>
          )}
          {/* How it comes out, in one bar: a section for each team, as wide as what it gets. */}
          {any ? (
            <TeamsBar
              teams={sides.map((side, i) => ({
                key: side.key,
                letter: owners[i] === null ? "ABCD"[i] : names[i].charAt(0).toUpperCase(),
                logo: logoOf(i),
                gets: tallies[i].gets,
                net: tallies[i].shownNet,
                points: rosTotal(getsOf(i)),
              }))}
              lit={crowned}
              fair={tallies.every((t) => t.fair)}
              neon={member}
              weeks={ros?.weeks ?? 0}
              hold={keyboard}
            />
          ) : null}
        </div>
      {sides.length < Math.min(MOST_SIDES, monitor.teams.length) ? (
        <button type="button" onClick={addSide} data-sound="toggleOn" className="self-start text-[0.6875rem] font-bold uppercase tracking-wide text-ink-muted hover:text-ink-primary">
          + Add a team
        </button>
      ) : null}

      {/* Between two, what would even it out: ahead, pieces of the first side's to add; behind, pieces of the second's to
          ask for. */}
      {balancers.length > 0 ? (
        <div className="flex flex-col gap-2 pt-1">
            <div className="flex flex-col gap-0.5">
              <span className="text-[0.625rem] font-bold uppercase tracking-wide text-ink-muted">{`Add from ${ahead ? leftName : rightName} to even it out`}</span>
              <ul className="flex flex-wrap gap-x-3 gap-y-0.5">
                {balancers.map((b) => {
                  const p = pieceOf(b.id)!;
                  return (
                    <li key={b.id}>
                      <button type="button" onClick={() => addPiece(ahead ? 0 : 1, b.id)} className="flex items-baseline gap-1 text-xs hover:underline">
                        <span className="font-bold text-ink-primary">{p.label}</span>
                        <span className="tabular-nums text-ink-muted">{p.value != null ? grade(p.value) : ""}</span>
                        <span className={`text-[0.625rem] font-bold uppercase ${b.verdict.fair ? "text-ink-primary" : "text-ink-muted"}`}>{b.verdict.fair ? "→ fair" : ""}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
        </div>
      ) : null}

      {/* What it does to every roster: each team's rank at each position, where it'd change. */}
      {ranks ? (
        <div className={stacked || many ? "flex flex-col gap-1" : "grid grid-cols-2 gap-3"}>
          {ranks.map(({ rosterId, was, will }) => (
            <div key={rosterId} className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-[0.6875rem]">
              {/* One over the other, each named. */}
              {stacked || many ? <span className="w-full truncate text-[0.625rem] font-bold uppercase tracking-wide text-ink-muted">{teamName(rosterId)}</span> : null}
              {MONITOR_POSITIONS.map((p) => {
                const change = was[p].rank - will[p].rank;
                return (
                  <span key={p} className="whitespace-nowrap tabular-nums" title={`${p} rank among the league's ${monitor.teams.length} teams`}>
                    <span className={`font-semibold ${POSITION_TEXT_COLOR[p] ?? ""}`}>{p}</span>{" "}
                    <span className={`font-extrabold ${change > 0 ? "text-status-good" : change < 0 ? "text-status-critical" : "text-ink-secondary"}`}>
                      {change === 0 ? `#${will[p].rank}` : `#${was[p].rank}→${will[p].rank}`}
                    </span>
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
