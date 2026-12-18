"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CfpGame, LeagueMember, Standing, standings } from "@/lib/cfp-bracket";
import { cleanCode, getGlobalLeague, getLeague, inviteLink, newLeagueCode } from "@/lib/bracket-leagues";
import { BracketLeague, getBracketLeagues, getBracketName, onLocalWrite, saveBracketLeagues, saveBracketName } from "@/lib/localStore";

/** How often the standings are read again (ms). */
const REFRESH_MS = 2 * 60_000;
/** How many of a league's standings show (and you, below them, where you're further down). */
const SHOWN = 25;
/** The bracket's games: every one picked puts you in the global league. */
const GAMES = 11;

type Loaded = { name: string; members: LeagueMember[] } | { error: string };

const FIELD = "min-w-0 flex-1 border border-ink-muted/60 bg-page/70 px-2 py-1.5 text-sm text-ink-primary placeholder:text-ink-muted focus:border-ink-primary focus:outline-none";
const BUTTON = "shrink-0 border border-ink-primary px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-ink-primary transition-colors hover:bg-ink-primary hover:text-page disabled:opacity-40";

/**
 * The Bracket Challenge's leagues, on the wall in the bracket's place: the name you go by, joining a league by its code
 * (or its invite link, `joinCode`) and making one, and the standings of each you're in — the global league first, every
 * bracket with every game picked.
 */
export function BracketLeagues({
  season,
  games,
  picked,
  signedIn,
  onSignIn,
  joinCode,
}: {
  season: number;
  games: CfpGame[];
  /** How many games you've picked. */
  picked: number;
  signedIn: boolean;
  onSignIn: () => void;
  /** A league's code from an invite link, to join. */
  joinCode: string | null;
}) {
  const [leagues, setLeagues] = useState<BracketLeague[]>([]);
  const [name, setName] = useState("");
  useEffect(() => {
    const read = () => {
      setLeagues(getBracketLeagues());
      setName((was) => (document.activeElement?.id === "bracket-name" ? was : getBracketName()));
    };
    read();
    return onLocalWrite(read);
  }, []);

  // Each league's standings as last read, by code ("" the global league's).
  const [loaded, setLoaded] = useState<Record<string, Loaded>>({});
  const codes = leagues.map((l) => l.code).join(",");
  const load = useCallback(async () => {
    if (!signedIn) return;
    const read = async (code: string): Promise<[string, Loaded]> => {
      try {
        if (!code) return ["", { name: "Everyone", ...(await getGlobalLeague(season)) }];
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
      if (getBracketLeagues().some((l) => l.code === code)) return setJoining("");
      setBusy(true);
      try {
        const got = await getLeague(code, season);
        saveBracketLeagues([...getBracketLeagues(), { code, name: got.name }]);
        setJoining("");
      } catch (e) {
        setProblem(e instanceof Error ? e.message : "Couldn't join it.");
      } finally {
        setBusy(false);
      }
    },
    [season]
  );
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
    saveBracketLeagues([...getBracketLeagues(), { code: newLeagueCode(), name: leagueName, owner: true }]);
    setCreating("");
  };
  const leave = (code: string) => saveBracketLeagues(getBracketLeagues().filter((l) => l.code !== code));

  if (!signedIn) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-4 text-center">
        <p className="max-w-xs text-sm text-ink-secondary">Sign in to make a league for your friends, join theirs, and see where you stand against everyone.</p>
        <button type="button" onClick={onSignIn} className={BUTTON}>
          Sign in
        </button>
      </div>
    );
  }

  return (
    <div className="absolute inset-0 overflow-y-auto overscroll-contain pb-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <div className="mx-auto flex max-w-xl flex-col gap-4">
        <label className="flex flex-col gap-1">
          <span className="text-[0.625rem] font-bold uppercase tracking-wide text-ink-muted">Your name in the standings</span>
          <input
            id="bracket-name"
            value={name}
            maxLength={24}
            placeholder="Your name"
            onChange={(e) => setName(e.target.value)}
            onBlur={() => saveBracketName(name.trim())}
            onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
            className={FIELD}
          />
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <form
            className="flex flex-1 gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void join(joining);
            }}
          >
            <input value={joining} onChange={(e) => setJoining(e.target.value)} placeholder="League code" aria-label="League code" className={`${FIELD} uppercase`} />
            <button type="submit" disabled={busy || !cleanCode(joining)} className={BUTTON}>
              Join
            </button>
          </form>
          <form
            className="flex flex-1 gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              create();
            }}
          >
            <input value={creating} maxLength={40} onChange={(e) => setCreating(e.target.value)} placeholder="New league's name" aria-label="New league's name" className={FIELD} />
            <button type="submit" disabled={!creating.trim()} className={BUTTON}>
              Create
            </button>
          </form>
        </div>
        {problem ? <p className="text-xs text-[var(--status-critical)]">{problem}</p> : null}

        <LeagueCard
          title="Everyone"
          note={picked >= GAMES ? "Every bracket with every game picked" : `Pick every game to join (${picked} of ${GAMES} picked)`}
          loaded={loaded[""]}
          games={games}
        />
        {leagues.map((league) => (
          <LeagueCard
            key={league.code}
            title={league.name}
            code={league.code}
            loaded={loaded[league.code]}
            games={games}
            // Made just now: in no one's synced data yet but yours, on its way.
            justMade={!!league.owner}
            onLeave={() => leave(league.code)}
          />
        ))}
      </div>
    </div>
  );
}

/** A league: its name, its code to invite others by, and its standings. */
function LeagueCard({
  title,
  note,
  code,
  loaded,
  games,
  justMade = false,
  onLeave,
}: {
  title: string;
  note?: string;
  code?: string;
  loaded: Loaded | undefined;
  games: CfpGame[];
  justMade?: boolean;
  onLeave?: () => void;
}) {
  const rows = useMemo(() => (loaded && "members" in loaded ? standings(loaded.members, games) : null), [loaded, games]);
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
  const shown = rows ? rows.slice(0, SHOWN) : [];
  const missing = loaded && "error" in loaded && !(justMade && /no league/i.test(loaded.error));
  return (
    <section className="flex flex-col gap-2 border border-ink-muted/50 bg-page/60 p-3">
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
      ) : missing ? (
        <p className="text-xs text-ink-secondary">{"error" in loaded ? loaded.error : ""}</p>
      ) : rows && rows.length > 0 ? (
        <ol className="flex flex-col">
          {shown.map((row) => (
            <StandingRow key={row.member.id} row={row} />
          ))}
          {mine && !shown.includes(mine) ? (
            <>
              <li aria-hidden className="text-center text-xs leading-none text-ink-muted">⋯</li>
              <StandingRow row={mine} />
            </>
          ) : null}
        </ol>
      ) : (
        <p className="text-xs text-ink-muted">{code ? "Just you so far — send the code to whoever you want in it." : "No one yet."}</p>
      )}
    </section>
  );
}

function StandingRow({ row }: { row: Standing }) {
  return (
    <li className={`flex items-center gap-2 py-1 text-xs ${row.member.me ? "font-extrabold text-ink-primary" : "text-ink-secondary"}`}>
      <span className="w-6 shrink-0 text-right tabular-nums text-ink-muted">{row.rank}</span>
      <span className="min-w-0 flex-1 truncate">{row.member.name}</span>
      {row.champion?.logo ? (
        // eslint-disable-next-line @next/next/no-img-element -- ESPN's own logo, on a static export
        <img src={row.champion.logo} alt={row.champion.name} title={`Champion: ${row.champion.name}`} className="h-4 w-4 shrink-0 object-contain" />
      ) : (
        <span className="h-4 w-4 shrink-0" />
      )}
      <span className="w-10 shrink-0 text-right tabular-nums text-ink-primary">{row.points}</span>
      <span className="w-12 shrink-0 text-right tabular-nums text-ink-muted">/ {row.possible}</span>
    </li>
  );
}

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
