"use client";

import { useState } from "react";
import { SearchIcon } from "@/components/ui/Icon";

/** One of a column's values, as its list on the floor shows it: shown in the table (ticked), or hidden. */
export interface FloorOption {
  value: string;
  shown: boolean;
}

/** A number range a column's filtered to (either end left open). */
export interface FloorRange {
  min: number | null;
  max: number | null;
}

/** The column picked in the table's head, as the floor lays out its sorting and filtering (see ValuesFloor). */
export interface FloorColumn {
  key: string;
  label: string;
  /** Its two orders' words (`up` first: A to Z, low to high), and which it's sorted in now — none, null. */
  up: string;
  down: string;
  sorted: "up" | "down" | null;
  /** Sorted, one way or the other — none where it can't be (a league's lists). */
  onSort?: (up: boolean) => void;
  /** Its values to show or hide — none for the rank (counted among those shown). */
  options?: FloorOption[];
  onToggle: (value: string) => void;
  onAll: () => void;
  onNone: () => void;
  /** For a number: the range it's filtered to, and set. */
  range?: FloorRange;
  onRange?: (range: FloorRange) => void;
  percent?: boolean;
}

/** The scoring the values are for (every player's: a league's lists are in its own), and setting it. */
export interface FloorLeague {
  dynasty: boolean;
  onDynasty: (dynasty: boolean) => void;
  superflex: boolean;
  onSuperflex: (superflex: boolean) => void;
  tep: boolean;
  onTep: (tep: boolean) => void;
  /** Lit in the neon's colors (a Commish Pro member's), else the tag's. */
  neon: boolean;
}

/** A filter on, named, to take off from the floor. */
export interface FloorFilterOn {
  key: string;
  label: string;
  onClear: () => void;
}

/** How far in from the horizon and the floor's front edge what's on the floor stands (px). */
const GAP_PX = 10;
/** How far a long list of values goes before there's a box to find one in it. */
const FIND_FROM = 10;

/** Something standing up on the floor: a see-through plate, a soft shadow at its foot. */
function Plate({ className = "", style, children }: { className?: string; style?: React.CSSProperties; children: React.ReactNode }) {
  return (
    <div className={`relative ${className}`} style={style}>
      <div className="relative h-full border border-border bg-page/75 backdrop-blur-md">{children}</div>
      <span aria-hidden className="pointer-events-none absolute -bottom-2 left-[6%] right-[6%] h-3 rounded-[50%] bg-ink-primary/15 blur-[5px]" />
    </div>
  );
}

/** A pair of choices on a plate, the one on lit. */
function Pair({
  label,
  first,
  second,
  on,
  onPick,
  lit,
}: {
  label: string;
  first: string;
  second: string;
  /** The first's on. */
  on: boolean;
  onPick: (first: boolean) => void;
  lit: string;
}) {
  const button = (text: string, isOn: boolean, first: boolean) => (
    <button
      type="button"
      aria-pressed={isOn}
      onClick={() => onPick(first)}
      className={`flex-1 whitespace-nowrap border px-1.5 py-1 text-[0.625rem] font-extrabold uppercase tracking-wide transition-colors ${
        isOn ? lit : "border-transparent text-ink-muted hover:text-ink-primary"
      }`}
    >
      {text}
    </button>
  );
  return (
    <div role="group" aria-label={label} className="flex gap-0.5 p-0.5">
      {button(first, on, true)}
      {button(second, !on, false)}
    </div>
  );
}

/** A number typed in, kept as it's typed (a "-" or "1." on its way to a number) and told on once it's one. */
function NumberField({ value, onChange, label }: { value: number | null; onChange: (v: number | null) => void; label: string }) {
  const [text, setText] = useState(value === null ? "" : String(value));
  // As typed while it's the number set; the number set, where that's been changed from outside (cleared, say).
  const typed = text.trim() !== "" && Number.isFinite(Number(text)) ? Number(text) : null;
  const shown = typed === value ? text : value === null ? (typed === null ? text : "") : String(value);
  return (
    <input
      type="text"
      inputMode="decimal"
      value={shown}
      placeholder={label}
      aria-label={label}
      onChange={(e) => {
        const t = e.target.value;
        setText(t);
        if (t.trim() === "") onChange(null);
        else if (Number.isFinite(Number(t))) onChange(Number(t));
      }}
      className="w-full min-w-0 border-b border-border bg-transparent py-1 text-right text-xs tabular-nums text-ink-primary outline-none placeholder:text-ink-muted focus:border-ink-primary"
    />
  );
}

/**
 * The Values page's floor: what the table on the back wall is searched and filtered by, standing on the floor in
 * front of it, never over it. In the middle, the search, and under it what's filtered on, each to take off. At the
 * left, at the back, the scoring the values are for; in front of it, the column picked in the table's head sorted
 * either way and, for a number, kept to a range. And at the right, a little screen with each of that column's values
 * on it, ticked where it's shown in the table — tapped, hidden or shown again — as a spreadsheet's filter lists them
 * (with a box to find one in a long list); before a column's picked, how to pick one.
 * `room`: the screen it's on, its horizon `share` of the way down, the floor's front edge at screen y `bottom`.
 */
export function ValuesFloor({
  room,
  wide,
  query,
  onQuery,
  count,
  league,
  column,
  onClose,
  filters,
}: {
  room: { width: number; height: number; share: number; bottom: number };
  /** From tablet width up: more room between them. */
  wide: boolean;
  query: string;
  onQuery: (query: string) => void;
  /** How many players are in the table — none, for a league's lists. */
  count: number | null;
  league: FloorLeague | null;
  column: FloorColumn | null;
  /** The column put down (no longer picked) — none where it's always up (a league's positions). */
  onClose?: () => void;
  filters: FloorFilterOn[];
}) {
  const { height, share, bottom } = room;
  const top = height * share + GAP_PX;
  // What's typed to find a value in a long list — the picked column's (another picked, none).
  const [findIn, setFindIn] = useState({ key: "", text: "" });
  const find = findIn.key === column?.key ? findIn.text : "";
  const setFind = (text: string) => setFindIn({ key: column?.key ?? "", text });
  const lit = league?.neon ? "pro-plate border-transparent" : "border-[var(--map-tag)] bg-[var(--map-tag)] text-[var(--map-tag-ink)]";
  const options = column?.options ?? null;
  const needle = find.trim().toLowerCase();
  const listed = options && needle ? options.filter((o) => o.value.toLowerCase().includes(needle)) : options;
  const shownCount = options?.filter((o) => o.shown).length ?? 0;
  // Turned in a little toward the middle, as things standing either side of it would be.
  const toward = (side: "left" | "right") => ({
    transform: `perspective(${wide ? 1100 : 700}px) rotateY(${side === "left" ? 12 : -12}deg)`,
    transformOrigin: side === "left" ? "left center" : "right center",
  });

  return (
    <div
      className={`pointer-events-none fixed grid ${
        wide ? "grid-cols-[minmax(0,1fr)_minmax(0,28rem)_minmax(0,1fr)] gap-10 px-10" : "grid-cols-[minmax(0,0.9fr)_minmax(0,1.15fr)_minmax(0,1fr)] gap-2 px-3"
      }`}
      style={{ top, left: 0, right: 0, height: Math.max(0, bottom - top - GAP_PX) }}
    >
      {/* At the left: the scoring at the back, the picked column's order and range in front. */}
      <div className="flex min-h-0 flex-col justify-between gap-2">
        {league ? (
          <Plate className={`pointer-events-auto ${wide ? "w-56" : "w-full"}`} style={toward("left")}>
            <div className="flex flex-col">
              <Pair label="League" first="Dynasty" second="Redraft" on={league.dynasty} onPick={league.onDynasty} lit={lit} />
              <Pair label="QB" first="SF" second="1QB" on={league.superflex} onPick={league.onSuperflex} lit={lit} />
              <Pair label="TE" first="Std" second="TE+" on={!league.tep} onPick={(std) => league.onTep(!std)} lit={lit} />
            </div>
          </Plate>
        ) : (
          <span />
        )}
        {column && (column.onSort || column.onRange) ? (
          <Plate key={column.key} className={`pointer-events-auto animate-[fade-in_0.25s_ease-out] ${wide ? "w-56" : "w-full"}`} style={toward("left")}>
            <div className="flex flex-col gap-1 p-1.5">
              <span className="truncate text-[0.625rem] font-extrabold uppercase tracking-wide text-ink-secondary">Sort {column.label}</span>
              {column.onSort ? (
                <div className="flex flex-col gap-0.5">
                  {([true, false] as const).map((up) => {
                    const on = column.sorted === (up ? "up" : "down");
                    return (
                      <button
                        key={String(up)}
                        type="button"
                        aria-pressed={on}
                        onClick={() => column.onSort!(up)}
                        className={`border px-1.5 py-1 text-left text-[0.625rem] font-extrabold uppercase tracking-wide transition-colors ${
                          on ? lit : "border-border text-ink-secondary hover:text-ink-primary"
                        }`}
                      >
                        {up ? column.up : column.down}
                      </button>
                    );
                  })}
                </div>
              ) : null}
              {column.range && column.onRange ? (
                <div className="mt-1 flex items-center gap-1.5">
                  <NumberField label="Min" value={column.range.min} onChange={(min) => column.onRange!({ ...column.range!, min })} />
                  <span className="text-[0.625rem] font-bold text-ink-muted">to</span>
                  <NumberField label="Max" value={column.range.max} onChange={(max) => column.onRange!({ ...column.range!, max })} />
                  {column.percent ? <span className="text-[0.625rem] font-bold text-ink-muted">%</span> : null}
                </div>
              ) : null}
            </div>
          </Plate>
        ) : null}
      </div>

      {/* In the middle: the search, and what's filtered on under it. */}
      <div className="flex min-h-0 flex-col items-stretch justify-center gap-2">
        <Plate className="pointer-events-auto">
          <label className="flex items-center gap-2 px-2.5">
            <SearchIcon className="h-4 w-4 shrink-0 text-ink-muted" />
            <input
              value={query}
              onChange={(e) => onQuery(e.target.value)}
              placeholder={wide ? "Search a player…" : "Search…"}
              aria-label="Search a player"
              className={`min-w-0 flex-1 bg-transparent text-ink-primary outline-none placeholder:text-ink-muted ${wide ? "h-11 text-sm" : "h-10 text-[0.8125rem]"}`}
            />
            {query ? (
              <button type="button" onClick={() => onQuery("")} aria-label="Clear the search" className="text-sm text-ink-muted hover:text-ink-primary">
                ×
              </button>
            ) : null}
          </label>
        </Plate>
        <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1">
          {count !== null ? <span className="px-1 text-[0.625rem] font-bold uppercase tracking-wide text-ink-muted tabular-nums">{count} players</span> : null}
          {filters.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={f.onClear}
              title={`Take off: ${f.label}`}
              className="flex items-center gap-1 border border-border bg-page/75 px-1.5 py-0.5 text-[0.625rem] font-bold uppercase tracking-wide text-ink-primary backdrop-blur-md hover:border-ink-primary"
            >
              {f.label}
              <span className="text-ink-muted">×</span>
            </button>
          ))}
        </div>
      </div>

      {/* At the right: the little screen with the picked column's values on it. */}
      <Plate className={`pointer-events-auto min-h-0 ${wide ? "w-72 justify-self-end" : ""}`} style={toward("right")}>
        {column ? (
          <div key={column.key} className="flex h-full min-h-0 animate-[fade-in_0.25s_ease-out] flex-col">
            <div className="flex items-center justify-between gap-1 border-b border-border px-2 py-1">
              <span className="truncate text-[0.6875rem] font-extrabold uppercase tracking-wide text-ink-primary">{column.label}</span>
              {onClose ? (
                <button type="button" onClick={onClose} aria-label="Put the column down" className="text-sm leading-none text-ink-muted hover:text-ink-primary">
                  ×
                </button>
              ) : null}
            </div>
            {options === null ? (
              <p className="p-2 text-[0.6875rem] leading-snug text-ink-muted">Counted down the players shown — sort it at the left.</p>
            ) : (
              <>
                {options.length > FIND_FROM ? (
                  <input
                    value={find}
                    onChange={(e) => setFind(e.target.value)}
                    placeholder="Find…"
                    aria-label={`Find a ${column.label.toLowerCase()}`}
                    className="mx-2 mt-1 border-b border-border bg-transparent py-0.5 text-[0.6875rem] text-ink-primary outline-none placeholder:text-ink-muted focus:border-ink-primary"
                  />
                ) : null}
                <ul role="listbox" aria-multiselectable aria-label={`${column.label} shown`} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-1 py-1 [scrollbar-width:thin]">
                  {(listed ?? []).map((o) => (
                    <li key={o.value}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={o.shown}
                        onClick={() => column.onToggle(o.value)}
                        className="flex w-full items-center gap-1.5 px-1 py-[3px] text-left hover:bg-ink-primary/10"
                      >
                        <span
                          aria-hidden
                          className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center border text-[0.5625rem] font-black leading-none ${
                            o.shown ? "border-ink-primary bg-ink-primary text-page" : "border-ink-muted text-transparent"
                          }`}
                        >
                          ✓
                        </span>
                        <span className={`min-w-0 truncate text-[0.6875rem] font-semibold tabular-nums ${o.shown ? "text-ink-primary" : "text-ink-muted"}`}>{o.value}</span>
                      </button>
                    </li>
                  ))}
                </ul>
                <div className="flex items-center justify-between gap-1 border-t border-border px-2 py-1 text-[0.5625rem] font-extrabold uppercase tracking-wide">
                  <button type="button" onClick={column.onAll} className="text-ink-secondary hover:text-ink-primary">
                    All
                  </button>
                  <span className="tabular-nums text-ink-muted">
                    {shownCount}/{options.length}
                  </span>
                  <button type="button" onClick={column.onNone} className="text-ink-secondary hover:text-ink-primary">
                    None
                  </button>
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="flex h-full items-center justify-center p-3 text-center text-[0.6875rem] font-semibold leading-snug text-ink-muted">
            Tap a column&rsquo;s title to sort and filter it here
          </div>
        )}
      </Plate>
    </div>
  );
}
