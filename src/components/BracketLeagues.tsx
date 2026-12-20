"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { BracketPicks, CfpGame, formatBracketPoints, gamesPicked, LeagueMember, Standing, standings, TitleOdds } from "@/lib/cfp-bracket";
import { cleanCode, CODE_DIGITS, getGlobalLeague, getLeague, inviteLink, newLeagueCode } from "@/lib/bracket-leagues";
import { BracketLeague, getBracketEntry, getBracketLeagues, getUsername, onLocalWrite, saveBracketLeagues } from "@/lib/localStore";
import { useProMember } from "@/lib/billing";
import { SwipeToRemove } from "./SwipeToRemove";

/** How often the standings are read again (ms). */
const REFRESH_MS = 2 * 60_000;
// The Bracket Challenge's groups — called "groups" wherever they're shown, "leagues" being the fantasy leagues; "leagues"
// still in the code, and in what's synced.

/** How many of a group's standings show (and you, below them, where you're further down). */
const SHOWN = 25;
/** The bracket's games: every one picked puts you in the global league. */
const GAMES = 11;

type Loaded = { name: string; members: LeagueMember[] } | { error: string };

const FIELD = "min-w-0 flex-1 border border-ink-muted/60 bg-page/70 px-2 py-1.5 text-sm text-ink-primary placeholder:text-ink-muted focus:border-ink-primary focus:outline-none";
const BUTTON = "shrink-0 border border-ink-primary px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-ink-primary transition-colors hover:bg-ink-primary hover:text-page disabled:opacity-40";

/** Your leagues, the standings read for each, and the forms to join and make them: shared by the page's views. */
export type BracketLeaguesState = ReturnType<typeof useBracketLeagues>;

/**
 * The Bracket Challenge's leagues: the name you go by, the leagues you're in, each one's standings (by its code; ""
 * the global league's — every bracket with every game picked), read again every couple of minutes; joining one by its
 * code (or its invite link, `joinCode`, signed in: straight away) and making one. Joined or made, `onAdded` hears its
 * code.
 */
export function useBracketLeagues({
  season,
  signedIn,
  joinCode,
  onAdded,
}: {
  season: number;
  signedIn: boolean;
  joinCode: string | null;
  onAdded?: (code: string) => void;
}) {
  const [leagues, setLeagues] = useState<BracketLeague[]>([]);
  const [username, setUsername] = useState("");
  // Your bracket as you last submitted it: you, in the standings, as soon as you have.
  const [entry, setEntry] = useState<BracketPicks | null>(null);
  useEffect(() => {
    const read = () => {
      setLeagues(getBracketLeagues());
      setUsername(getUsername());
      setEntry(getBracketEntry(String(season)));
    };
    read();
    return onLocalWrite(read);
  }, [season]);

  const [loaded, setLoaded] = useState<Record<string, Loaded>>({});
  const codes = leagues.map((l) => l.code).join(",");
  const load = useCallback(async () => {
    if (!signedIn) return;
    const read = async (code: string): Promise<[string, Loaded]> => {
      try {
        if (!code) return ["", { name: GLOBAL_NAME, ...(await getGlobalLeague(season)) }];
        const got = await getLeague(code, season);
        return [code, { name: got.name, members: got.members }];
      } catch (e) {
        return [code, { error: e instanceof Error ? e.message : "Couldn't load it." }];
      }
    };
    const all = await Promise.all(["", ...(codes ? codes.split(",") : [])].map(read));
    setLoaded(Object.fromEntries(all));
  }, [signedIn, season, codes]);
  useEffect(() => {
    const first = window.setTimeout(() => void load(), 0);
    const id = window.setInterval(() => void load(), REFRESH_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [load]);

  const [joining, setJoining] = useState(joinCode ?? "");
  const [creating, setCreating] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const join = useCallback(
    async (raw: string) => {
      const code = cleanCode(raw);
      if (!code) return false;
      setProblem(null);
      if (getBracketLeagues().some((l) => l.code === code)) {
        setJoining("");
        onAdded?.(code);
        return true;
      }
      setBusy(true);
      try {
        const got = await getLeague(code, season);
        saveBracketLeagues([...getBracketLeagues(), { code, name: got.name }]);
        setJoining("");
        onAdded?.(code);
        return true;
      } catch (e) {
        setProblem(e instanceof Error ? e.message : "Couldn't join it.");
        return false;
      } finally {
        setBusy(false);
      }
    },
    [season, onAdded]
  );
  // Brought here by an invite link: its code in the field (and signed in, joined straight away).
  useEffect(() => {
    if (joinCode) queueMicrotask(() => setJoining(joinCode));
  }, [joinCode]);
  // Brought here by an invite link, signed in: joined straight away.
  const [autoJoined, setAutoJoined] = useState(false);
  useEffect(() => {
    if (!joinCode || !signedIn || autoJoined) return;
    queueMicrotask(() => {
      setAutoJoined(true);
      void join(joinCode);
    });
  }, [joinCode, signedIn, autoJoined, join]);

  // A new group: its code, CODE_DIGITS digits no other group has.
  const create = async () => {
    const leagueName = creating.trim().slice(0, 40);
    if (!leagueName) return false;
    setProblem(null);
    setBusy(true);
    try {
      const code = await newLeagueCode(season);
      saveBracketLeagues([...getBracketLeagues(), { code, name: leagueName, owner: true }]);
      setCreating("");
      onAdded?.(code);
      return true;
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Couldn't make it.");
      return false;
    } finally {
      setBusy(false);
    }
  };
  const leave = (code: string) => saveBracketLeagues(getBracketLeagues().filter((l) => l.code !== code));

  return { leagues, loaded, username, entry, joining, setJoining, creating, setCreating, busy, problem, join, create, leave };
}

/** The global league's name, as the leagues list it. */
const GLOBAL_NAME = "Global leaderboard";

/** Asked to sign in, for the groups. */
function SignInForLeagues({ onSignIn }: { onSignIn: () => void }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-4 text-center">
      <p className="max-w-xs text-sm text-ink-secondary">Sign in to make a group for your friends, join theirs, and see where you stand against everyone.</p>
      <button type="button" onClick={onSignIn} className={BUTTON}>
        Sign in
      </button>
    </div>
  );
}

/** Joining a group by its code, and making one — side by side where there's room (`row`), else one over the other.
 * Joined or made, `onDone`. */
function JoinAndCreate({ state, row = false, onDone }: { state: BracketLeaguesState; row?: boolean; onDone?: () => void }) {
  return (
    <div className="flex flex-col gap-2">
      <div className={`flex flex-col gap-2 ${row ? "sm:flex-row" : ""}`}>
        <form
          className="flex flex-1 gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void state.join(state.joining).then((ok) => ok && onDone?.());
          }}
        >
          <input
            value={state.joining}
            inputMode="numeric"
            maxLength={12}
            onChange={(e) => state.setJoining(e.target.value)}
            placeholder={`${CODE_DIGITS}-digit group code`}
            aria-label="Group code"
            className={`${FIELD} uppercase tabular-nums`}
          />
          <button type="submit" disabled={state.busy || !cleanCode(state.joining)} className={BUTTON}>
            Join
          </button>
        </form>
        <form
          className="flex flex-1 gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void state.create().then((ok) => ok && onDone?.());
          }}
        >
          <input value={state.creating} maxLength={40} onChange={(e) => state.setCreating(e.target.value)} placeholder="New group's name" aria-label="New group's name" className={FIELD} />
          <button type="submit" disabled={state.busy || !state.creating.trim()} className={BUTTON}>
            Create
          </button>
        </form>
      </div>
      {state.problem ? <p className="text-xs text-[var(--status-critical)]">{state.problem}</p> : null}
    </div>
  );
}

/** Over the page, on a phone: joining a group by its code, or making one. Closed by its ×, a tap off it, or done. */
function AddGroupPopup({ state, onClose }: { state: BracketLeaguesState; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-page/75 px-4 backdrop-blur-[2px]" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Add a group"
        onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-sm flex-col gap-3 border border-ink-muted/60 bg-page p-4 shadow-[0_0_24px_color-mix(in_srgb,var(--ink-primary)_12%,transparent)]"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold uppercase tracking-wide text-ink-primary">Add a group</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="-mr-1 p-1 text-ink-muted hover:text-ink-primary">
            <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden>
              <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke="currentColor" strokeWidth={2} strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-[0.625rem] font-bold uppercase tracking-wide text-ink-muted">Join one by its code, or make your own</span>
          <JoinAndCreate state={state} onDone={onClose} />
        </div>
      </div>
    </div>
  );
}

/**
 * On a phone, the groups on the wall in the bracket's place: the standings of each you're in, the global leaderboard
 * first — yours each swiped left to leave it — and under them a + to join or make one, over the page.
 */
export function BracketLeagues({
  state,
  games,
  titles,
  signedIn,
  onSignIn,
  started,
  onView,
}: {
  state: BracketLeaguesState;
  games: CfpGame[];
  titles?: TitleOdds | null;
  signedIn: boolean;
  onSignIn: () => void;
} & Viewing) {
  const [adding, setAdding] = useState(false);
  if (!signedIn) return <SignInForLeagues onSignIn={onSignIn} />;
  return (
    <div className="absolute inset-0 overflow-y-auto overscroll-contain pb-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <div className="mx-auto flex max-w-xl flex-col gap-4">
        <LeagueCard title={GLOBAL_NAME} loaded={state.loaded[""]} me={meIn(state, true)} games={games} titles={titles} started={started} onView={onView} />
        {state.leagues.map((league) => (
          <SwipeToRemove key={league.code} onRemove={() => state.leave(league.code)} label={`Leave ${league.name}`}>
            <LeagueCard title={league.name} code={league.code} loaded={state.loaded[league.code]} me={meIn(state, false)} games={games} titles={titles} started={started} onView={onView} />
          </SwipeToRemove>
        ))}
        <button
          type="button"
          onClick={() => setAdding(true)}
          aria-label="Add a group"
          className="flex items-center justify-center gap-2 border border-ink-muted/50 bg-page/60 py-2.5 text-xs font-bold uppercase tracking-wide text-ink-primary transition-colors hover:border-ink-primary"
        >
          <span aria-hidden className="text-base leading-none">
            +
          </span>
          Add a group
        </button>
      </div>
      {adding ? <AddGroupPopup state={state} onClose={() => setAdding(false)} /> : null}
    </div>
  );
}

/** Whether the playoff's under way (its first game kicked off), and seeing a member's bracket — open only then: before,
 * no one's picks but yours are shown. */
interface Viewing {
  started: boolean;
  onView: (member: LeagueMember) => void;
}

/** From tablet width up, the wall's left column: the standings of the group picked on the right (`code`; "" global),
 * on the wall itself — no box round them. */
export function BracketLeagueStandings({
  state,
  code,
  games,
  titles,
  signedIn,
  onSignIn,
  started,
  onView,
}: {
  state: BracketLeaguesState;
  code: string;
  games: CfpGame[];
  titles?: TitleOdds | null;
  signedIn: boolean;
  onSignIn: () => void;
} & Viewing) {
  if (!signedIn) return <SignInForLeagues onSignIn={onSignIn} />;
  const league = state.leagues.find((l) => l.code === code);
  return (
    <div className="absolute inset-0 overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {league ? (
        <LeagueCard
          key={league.code}
          title={league.name}
          code={league.code}
          loaded={state.loaded[league.code]}
          me={meIn(state, false)}
          games={games} titles={titles}
          all
          bare
          started={started}
          onView={onView}
        />
      ) : (
        <LeagueCard title={GLOBAL_NAME} loaded={state.loaded[""]} me={meIn(state, true)} games={games} titles={titles} all bare started={started} onView={onView} />
      )}
    </div>
  );
}

/**
 * From tablet width up, the wall's right column: the groups to pick from — the global leaderboard first, then yours,
 * each swiped left to leave it — the one picked (`code`) lit, its standings on the left — and, by the Add button at the
 * top right, joining or making one.
 */
export function BracketLeaguePicker({
  state,
  code,
  onPick,
  signedIn,
  onSignIn,
}: {
  state: BracketLeaguesState;
  code: string;
  onPick: (code: string) => void;
  signedIn: boolean;
  onSignIn: () => void;
}) {
  const [adding, setAdding] = useState(false);
  if (!signedIn) return <SignInForLeagues onSignIn={onSignIn} />;
  const choices = [{ code: "", name: GLOBAL_NAME }, ...state.leagues];
  return (
    <div className="absolute inset-0 flex flex-col gap-4 overflow-y-auto overscroll-contain pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <section className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[0.625rem] font-bold uppercase tracking-wide text-ink-muted">Groups</h3>
          <button
            type="button"
            aria-expanded={adding}
            onClick={() => setAdding((was) => !was)}
            className="border border-ink-muted/60 px-2 py-0.5 text-[0.625rem] font-bold uppercase tracking-wide text-ink-primary transition-colors hover:border-ink-primary"
          >
            {adding ? "Close" : "+ Add"}
          </button>
        </div>
        {adding ? (
          <div className="pb-2 pt-1">
            <JoinAndCreate state={state} onDone={() => setAdding(false)} />
          </div>
        ) : null}
        <ul className="flex flex-col border border-ink-muted/50 bg-page/60">
          {choices.map((c) => {
            const on = c.code === code;
            const got = state.loaded[c.code];
            const count = got && "members" in got ? got.members.length : null;
            const row = (
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => onPick(c.code)}
                  className={`flex w-full items-center gap-2 px-3 py-2 text-left text-xs transition-colors ${on ? "bg-ink-primary text-page" : "text-ink-secondary hover:text-ink-primary"}`}
                >
                  <span className="min-w-0 flex-1 truncate font-bold uppercase tracking-wide">{c.name}</span>
                  {count !== null ? <span className={`shrink-0 tabular-nums ${on ? "" : "text-ink-muted"}`}>{count}</span> : null}
                </button>
            );
            return (
              <li key={c.code || "global"} className="border-b border-ink-muted/30 last:border-b-0">
                {c.code ? (
                  <SwipeToRemove onRemove={() => state.leave(c.code)} label={`Leave ${c.name}`}>
                    {row}
                  </SwipeToRemove>
                ) : (
                  row
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

/** You, as the standings have you: your submitted bracket under your username — in the global league, once it picks
 * every game. None till you've submitted one. */
const meIn = (state: BracketLeaguesState, global: boolean): Mine | null =>
  state.entry && (!global || gamesPicked(state.entry) >= GAMES) ? { name: state.username, picks: state.entry } : null;

interface Mine {
  name: string;
  picks: BracketPicks;
}

/** A group's members (by its code; "" the global leaderboard), you among them as you are here — null till it's read. */
export function groupMembers(state: BracketLeaguesState, code: string): LeagueMember[] | null {
  const got = state.loaded[code];
  return got && "members" in got ? withMe(got.members, meIn(state, code === "")) : null;
}

/** A league's members, with you as you are here (your bracket as you last submitted it — fresher than what's been
 * synced), whether it had you yet or not. */
function withMe(members: LeagueMember[], me: Mine | null): LeagueMember[] {
  if (!me) return members;
  const was = members.find((m) => m.me);
  return [...members.filter((m) => !m.me), { id: was?.id ?? "me", name: me.name || was?.name || "You", picks: me.picks, me: true }];
}

/** A group: its name, its code to invite others by, and its standings — you in them as soon as you've submitted. */
function LeagueCard({
  title,
  code,
  loaded,
  me,
  games,
  titles,
  all = false,
  bare = false,
  started,
  onView,
}: {
  title: string;
  code?: string;
  loaded: Loaded | undefined;
  me: Mine | null;
  games: CfpGame[];
  titles?: TitleOdds | null;
  /** Every row, not just the top SHOWN. */
  all?: boolean;
  /** On the wall itself, no box round it. */
  bare?: boolean;
} & Viewing) {
  // (Not reached, or not had yet — a league made just now isn't in anyone's synced data but yours: just you.)
  const rows = useMemo(() => (loaded ? standings(withMe("members" in loaded ? loaded.members : [], me), games, undefined, titles) : null), [loaded, me, games, titles]);
  const [copied, setCopied] = useState(false);
  const invite = async () => {
    if (!code) return;
    const url = inviteLink(code);
    try {
      if (navigator.share) await navigator.share({ title: `${title} — Bracket Challenge`, text: `Join my Bracket Challenge group "${title}" (code ${code})`, url });
      else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
      }
    } catch {
      // (Sharing cancelled.)
    }
  };
  const mine = rows?.find((r) => r.member.me);
  const shown = rows ? (all ? rows : rows.slice(0, SHOWN)) : [];
  return (
    <section className={`flex flex-col gap-2 ${bare ? "" : "border border-ink-muted/50 bg-page/60 p-3"}`}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="min-w-0 truncate text-sm font-extrabold uppercase tracking-wide text-ink-primary">{title}</h3>
        {code ? (
          <div className="flex shrink-0 items-center gap-2">
            <span className="border border-ink-muted/60 px-1.5 py-0.5 text-[0.6875rem] font-bold tabular-nums tracking-widest text-ink-primary" title="Group code">
              {code}
            </span>
            <button type="button" onClick={invite} className="text-[0.6875rem] font-bold uppercase tracking-wide text-ink-primary underline decoration-dotted">
              {copied ? "Copied" : "Invite"}
            </button>
          </div>
        ) : null}
      </div>
      {!loaded ? (
        <p className="text-xs text-ink-muted">Loading…</p>
      ) : rows && rows.length > 0 ? (
        <ol className="flex flex-col">
          {shown.map((row) => (
            <StandingRow key={row.member.id} row={row} started={started} onView={onView} />
          ))}
          {mine && !shown.includes(mine) ? (
            <>
              <li aria-hidden className="text-center text-xs leading-none text-ink-muted">⋯</li>
              <StandingRow row={mine} started={started} onView={onView} />
            </>
          ) : null}
        </ol>
      ) : (
        <p className="text-xs text-ink-muted">{code ? "Just you so far — send the code to whoever you want in it." : "No one yet."}</p>
      )}
    </section>
  );
}

/**
 * A row of the standings: its place, the name (yours in Pro's cyan — or, a Commish Pro member, its neon), who they've picked to win it all, and their points
 * of the most still possible. Before the playoff's under way, no one's champion but yours is shown; once it is, a name's
 * tapped to see that bracket.
 */
function StandingRow({ row, started, onView }: { row: Standing } & Viewing) {
  const me = row.member.me;
  // Your name, for a Commish Pro member, in the neon's pink, cyan and green.
  const proName = useProMember() && me ? "pro-ink" : "";
  const champion = me || started ? row.champion : null;
  return (
    <li className={`flex items-center gap-2 py-1 text-xs ${me ? "font-extrabold text-[var(--pro-cyan)]" : "text-ink-secondary"}`}>
      <span className="w-6 shrink-0 text-right tabular-nums text-ink-muted">{row.rank}</span>
      {started ? (
        <button
          type="button"
          onClick={() => onView(row.member)}
          title={me ? "Your bracket" : `${row.member.name}'s bracket`}
          // (The neon's drawn through the text, an underline too: none under it.)
          className={`min-w-0 flex-1 truncate text-left ${proName ? `${proName} hover:opacity-80` : "underline decoration-transparent decoration-dotted underline-offset-2 transition-colors hover:decoration-current"}`}
        >
          {row.member.name}
        </button>
      ) : (
        <span className={`min-w-0 flex-1 truncate ${proName}`}>{row.member.name}</span>
      )}
      {champion?.logo ? (
        // eslint-disable-next-line @next/next/no-img-element -- ESPN's own logo, on a static export
        <img src={champion.logo} alt={champion.name} title={`Champion: ${champion.name}`} className="h-4 w-4 shrink-0 object-contain" />
      ) : (
        <span className="h-4 w-4 shrink-0" />
      )}
      <span className={`w-12 shrink-0 text-right tabular-nums ${me ? "" : "text-ink-primary"}`}>{formatBracketPoints(row.points)}</span>
      <span className="w-16 shrink-0 text-right tabular-nums text-ink-muted">/ {formatBracketPoints(row.possible)}</span>
    </li>
  );
}

