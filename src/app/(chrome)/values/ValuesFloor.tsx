"use client";

import { useEffect, useId, useState } from "react";
import { SearchIcon } from "@/components/ui/Icon";
import { Select, SelectOption } from "@/components/ui/Dropdown";
import { RECENT_SPANS } from "@/lib/season-stats";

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

/** Which weeks the stats are over (see WeekSpan), the season `throughWeek` weeks along, and picking others. */
export interface FloorWeeks {
  span: string;
  throughWeek: number;
  onSpan: (span: string) => void;
}

/** Every element the floor's own: a tap anywhere else puts the picked column down (see ValuesFloor's `onClose`). */
export const FLOOR_ATTR = "data-values-floor";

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

/** One of the scoring's settings on a plate: what it's set to, tapped to set it to the other. */
function Toggle({ label, on, off, isOn, onSet }: { label: string; on: string; off: string; isOn: boolean; onSet: (on: boolean) => void }) {
  return (
    <Plate className="pointer-events-auto">
      <button
        type="button"
        onClick={() => onSet(!isOn)}
        aria-label={`${label}: ${isOn ? on : off} — tap for ${isOn ? off : on}`}
        title={`Tap for ${isOn ? off : on}`}
        className="whitespace-nowrap px-2 py-1 text-[0.625rem] font-extrabold uppercase tracking-wide text-ink-primary transition-colors hover:bg-ink-primary/10"
      >
        {isOn ? on : off}
      </button>
    </Plate>
  );
}

/** The plates' words: small, bold, upper case. */
const PLATE_TEXT = "whitespace-nowrap px-2 py-1 text-[0.625rem] font-extrabold uppercase tracking-wide text-ink-primary";

/**
 * Which weeks the stats are over, on a plate: the season, the last few weeks, or from a week — and, from one, to
 * another (the same: that week alone).
 */
function WeekPicker({ weeks: { span, throughWeek, onSpan } }: { weeks: FloorWeeks }) {
  const range = /^w(\d+)-(\d+)$/.exec(span);
  const from = range ? Number(range[1]) : null;
  const to = range ? Number(range[2]) : null;
  const all = Array.from({ length: throughWeek }, (_, i) => i + 1);
  const starts: SelectOption<string>[] = [
    { value: "season", label: "Season" },
    ...RECENT_SPANS.filter((n) => n < throughWeek).map((n) => ({ value: `last${n}`, label: `Last ${n} wks` })),
    ...all.map((w) => ({ value: `w${w}`, label: `Wk ${w}`, group: "From week" })),
  ];
  return (
    <Plate className="pointer-events-auto">
      <div className="flex items-center">
        <Select<string>
          aria-label="Which weeks the stats are over"
          value={from !== null ? `w${from}` : span}
          options={starts}
          onChange={(v) => onSpan(v.startsWith("w") ? `${v}-${v.slice(1)}` : v)}
          className={`${PLATE_TEXT} hover:bg-ink-primary/10`}
          align="center"
        />
        {from !== null && to !== null ? (
          <>
            <span className="text-[0.625rem] font-extrabold text-ink-muted">–</span>
            <Select<number>
              aria-label="To week"
              value={to}
              options={all.filter((w) => w >= from).map((w) => ({ value: w, label: `Wk ${w}` }))}
              onChange={(w) => onSpan(`w${from}-${w}`)}
              className={`${PLATE_TEXT} hover:bg-ink-primary/10`}
              align="center"
            />
          </>
        ) : null}
      </div>
    </Plate>
  );
}

/** How many rays of light go from the lens up to the search's edge. */
const RAYS = 7;

/**
 * The search's light, as the home page's map's is (see FloorProjection): from a lens on the floor (`lens`), a haze of
 * light thrown up to the search's bottom edge (`left` to `right` across, at `top`), brightest as it leaves the lens,
 * rays fanned out to it — the outermost two brightest — flickering a little, as a projector's light does.
 */
function Beam({ lens: [sx, sy], left, right, top }: { lens: [number, number]; left: number; right: number; top: number }) {
  const id = useId().replace(/:/g, "");
  const rays = Array.from({ length: RAYS }, (_, k) => left + ((right - left) * k) / (RAYS - 1));
  const spread = right - left;
  return (
    <svg aria-hidden className="projector-flicker pointer-events-none absolute inset-0 h-full w-full overflow-visible">
      <defs>
        <linearGradient id={`${id}-beam`} gradientUnits="userSpaceOnUse" x1={sx} y1={sy} x2={sx} y2={top}>
          <stop offset="0%" stopColor="var(--ink-primary)" stopOpacity={0.16} />
          <stop offset="55%" stopColor="var(--ink-primary)" stopOpacity={0.06} />
          <stop offset="100%" stopColor="var(--ink-primary)" stopOpacity={0.03} />
        </linearGradient>
        <linearGradient id={`${id}-ray`} gradientUnits="userSpaceOnUse" x1={sx} y1={sy} x2={sx} y2={top}>
          <stop offset="0%" stopColor="var(--ink-primary)" stopOpacity={0.3} />
          <stop offset="100%" stopColor="var(--ink-primary)" stopOpacity={0.06} />
        </linearGradient>
        <radialGradient id={`${id}-lens`}>
          <stop offset="0%" stopColor="var(--ink-primary)" stopOpacity={0.55} />
          <stop offset="35%" stopColor="var(--ink-primary)" stopOpacity={0.18} />
          <stop offset="100%" stopColor="var(--ink-primary)" stopOpacity={0} />
        </radialGradient>
      </defs>
      <path d={`M${sx},${sy}L${left},${top}L${right},${top}Z`} fill={`url(#${id}-beam)`} />
      <path d={rays.slice(1, -1).map((x) => `M${sx},${sy}L${x},${top}`).join("")} fill="none" stroke={`url(#${id}-ray)`} strokeWidth={0.75} strokeOpacity={0.55} />
      <path d={`M${sx},${sy}L${left},${top}M${sx},${sy}L${right},${top}`} fill="none" stroke={`url(#${id}-ray)`} strokeWidth={1.25} />
      {/* The lens, a glow on the floor round a point of light. */}
      <ellipse cx={sx} cy={sy} rx={spread * 0.3} ry={spread * 0.05} fill={`url(#${id}-lens)`} />
      <ellipse cx={sx} cy={sy} rx={3.5} ry={2} fill="var(--ink-primary)" />
    </svg>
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
 * front of it, never over it. At the top of its middle, the search, projected up into the air as the home page's map
 * is (see Beam) from a lens on the floor under it, what's filtered on under it, each to take off; at the bottom of
 * its middle, the scoring the values are for, each setting tapped to the other. And once a column's picked in the
 * table's head: at the left, it sorted either way and, for a number, kept to a range; at the right, a little screen with
 * each of its values on it, ticked where it's shown in the table — tapped, hidden or shown again — as a spreadsheet's
 * filter lists them (with a box to find one in a long list). A tap anywhere but the floor or the table's head puts it
 * down (`onClose`).
 * `room`: the screen it's on, its horizon `share` of the way down, the floor's front edge at screen y `bottom`.
 */
export function ValuesFloor({
  room,
  wide,
  query,
  onQuery,
  league,
  weeks = null,
  column,
  onClose,
  filters,
}: {
  room: { width: number; height: number; share: number; bottom: number };
  /** From tablet width up: more room between them. */
  wide: boolean;
  query: string;
  onQuery: (query: string) => void;
  league: FloorLeague | null;
  /** Which weeks the stats are over, and picking others — none until there's a season's worth to pick from. */
  weeks?: FloorWeeks | null;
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
  // A tap anywhere but the floor or the table's head (FLOOR_ATTR on both) puts the picked column down.
  useEffect(() => {
    if (!column || !onClose) return;
    const down = (e: PointerEvent) => {
      if (!(e.target instanceof Element) || !e.target.closest(`[${FLOOR_ATTR}]`)) onClose();
    };
    window.addEventListener("pointerdown", down, true);
    return () => window.removeEventListener("pointerdown", down, true);
  }, [column, onClose]);
  // The middle's size, and the search's bottom edge in it, for its light (see Beam).
  const [middle, setMiddle] = useState<HTMLDivElement | null>(null);
  const [search, setSearch] = useState<HTMLDivElement | null>(null);
  const [scoring, setScoring] = useState<HTMLDivElement | null>(null);
  const [beam, setBeam] = useState<{ lens: [number, number]; left: number; right: number; top: number } | null>(null);
  useEffect(() => {
    if (!middle || !search) return;
    const measure = () => {
      const box = middle.getBoundingClientRect();
      const bar = search.getBoundingClientRect();
      const under = scoring?.getBoundingClientRect();
      // The lens on the floor just over the scoring's settings (with none, near the floor's front).
      const lensY = (under ? under.top - box.top : box.height) - 14;
      const top = bar.bottom - box.top;
      setBeam(lensY > top + 20 ? { lens: [box.width / 2, lensY], left: bar.left - box.left, right: bar.right - box.left, top } : null);
    };
    measure();
    const watch = new ResizeObserver(measure);
    [middle, search, scoring].forEach((el) => el && watch.observe(el));
    return () => watch.disconnect();
  }, [middle, search, scoring]);
  // Turned in a little toward the middle, as things standing either side of it would be.
  const toward = (side: "left" | "right") => ({
    transform: `perspective(${wide ? 1100 : 700}px) rotateY(${side === "left" ? 12 : -12}deg)`,
    transformOrigin: side === "left" ? "left center" : "right center",
  });

  return (
    <div
      {...{ [FLOOR_ATTR]: "" }}
      className={`pointer-events-none fixed grid ${
        wide ? "grid-cols-[minmax(0,1fr)_minmax(0,28rem)_minmax(0,1fr)] gap-10 px-10" : "grid-cols-[minmax(0,0.9fr)_minmax(0,1.15fr)_minmax(0,1fr)] gap-2 px-3"
      }`}
      style={{ top, left: 0, right: 0, height: Math.max(0, bottom - top - GAP_PX) }}
    >
      {/* At the left: the picked column's order and range. */}
      <div className="flex min-h-0 flex-col justify-start gap-2">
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

      {/* In the middle: the search at the top, projected from a lens on the floor; what's filtered on under it; the
          scoring at the bottom. */}
      <div ref={setMiddle} className="relative flex min-h-0 flex-col items-stretch justify-between gap-2">
        {beam ? <Beam {...beam} /> : null}
        <div className="relative flex flex-col gap-2">
          <div
            ref={setSearch}
            className="pointer-events-auto relative border border-ink-primary/80 bg-ink-primary/[0.06] shadow-[0_0_10px_color-mix(in_srgb,var(--ink-primary)_35%,transparent)] backdrop-blur-[2px]"
          >
            {/* Scan lines across it, as a projection's light has. */}
            <span aria-hidden className="pointer-events-none absolute inset-0 bg-[repeating-linear-gradient(to_bottom,color-mix(in_srgb,var(--ink-primary)_7%,transparent)_0_1px,transparent_1px_3px)]" />
            <label className="relative flex items-center gap-2 px-2.5">
              <SearchIcon className="h-4 w-4 shrink-0 text-ink-primary/80" />
              <input
                value={query}
                onChange={(e) => onQuery(e.target.value)}
                placeholder={wide ? "Search a player…" : "Search…"}
                aria-label="Search a player"
                className={`min-w-0 flex-1 bg-transparent text-ink-primary outline-none placeholder:text-ink-primary/50 ${wide ? "h-11 text-sm" : "h-10 text-[0.8125rem]"}`}
              />
              {query ? (
                <button type="button" onClick={() => onQuery("")} aria-label="Clear the search" className="text-sm text-ink-muted hover:text-ink-primary">
                  ×
                </button>
              ) : null}
            </label>
          </div>
          {filters.length > 0 ? (
            <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1">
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
          ) : null}
        </div>
        {league || weeks ? (
          <div ref={setScoring} role="group" aria-label="What the values and stats are for" className="relative flex flex-wrap justify-center gap-1.5">
            {league ? (
              <>
                <Toggle label="League" on="Dynasty" off="Redraft" isOn={league.dynasty} onSet={league.onDynasty} />
                <Toggle label="QB" on="SF" off="1QB" isOn={league.superflex} onSet={league.onSuperflex} />
                <Toggle label="TE" on="TE+" off="Std" isOn={league.tep} onSet={league.onTep} />
              </>
            ) : null}
            {weeks ? <WeekPicker weeks={weeks} /> : null}
          </div>
        ) : null}
      </div>

      {/* At the right: the little screen with the picked column's values on it. */}
      {column ? (
      <Plate className={`pointer-events-auto min-h-0 ${wide ? "w-72 justify-self-end" : ""}`} style={toward("right")}>
        {(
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
        )}
      </Plate>
      ) : (
        <span />
      )}
    </div>
  );
}
