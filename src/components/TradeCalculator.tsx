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
function PieceSearch({ pool, label, onAdd, className = "" }: { pool: Piece[]; label: string; onAdd: (id: string) => void; className?: string }) {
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
    <div ref={setBox} className={`relative ${className}`}>
      <input
        type="search"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setLit(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "Escape") return setOpen(false);
          if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Enter") return;
          e.preventDefault();
          fromKeys.current = e.key !== "Enter";
          if (e.key === "ArrowDown") setLit((i) => Math.min(offered.length - 1, i + 1));
          else if (e.key === "ArrowUp") setLit((i) => Math.max(0, i - 1));
          else add(offered[lit]);
        }}
        placeholder="+ add"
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
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const logo = shown?.logo && failed !== shown.logo ? shown.logo : null;
  return (
    <div className="flex min-w-0 flex-col items-center gap-1 pb-1 pt-5">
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
        {/* Taking the side out (among three or more): on a screen worked by a mouse, a small × at the circle's top right
            (by touch, its block's swiped over instead — see SwipeToRemove). */}
        {onRemove ? (
          <button
            type="button"
            onClick={onRemove}
            aria-label={`Take ${shown?.name ?? `Side ${letter}`} out of the trade`}
            className="absolute -right-4 -top-1 hidden h-5 w-4 items-center justify-center text-sm text-ink-muted hover:text-ink-primary [@media(pointer:fine)]:flex"
          >
            ×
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
 * each piece's name (a tap on it takes it out), its position and its value — and KTC's added value it's due, and under
 * them the search to add more ("+ add"). (Among three or more, see TeamBlock.)
 */
function Side({
  team,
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
      {/* Its team in the middle of its column, what it gives under it, and the search under them. */}
      {team}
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
      <PieceSearch pool={pool} label={label} onAdd={onAdd} />
    </div>
  );
}

/**
 * A team in a trade among three or more, as a block of its own: its circle at the left; beside it, what it gives —
 * each piece's name (a tap on it takes it out) and where it goes (see DestinationCircle) — with the search to add more
 * under them ("+ add"); and at the right, what it gets from the others, each one's name (a tap on one takes it out too)
 * and value.
 */
function TeamBlock({
  team,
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
              {/* Where it goes — pulled in a way from what it gets, for a gap between them. */}
              <span className="mr-10 shrink-0">
                <DestinationCircle dest={destination(p)} label={`Where ${p.label} goes`} />
              </span>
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
              <span className="mr-10 w-7 shrink-0" aria-hidden />
            </li>
          ) : null}
        </ul>
        {/* (Its line ending short of where the pieces go.) */}
        <PieceSearch pool={pool} label={label} onAdd={onAdd} className="mr-[4.75rem]" />
      </div>
      {/* What it gets: each one's name and value, a little way off where what it gives goes. */}
      <ul className="flex min-w-0 flex-col pl-2">
        {gets.map((p) => (
          <li key={p.id} className="flex h-9 items-center gap-1.5">
            {name(p, onRemoveGot)}
            {worth(p)}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** How far a team's block slides over to show the × that takes it out (px); and, let go further than this share of its
 * width, it's taken out there and then. */
const SWIPE_SHOW_PX = 56;
const SWIPE_TAKE_SHARE = 0.5;

/**
 * A team's block, swiped left — by touch or a mouse drag — sliding over to show a red × at its right that takes the
 * team out of the trade, as a list row does on iOS (and as a game's box does in Starters by Game); swiped all the way
 * (past half its width), the team's taken out at once. Swiped back, or tapped anywhere but the ×, it slides home.
 */
function SwipeToRemove({ children, onRemove, label }: { children: React.ReactNode; onRemove: () => void; label: string }) {
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ x: number; y: number; start: number; sideways: boolean | null; width: number } | null>(null);
  const swallowClick = useRef(false);
  const action = useRef<HTMLButtonElement>(null);
  const letGo = (at: number, width: number) => {
    setDragging(false);
    if (-at > width * SWIPE_TAKE_SHARE) {
      setOffset(0);
      onRemove();
    } else setOffset(at < -SWIPE_SHOW_PX / 2 ? -SWIPE_SHOW_PX : 0);
  };
  return (
    <div
      // (Cut off at its sides only, as it slides — not over its top, where its circle's crown stands.)
      className="relative touch-pan-y overflow-x-clip"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        // A text box keeps its own drags (selecting its text).
        if ((e.target as Element).closest("input")) return;
        swallowClick.current = false;
        drag.current = { x: e.clientX, y: e.clientY, start: offset, sideways: null, width: e.currentTarget.offsetWidth };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const dx = e.clientX - d.x;
        const dy = e.clientY - d.y;
        if (d.sideways === null) {
          if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
          // Sideways, and leftward (or back from open): its own; else the wall's to scroll.
          d.sideways = Math.abs(dx) > Math.abs(dy) * 1.2 && (dx < 0 || d.start < 0);
          if (!d.sideways) {
            drag.current = null;
            return;
          }
          e.currentTarget.setPointerCapture(e.pointerId);
          setDragging(true);
        }
        setOffset(Math.min(0, Math.max(-d.width, d.start + dx)));
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        drag.current = null;
        if (!d?.sideways) return;
        swallowClick.current = true;
        letGo(Math.min(0, d.start + e.clientX - d.x), d.width);
      }}
      onPointerCancel={() => {
        const d = drag.current;
        drag.current = null;
        if (d?.sideways) letGo(d.start, d.width);
      }}
      onClickCapture={(e) => {
        // A swipe's release isn't a tap; nor, while it's open, is a tap anywhere but the ×.
        if (swallowClick.current) {
          swallowClick.current = false;
          e.stopPropagation();
          e.preventDefault();
        } else if (offset !== 0 && !action.current?.contains(e.target as Node)) {
          e.stopPropagation();
          e.preventDefault();
          setOffset(0);
        }
      }}
    >
      {/* The × opens from the right edge as the block slides off it. */}
      <div
        className={`absolute inset-y-0 right-0 flex justify-end overflow-hidden ${dragging ? "" : "transition-[width] duration-200 ease-out"}`}
        style={{ width: Math.max(0, -offset) }}
      >
        <button
          ref={action}
          type="button"
          onClick={onRemove}
          aria-label={label}
          className="flex h-full shrink-0 items-center justify-center bg-status-critical text-page"
          style={{ width: Math.max(SWIPE_SHOW_PX, -offset) }}
        >
          <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden>
            <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <div
        className={`relative ${dragging ? "select-none" : "transition-transform duration-200 ease-out"}`}
        style={{ transform: offset ? `translateX(${offset}px)` : undefined }}
      >
        {children}
      </div>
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
 * A trade, weighed in one bar: a section for each team, as wide as its share (`value`): at its left its team's logo
 * (or letter) and that value, at its right end how far it's over or under (`net`); under it, a week of the projected
 * points it stands for (`points`). The crowned team (`lit`) in the neon for a Commish Pro member (`neon`), else the
 * theme's cyan, the rest in the ink; fair (`fair`), the whole bar ringed in the color instead.
 */
function TeamsBar({
  teams,
  lit,
  fair,
  neon,
  weeks,
  hold,
}: {
  teams: { key: number; letter: string; logo: string | null; value: number; net: number; points: number | null }[];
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
        <div key={t.key} className="flex min-w-[5.5rem] flex-col gap-1" style={{ flex: `${Math.max(1, t.value)} 1 0%` }}>
          <span
            className={`flex h-6 min-w-0 items-center gap-1 overflow-hidden px-1 text-page ${i === lit ? (neon ? "" : "bg-accent") : "bg-ink-primary"}`}
            style={i === lit && neon ? { background: NEON_GRADIENT } : undefined}
          >
            <BarBadge letter={t.letter} logo={t.logo} />
            <span className="whitespace-nowrap text-xs font-extrabold tabular-nums">
              <CountUp value={grade(t.value)} hold={hold} />
            </span>
            <span className="ml-auto whitespace-nowrap pl-1 text-xs font-extrabold tabular-nums">
              {t.net > 0 ? "+" : t.net < 0 ? "−" : "±"}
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
    // (Set only when it changes — the wall scrolling within its ends leaves the calculator alone.)
    let last = { pull: 0, dragged: 0 };
    const set = (next: { pull: number; dragged: number }) => {
      if (next.pull === last.pull && next.dragged === last.dragged) return;
      last = next;
      setPull(next);
    };
    const read = () => {
      const bounced = Math.max(0, -listPosition(list), -list.scrollTop);
      const now = Math.round(Math.max(bounced, dragged));
      most = Math.max(most, now);
      set({ pull: now, dragged: Math.round(dragged) });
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
      set({ pull: 0, dragged: 0 });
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
  // Who's crowned (and lit in the bar): between two, the side whose pieces are worth more — those listed in its own
  // column; among more, the team that comes out furthest up (gets the most more than it gives). None while it's fair,
  // or nothing's in it.
  const crowned = (() => {
    if (!any) return null;
    if (!many) return verdict.fair ? null : verdict.give.total > verdict.get.total ? 0 : 1;
    let best: number | null = null;
    tallies.forEach((t, i) => {
      if (!t.fair && t.shownNet > 0 && (best === null || t.shownNet > tallies[best].shownNet)) best = i;
    });
    return best;
  })();
  const [leftName, rightName] = names;
  // What's in it, laid on the floor (see above) — with who's crowned.
  useEffect(() => {
    if (!toFloor) return;
    const asPiece = (p: Piece): CalcPiece => ({
      id: p.id,
      playerId: p.player ? baseId(p.id) : undefined,
      label: p.label,
      position: p.position,
      team: p.player?.team ?? null,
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
              crowned: crowned === i,
            })),
            neon: member,
          }
        : null
    );
    // (What's in it is the key's: it says when that changes.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toFloor, floorKey, crowned, member]);
  useEffect(() => (toFloor ? () => toFloor(null) : undefined), [toFloor]);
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
          then how it comes out, in one bar. (Among more, room over the first for its circle's crown; between two, the
          circles keep their own.) */}
        <div className={`flex flex-col gap-3 ${many ? "pt-3" : ""}`}>
          {many ? (
            sides.map((side, i) => (
                <SwipeToRemove key={side.key} onRemove={() => removeSide(i)} label={`Take ${names[i]} out of the trade`}>
                  <TeamBlock
                    team={circleFor(side, i)}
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
                </SwipeToRemove>
            ))
          ) : (
            // Two: side by side, or one over the other in a column of its own.
            <div className={stacked ? "flex flex-col gap-4" : "grid grid-cols-2 gap-3"}>
              {sides.map((side, i) => (
                <Side
                  key={side.key}
                  team={circleFor(side, i)}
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
          {/* Room for another team, over how it comes out. */}
          {sides.length < Math.min(MOST_SIDES, monitor.teams.length) ? (
            <button type="button" onClick={addSide} data-sound="toggleOn" className="self-start text-[0.6875rem] font-bold uppercase tracking-wide text-ink-muted hover:text-ink-primary">
              + Add a team
            </button>
          ) : null}
          {/* How it comes out, in one bar: a section for each team — between two, as wide as what its own column's worth
              (its value, and how far over or under the other's); among more, as wide as what it gets (that, and how far
              up or down it comes out). */}
          {any ? (
            <TeamsBar
              teams={sides.map((side, i) => {
                const total = many ? tallies[i].gets : i === 0 ? verdict.give.total : verdict.get.total;
                const other = i === 0 ? verdict.get.total : verdict.give.total;
                return {
                  key: side.key,
                  letter: owners[i] === null ? "ABCD"[i] : names[i].charAt(0).toUpperCase(),
                  logo: logoOf(i),
                  value: total,
                  net: many ? tallies[i].shownNet : grade(total) - grade(other),
                  points: rosTotal(many ? getsOf(i) : piecesOf(side)),
                };
              })}
              lit={crowned}
              fair={many ? tallies.every((t) => t.fair) : verdict.fair}
              neon={member}
              weeks={ros?.weeks ?? 0}
              hold={keyboard}
            />
          ) : null}
        </div>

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
