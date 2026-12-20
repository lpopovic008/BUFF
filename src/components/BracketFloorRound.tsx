"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { BRACKET, CfpRound, CfpTeam, LeagueMember, ROUND_LABEL, slotChance, SlotView } from "@/lib/cfp-bracket";
import { useProMember } from "@/lib/billing";
import { dateLabel, TeamLogo } from "./BracketWall";

/** How far in from the screen's sides, and the floor's top and bottom, the round stands (px). */
const MARGIN_X = 12;
const MARGIN_Y = 10;
/** The most it's drawn up from its own size, on a big floor. */
const GROW_MAX = 1.35;
/** The most pickers named under a team (on a phone, fewer); the rest, counted. */
const NAMES_MAX = 5;
const NAMES_MAX_NARROW = 3;
/** Narrower than this (a phone), a round of four games stands two by two. */
const NARROW = 640;

const ROUNDS: CfpRound[] = ["first", "quarter", "semi", "final"];

/** The round being played: the first with a game still to finish (once they're all over, the championship). */
export function roundAt(slots: Map<string, SlotView>): CfpRound | null {
  if (slots.size === 0) return null;
  return ROUNDS.find((round) => BRACKET.some((b) => b.round === round && !slots.get(b.id)?.winner)) ?? "final";
}

/**
 * On the floor, standing up facing you: the round being played — each of its games, its two teams' logos, and under
 * each, its chance to win (a game still to kick off) or its score, and who in the group picked it. Others' picks only
 * once the playoff's under way; till then, yours.
 */
export function BracketFloorRound({
  room,
  slots,
  members,
  started,
}: {
  room: { width: number; height: number; share: number; bottom: number };
  /** Your bracket, as the wall has it. */
  slots: Map<string, SlotView>;
  /** The group's members, you among them (null: not had). */
  members: LeagueMember[] | null;
  started: boolean;
}) {
  const { width, height, share, bottom } = room;
  const top = height * share;
  const round = roundAt(slots);
  const views = round ? BRACKET.filter((b) => b.round === round).map((b) => slots.get(b.id)!) : [];

  // Drawn as big as fits the floor, across and down.
  const row = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    const measure = () => setSize((was) => (was && was.w === el.offsetWidth && was.h === el.offsetHeight ? was : { w: el.offsetWidth, h: el.offsetHeight }));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const room_ = { w: width - 2 * MARGIN_X, h: bottom - top - 2 * MARGIN_Y };
  const scale = size ? Math.min(GROW_MAX, room_.w / size.w, room_.h / size.h) : 1;

  if (!round) return null;
  const narrow = width < NARROW;
  const columns = narrow && views.length >= 4 ? 2 : views.length;
  return (
    <div aria-label={`${ROUND_LABEL[round]}: who picked whom`} className="pointer-events-none fixed inset-x-0 z-10 flex items-center justify-center" style={{ top, height: bottom - top }}>
      <div ref={row} className="flex flex-col items-center gap-2" style={{ transform: `scale(${scale})`, visibility: size ? undefined : "hidden" }}>
        <p className="text-[0.625rem] font-bold uppercase tracking-[0.2em] text-ink-muted">{ROUND_LABEL[round]}</p>
        <div className="grid items-start justify-items-center gap-x-5 gap-y-3" style={{ gridTemplateColumns: `repeat(${columns}, auto)` }}>
          {views.map((view) => (
            <FloorGame key={view.slot.id} view={view} members={members} started={started} names={narrow ? NAMES_MAX_NARROW : NAMES_MAX} />
          ))}
        </div>
      </div>
    </div>
  );
}

/** A game of the round: when it kicks off (or how it stands) over its two teams. */
function FloorGame({ view, members, started, names }: { view: SlotView; members: LeagueMember[] | null; started: boolean; names: number }) {
  const game = view.game;
  const when = game ? (game.state === "pre" ? dateLabel(game.at) : game.status) : "";
  const teams = view.sides.map((s) => s.actual);
  return (
    <div className="flex flex-col items-center gap-1.5">
      <p className={`whitespace-nowrap text-[0.5625rem] tabular-nums ${game?.state === "in" ? "font-bold text-ink-primary" : "text-ink-muted"}`}>{when || "\u00a0"}</p>
      <div className="flex items-start gap-3">
        {teams.map((team, i) => (
          <FloorTeam key={i} team={team} view={view} members={members} started={started} names={names} />
        ))}
      </div>
    </div>
  );
}

/** One of a game's teams: its logo, its chance or score, and who picked it. */
function FloorTeam({ team, view, members, started, names }: { team: CfpTeam | null; view: SlotView; members: LeagueMember[] | null; started: boolean; names: number }) {
  const pro = useProMember();
  const game = view.game;
  const chance = team && game?.state === "pre" ? slotChance(view, team.id) : null;
  const score = team && game && game.state !== "pre" ? (game.sides.find((s) => s.team?.id === team.id)?.score ?? null) : null;
  const lost = !!view.winner && !!team && view.winner.id !== team.id;
  // Who picked it: the group's members once the playoff's under way (you first); till then, just you.
  const pickers = !team
    ? []
    : started && members
      ? members.filter((m) => m.picks[view.slot.id] === team.id).sort((a, b) => Number(b.me) - Number(a.me) || a.name.localeCompare(b.name, undefined, { sensitivity: "base" }))
      : view.pick?.id === team.id
        ? [{ id: "me", name: members?.find((m) => m.me)?.name || "You", picks: {}, me: true }]
        : [];
  const shown = pickers.slice(0, names);
  return (
    <div className={`flex min-w-12 flex-col items-center gap-1 ${lost ? "opacity-45" : ""}`}>
      {team ? <TeamLogo team={team} size={34} /> : <span className="flex h-[34px] items-center text-[0.6875rem] text-ink-muted">TBD</span>}
      <span className={`text-[0.75rem] font-extrabold tabular-nums leading-none ${view.winner && !lost ? "text-ink-primary" : "text-ink-secondary"}`}>
        {chance !== null ? `${Math.round(chance * 100)}%` : score !== null ? score : "\u00a0"}
      </span>
      <ul className="flex flex-col items-center gap-0.5 text-[0.5625rem] leading-tight">
        {shown.map((m) => (
          <li key={m.id} className={`whitespace-nowrap ${m.me ? `font-extrabold ${pro ? "pro-ink" : "text-[var(--pro-cyan)]"}` : "text-ink-muted"}`}>
            {m.name}
          </li>
        ))}
        {pickers.length > shown.length ? <li className="whitespace-nowrap text-ink-muted">+{pickers.length - shown.length} more</li> : null}
      </ul>
    </div>
  );
}
