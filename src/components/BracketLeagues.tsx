"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { BracketPicks, CfpGame, formatBracketPoints, gamesPicked, LeagueMember, SCORING_RULE, Standing, standings } from "@/lib/cfp-bracket";
import { cleanCode, getGlobalLeague, getLeague, inviteLink, newLeagueCode } from "@/lib/bracket-leagues";
import { BracketLeague, getBracketEntry, getBracketLeagues, getUsername, onLocalWrite, saveBracketLeagues } from "@/lib/localStore";

/** How often the standings are read again (ms). */
const REFRESH_MS = 2 * 60_000;
/** How many of a league's standings show (and you, below them, where you're further down). */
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
      if (!code) return;
      setProblem(null);
      if (getBracketLeagues().some((l) => l.code === code)) {
        setJoining("");
        onAdded?.(code);
        return;
      }
      setBusy(true);
      try {
        const got = await getLeague(code, season);
        saveBracketLeagues([...getBracketLeagues(), { code, name: got.name }]);
        setJoining("");
        onAdded?.(code);
      } catch (e) {
        setProblem(e instanceof Error ? e.message : "Couldn't join it.");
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

  const create = () => {
    const leagueName = creating.trim().slice(0, 40);
    if (!leagueName) return;
    const code = newLeagueCode();
    saveBracketLeagues([...getBracketLeagues(), { code, name: leagueName, owner: true }]);
    setCreating("");
    onAdded?.(code);
  };
  const leave = (code: string) => saveBracketLeagues(getBracketLeagues().filter((l) => l.code !== code));

  return { leagues, loaded, username, entry, joining, setJoining, creating, setCreating, busy, problem, join, create, leave };
}

/** The global league's name, as the leagues list it. */
const GLOBAL_NAME = "Global leaderboard";

/** Asked to sign in, for the leagues. */
function SignInForLeagues({ onSignIn }: { onSignIn: () => void }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-4 text-center">
      <p className="max-w-xs text-sm text-ink-secondary">Sign in to make a league for your friends, join theirs, and see where you stand against everyone.</p>
      <button type="button" onClick={onSignIn} className={BUTTON}>
        Sign in
      </button>
    </div>
  );
}

/** Joining a league by its code, and making one — side by side where there's room (`row`), else one over the other. */
function JoinAndCreate({ state, row = false }: { state: BracketLeaguesState; row?: boolean }) {
  return (
    <div className="flex flex-col gap-2">
      <div className={`flex flex-col gap-2 ${row ? "sm:flex-row" : ""}`}>
        <form
          className="flex flex-1 gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void state.join(state.joining);
          }}
        >
          <input value={state.joining} onChange={(e) => state.setJoining(e.target.value)} placeholder="League code" aria-label="League code" className={`${FIELD} uppercase`} />
          <button type="submit" disabled={state.busy || !cleanCode(state.joining)} className={BUTTON}>
            Join
          </button>
        </form>
        <form
          className="flex flex-1 gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            state.create();
          }}
        >
          <input value={state.creating} maxLength={40} onChange={(e) => state.setCreating(e.target.value)} placeholder="New league's name" aria-label="New league's name" className={FIELD} />
          <button type="submit" disabled={!state.creating.trim()} className={BUTTON}>
            Create
          </button>
        </form>
      </div>
      {state.problem ? <p className="text-xs text-[var(--status-critical)]">{state.problem}</p> : null}
    </div>
  );
}

/** How it's scored, for the leagues' side. */
function ScoringNote() {
  return (
    <section className="flex flex-col gap-1">
      <h3 className="text-[0.625rem] font-bold uppercase tracking-wide text-ink-muted">How it&rsquo;s scored</h3>
      <p className="text-[0.6875rem] leading-snug text-ink-secondary">{SCORING_RULE}</p>
    </section>
  );
}

/** What's said of the global league: who's in it, or how near you are to being (`picked`: the games your submitted
 * bracket picks). */
const globalNote = (picked: number) =>
  picked >= GAMES ? "Every submitted bracket with every game picked" : `Submit every game picked to join (${picked} of ${GAMES} submitted)`;

/**
 * On a phone, the leagues on the wall in the bracket's place: your name, joining and making a league, and the standings
 * of each you're in, the global leaderboard first.
 */
export function BracketLeagues({
  state,
  games,
  picked,
  signedIn,
  onSignIn,
  started,
  onView,
}: {
  state: BracketLeaguesState;
  games: CfpGame[];
  /** How many games your submitted bracket picks. */
  picked: number;
  signedIn: boolean;
  onSignIn: () => void;
} & Viewing) {
  if (!signedIn) return <SignInForLeagues onSignIn={onSignIn} />;
  return (
    <div className="absolute inset-0 overflow-y-auto overscroll-contain pb-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <div className="mx-auto flex max-w-xl flex-col gap-4">
        <JoinAndCreate state={state} row />
        <ScoringNote />
        <LeagueCard title={GLOBAL_NAME} note={globalNote(picked)} loaded={state.loaded[""]} me={meIn(state, true)} games={games} started={started} onView={onView} />
        {state.leagues.map((league) => (
          <LeagueCard
            key={league.code}
            title={league.name}
            code={league.code}
            loaded={state.loaded[league.code]}
            me={meIn(state, false)}
            games={games}
            onLeave={() => state.leave(league.code)}
            started={started}
            onView={onView}
          />
        ))}
      </div>
    </div>
  );
}

/** Whether the playoff's under way (its first game kicked off), and seeing a member's bracket — open only then: before,
 * no one's picks but yours are shown. */
interface Viewing {
  started: boolean;
  onView: (member: LeagueMember) => void;
}

/** From tablet width up, the wall's left column: the standings of the league picked on the right (`code`; "" global),
 * on the wall itself — no box round them. */
export function BracketLeagueStandings({
  state,
  code,
  games,
  picked,
  signedIn,
  onSignIn,
  started,
  onView,
}: {
  state: BracketLeaguesState;
  code: string;
  games: CfpGame[];
  picked: number;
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
          games={games}
          onLeave={() => state.leave(league.code)}
          all
          bare
          started={started}
          onView={onView}
        />
      ) : (
        <LeagueCard title={GLOBAL_NAME} note={globalNote(picked)} loaded={state.loaded[""]} me={meIn(state, true)} games={games} all bare started={started} onView={onView} />
      )}
    </div>
  );
}

/**
 * From tablet width up, the wall's right column: the leagues to pick from — the global leaderboard first, then yours —
 * the one picked (`code`) lit, its standings on the left — and, by the Add button at the top right, joining or making one.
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
          <h3 className="text-[0.625rem] font-bold uppercase tracking-wide text-ink-muted">Leagues</h3>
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
            <JoinAndCreate state={state} />
          </div>
        ) : null}
        <ul className="flex flex-col border border-ink-muted/50 bg-page/60">
          {choices.map((c) => {
            const on = c.code === code;
            const got = state.loaded[c.code];
            const count = got && "members" in got ? got.members.length : null;
            return (
              <li key={c.code || "global"} className="border-b border-ink-muted/30 last:border-b-0">
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => onPick(c.code)}
                  className={`flex w-full items-center gap-2 px-3 py-2 text-left text-xs transition-colors ${on ? "bg-ink-primary text-page" : "text-ink-secondary hover:text-ink-primary"}`}
                >
                  <span className="min-w-0 flex-1 truncate font-bold uppercase tracking-wide">{c.name}</span>
                  {count !== null ? <span className={`shrink-0 tabular-nums ${on ? "" : "text-ink-muted"}`}>{count}</span> : null}
                </button>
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

/** A league's members, with you as you are here (your bracket as you last submitted it — fresher than what's been
 * synced), whether it had you yet or not. */
function withMe(members: LeagueMember[], me: Mine | null): LeagueMember[] {
  if (!me) return members;
  const was = members.find((m) => m.me);
  return [...members.filter((m) => !m.me), { id: was?.id ?? "me", name: me.name || was?.name || "You", picks: me.picks, me: true }];
}

/** A league: its name, its code to invite others by, and its standings — you in them as soon as you've submitted. */
function LeagueCard({
  title,
  note,
  code,
  loaded,
  me,
  games,
  onLeave,
  all = false,
  bare = false,
  started,
  onView,
}: {
  title: string;
  note?: string;
  code?: string;
  loaded: Loaded | undefined;
  me: Mine | null;
  games: CfpGame[];
  onLeave?: () => void;
  /** Every row, not just the top SHOWN. */
  all?: boolean;
  /** On the wall itself, no box round it. */
  bare?: boolean;
} & Viewing) {
  // (Not reached, or not had yet — a league made just now isn't in anyone's synced data but yours: just you.)
  const rows = useMemo(() => (loaded ? standings(withMe("members" in loaded ? loaded.members : [], me), games) : null), [loaded, me, games]);
  const [copied, setCopied] = useState(false);
  const invite = async () => {
    if (!code) return;
    const url = inviteLink(code);
    try {
      if (navigator.share) await navigator.share({ title: `${title} — Bracket Challenge`, text: `Join my Bracket Challenge league "${title}" (code ${code})`, url });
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
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-extrabold uppercase tracking-wide text-ink-primary">{title}</h3>
          <p className="text-[0.6875rem] text-ink-muted">
            {note ?? (rows ? `${rows.length} ${rows.length === 1 ? "bracket" : "brackets"}` : "")}
            {mine ? ` · you're ${ordinal(mine.rank)}` : ""}
          </p>
        </div>
        {code ? (
          <div className="flex shrink-0 items-center gap-2">
            <span className="border border-ink-muted/60 px-1.5 py-0.5 text-[0.6875rem] font-bold tabular-nums tracking-widest text-ink-primary" title="League code">
              {code}
            </span>
            <button type="button" onClick={invite} className="text-[0.6875rem] font-bold uppercase tracking-wide text-ink-primary underline decoration-dotted">
              {copied ? "Copied" : "Invite"}
            </button>
            {onLeave ? (
              <button type="button" onClick={onLeave} className="text-[0.6875rem] uppercase tracking-wide text-ink-muted hover:text-ink-primary">
                Leave
              </button>
            ) : null}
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
 * A row of the standings: its place, the name (yours in Pro's cyan), who they've picked to win it all, and their points
 * of the most still possible. Before the playoff's under way, no one's champion but yours is shown; once it is, a name's
 * tapped to see that bracket.
 */
function StandingRow({ row, started, onView }: { row: Standing } & Viewing) {
  const me = row.member.me;
  const champion = me || started ? row.champion : null;
  return (
    <li className={`flex items-center gap-2 py-1 text-xs ${me ? "font-extrabold text-[var(--pro-cyan)]" : "text-ink-secondary"}`}>
      <span className="w-6 shrink-0 text-right tabular-nums text-ink-muted">{row.rank}</span>
      {started ? (
        <button
          type="button"
          onClick={() => onView(row.member)}
          title={me ? "Your bracket" : `${row.member.name}'s bracket`}
          className="min-w-0 flex-1 truncate text-left underline decoration-transparent decoration-dotted underline-offset-2 transition-colors hover:decoration-current"
        >
          {row.member.name}
        </button>
      ) : (
        <span className="min-w-0 flex-1 truncate">{row.member.name}</span>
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

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
