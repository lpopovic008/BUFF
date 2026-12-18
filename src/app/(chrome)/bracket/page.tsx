"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { WallRoom } from "@/components/WallRoom";
import { BracketSubmit } from "@/components/BracketSubmit";
import { BEFORE_ODDS, BracketWall, Star, BracketWallHandle, BracketViewport } from "@/components/BracketWall";
import { BracketFloorMap } from "@/components/BracketFloorMap";
import { BracketLeaguePicker, BracketLeagues, BracketLeagueStandings, useBracketLeagues } from "@/components/BracketLeagues";
import { Popup } from "@/components/ui/Popup";
import { SignInChoices } from "@/components/AuthChoices";
import { useSession } from "@/lib/auth";
import { supabaseConfigured } from "@/lib/supabase";
import { BracketPicks, bracketView, CfpGame, cfpSeason, entryToSubmit, gamesPicked, getCfpGames, holdOdds, LeagueMember, samePicks, TIEBREAKER, withoutPick, withPick } from "@/lib/cfp-bracket";
import { getBracketEntry, getBracketPicks, onLocalWrite, saveBracketEntry, saveBracketPicks } from "@/lib/localStore";
import { cleanCode } from "@/lib/bracket-leagues";
import { TABLET_UP } from "@/lib/layout";

/** How often the games are read again while any's on or about to be (ms). */
const LIVE_MS = 60_000;

/** Where the horizon lies (a share of the room's height): higher than the other rooms', the wall's bracket given more of it. */
const FLOOR_SHARE = 0.64;

/** Where each game's odds are held as they were at kickoff, in this browser (see holdOdds). */
const oddsKey = (season: number) => `commish:bracket-odds:${season}`;
function readHeldOdds(season: number): Record<string, Record<string, number>> {
  try {
    const raw = JSON.parse(localStorage.getItem(oddsKey(season)) ?? "{}");
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}
function saveHeldOdds(season: number, held: Record<string, Record<string, number>>) {
  try {
    localStorage.setItem(oddsKey(season), JSON.stringify(held));
  } catch {
    // (Not kept, then: ESPN's own are used.)
  }
}

/** Heard as the screen crosses tablet width. */
const onTabletChange = (fn: () => void) => {
  const query = window.matchMedia(TABLET_UP);
  query.addEventListener("change", fn);
  return () => query.removeEventListener("change", fn);
};

/**
 * The Bracket Challenge: the College Football Playoff's bracket along the back wall — every game, who's in it, and
 * your pick to win each, each pick open to change till its game kicks off — and on the floor a map of the whole
 * bracket, the part the wall's showing marked out on it. Or, in its place on the wall, the leagues: yours, made or
 * joined by a code, and the global one, every bracket with every game picked. From tablet width up the wall has all of
 * it at once, in three columns: the standings of the league picked on the left, the bracket in the middle, and the
 * leagues to pick from (and to join and make) on the right. Picks go with your account, so signing
 * in's asked for first. Brought here by a league's invite link (?join=CODE), it's the leagues that are up, to join it — as they are from
 * the home page's call to them (?view=leagues).
 */
export default function BracketPage() {
  const season = useMemo(() => cfpSeason(), []);
  const { session, loaded } = useSession();
  const signedIn = !supabaseConfigured || !!session;
  // Asked to sign in on arrival; closed, the bracket's still there to look at.
  const [asked, setAsked] = useState(false);
  const askOpen = loaded && !signedIn && !asked;
  // The bracket, or the leagues — and a league to join, from an invite link.
  const [view, setView] = useState<"bracket" | "leagues">("bracket");
  const [joinCode, setJoinCode] = useState<string | null>(null);
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const code = cleanCode(query.get("join") ?? "");
    if (!code && query.get("view") !== "leagues") return;
    queueMicrotask(() => {
      if (code) setJoinCode(code);
      setView("leagues");
    });
  }, []);

  const wide = useSyncExternalStore(onTabletChange, () => window.matchMedia(TABLET_UP).matches, () => false);
  // The league whose standings are up ("" the global leaderboard): one joined or made, picked as it is.
  const [leagueCode, setLeagueCode] = useState("");
  const added = useCallback((code: string) => {
    setLeagueCode(code);
    setView("leagues");
  }, []);
  const leagues = useBracketLeagues({ season, signedIn, joinCode, onAdded: added });
  // (One since left: the global leaderboard instead.)
  const shownCode = leagueCode && leagues.leagues.some((l) => l.code === leagueCode) ? leagueCode : "";

  const [games, setGames] = useState<CfpGame[] | null | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    let timer = 0;
    const load = async () => {
      const fetched = await getCfpGames(season);
      if (cancelled) return;
      // Each game's odds as they stood at kickoff.
      let got = fetched;
      if (fetched) {
        const held = holdOdds(fetched, readHeldOdds(season));
        saveHeldOdds(season, held.held);
        got = held.games;
      }
      setGames((was) => got ?? (was && was.length ? was : null));
      const soon = (got ?? []).some((g) => g.state === "in" || (g.state === "pre" && g.at !== null && g.at - Date.now() < 30 * 60_000));
      timer = window.setTimeout(load, soon ? LIVE_MS : 5 * LIVE_MS);
    };
    void load();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [season]);

  const [picks, setPicks] = useState<BracketPicks>({});
  // Your bracket as you last submitted it: what the leagues score.
  const [entry, setEntry] = useState<BracketPicks | null>(null);
  useEffect(() => {
    const read = () => {
      setPicks(getBracketPicks(String(season)));
      setEntry(getBracketEntry(String(season)));
    };
    read();
    // (A sync from another device brings its picks in.)
    return onLocalWrite(read);
  }, [season]);
  const pick = useCallback(
    (slotId: string, teamId: string) => {
      // Your pick tapped again: taken off.
      const was = getBracketPicks(String(season));
      const next = was[slotId] === teamId ? withoutPick(was, slotId) : withPick(was, slotId, teamId);
      saveBracketPicks(String(season), next);
      setPicks(next);
    },
    [season]
  );

  // A minute's tick, so a game's pick closes as it kicks off.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  const { slots } = useMemo(() => bracketView(games ?? [], picks, now), [games, picks, now]);
  // Under way once its first game's kicked off: only then are others' brackets to be seen.
  const started = (games ?? []).some((g) => g.state !== "pre" || (g.at !== null && g.at <= now));
  // Someone's bracket, from the standings (null: yours, the one to pick).
  const [viewing, setViewing] = useState<LeagueMember | null>(null);
  const other = started && viewing && !viewing.me ? viewing : null;
  const view_ = useCallback((member: LeagueMember) => {
    setViewing(member.me ? null : member);
    setView("bracket");
  }, []);
  const shownSlots = useMemo(() => (other ? bracketView(games ?? [], other.picks, now).slots : slots), [other, games, now, slots]);
  // The tiebreaker: yours to set till the championship kicks off.
  const championship = slots.get("F")?.game;
  const finalKicked = !!championship && (championship.state !== "pre" || (championship.at !== null && championship.at <= now));
  const setTiebreaker = (value: string) => {
    const next = { ...getBracketPicks(String(season)) };
    if (value) next[TIEBREAKER] = value;
    else delete next[TIEBREAKER];
    saveBracketPicks(String(season), next);
    setPicks(next);
  };
  // What submitting would make your bracket, and whether that's other than what you have.
  const toSubmit = useMemo(() => entryToSubmit(slots, picks, entry, now), [slots, picks, entry, now]);
  const unsubmitted = entry ? !samePicks(toSubmit, entry) : Object.keys(toSubmit).length > 0;
  const left = [...slots.values()].filter((v) => v.open && !v.pick).length;
  const submit = () => {
    saveBracketEntry(String(season), toSubmit);
    setEntry(toSubmit);
  };
  const submittedGames = entry ? gamesPicked(entry) : 0;

  const wall = useRef<BracketWallHandle>(null);
  const [viewport, setViewport] = useState<BracketViewport | null>(null);

  // The bracket on the wall, or word of why it isn't.
  const bracket =
    games === undefined ? (
      <p className="p-2 text-sm text-ink-secondary">Loading the playoff…</p>
    ) : (
      <>
        <BracketWall
          slots={shownSlots}
          canPick={signedIn && !other}
          onPick={pick}
          onViewport={setViewport}
          handle={wall}
          tiebreaker={{ value: (other ? other.picks : picks)[TIEBREAKER] ?? "", editable: signedIn && !other && !finalKicked, onChange: setTiebreaker }}
          // Under it, scrolling with it: what a starred number is, and (bottom right) submitting your bracket.
          footer={
            games && games.length > 0 ? (
              <>
                <p className="min-w-0 max-w-xs text-[0.5625rem] leading-snug text-ink-muted">
                  <Star /> {BEFORE_ODDS}
                </p>
                {signedIn && !other ? <BracketSubmit submitted={entry !== null} unsubmitted={unsubmitted} left={left} onSubmit={submit} /> : null}
              </>
            ) : undefined
          }
        />
        {games === null ? (
          <p className="pointer-events-none absolute inset-x-0 bottom-1 text-center text-xs text-ink-secondary">Couldn&rsquo;t reach ESPN for the playoff&rsquo;s games.</p>
        ) : games.length === 0 ? (
          <p className="pointer-events-none absolute inset-x-0 bottom-1 text-center text-xs text-ink-secondary">The playoff&rsquo;s games aren&rsquo;t set yet.</p>
        ) : null}
      </>
    );

  // What it is, over the bracket.
  const title = (
    <h2 className="min-w-0 truncate text-xs font-extrabold uppercase tracking-wide text-ink-primary sm:text-sm">
      Bracket Challenge <span className="font-semibold text-ink-muted">· CFP {season}–{String(season + 1).slice(2)}</span>
    </h2>
  );
  // Whose bracket it is, when it's someone else's: and the way back to yours.
  const viewingNote = other ? (
    <p className="flex min-w-0 items-center gap-2 text-[0.6875rem] text-ink-secondary">
      <span className="min-w-0 truncate">
        <span className="font-extrabold text-ink-primary">{other.name}</span>&rsquo;s bracket
      </span>
      <button type="button" onClick={() => setViewing(null)} className="shrink-0 font-bold uppercase tracking-wide text-ink-primary underline decoration-dotted">
        Back to yours
      </button>
    </p>
  ) : null;

  return (
    <>
      <WallRoom
        title="Bracket Challenge"
        floorShare={FLOOR_SHARE}
        floor={
          wide || view === "bracket"
            ? (room) => <BracketFloorMap room={room} slots={shownSlots} viewport={viewport} onAim={(x, y, smooth) => wall.current?.centerOn(x, y, smooth)} />
            : null
        }
      >
        <section aria-label="Bracket" className="relative min-w-0 flex-1">
          <div className="absolute inset-x-0 bottom-0" style={{ top: "calc(var(--header-h, 0px) + 0.625rem)" }}>
            {wide ? (
              // From tablet width up: the standings, the bracket (its title over it), and the leagues, side by side.
              <div className="grid h-full grid-cols-[14rem_minmax(0,1fr)_14rem] gap-4 lg:grid-cols-[17rem_minmax(0,1fr)_17rem] lg:gap-6">
                <div className="relative min-h-0">
                  <BracketLeagueStandings state={leagues} code={shownCode} games={games ?? []} picked={submittedGames} signedIn={signedIn} onSignIn={() => setAsked(false)} started={started} onView={view_} />
                </div>
                <div className="flex min-h-0 flex-col">
                  <div className="flex items-center justify-between gap-3 pb-2">
                    {title}
                    {viewingNote}
                  </div>
                  <div className="relative min-h-0 flex-1">{bracket}</div>
                </div>
                <div className="relative min-h-0">
                  <BracketLeaguePicker state={leagues} code={shownCode} onPick={setLeagueCode} signedIn={signedIn} onSignIn={() => setAsked(false)} />
                </div>
              </div>
            ) : (
              <div className="flex h-full flex-col">
                <div className="flex items-center justify-between gap-3 pb-2">
                  {title}
                  <div role="tablist" aria-label="Bracket Challenge" className="flex shrink-0 border border-ink-muted/60 text-[0.6875rem] font-bold uppercase tracking-wide">
                    {(["bracket", "leagues"] as const).map((v) => (
                      <button
                        key={v}
                        type="button"
                        role="tab"
                        aria-selected={view === v}
                        onClick={() => setView(v)}
                        className={`px-2.5 py-1 transition-colors ${view === v ? "bg-ink-primary text-page" : "text-ink-secondary hover:text-ink-primary"}`}
                      >
                        {v === "bracket" ? "Bracket" : "Leagues"}
                      </button>
                    ))}
                  </div>
                </div>
                {view === "bracket" && viewingNote ? <div className="pb-2">{viewingNote}</div> : null}
                <div className="relative min-h-0 flex-1">
                  {view === "leagues" ? (
                    <BracketLeagues state={leagues} games={games ?? []} picked={submittedGames} signedIn={signedIn} onSignIn={() => setAsked(false)} started={started} onView={view_} />
                  ) : (
                    bracket
                  )}
                </div>
              </div>
            )}
          </div>
        </section>
      </WallRoom>
      <Popup title="Bracket Challenge" open={askOpen} onClose={() => setAsked(true)}>
        <p className="text-sm text-ink-secondary">
          Sign in to pick the College Football Playoff, every game to the championship, and play your friends in a league of your own. Your picks are saved to your account.
        </p>
        <SignInChoices returnPath={joinCode ? `/bracket?join=${joinCode}` : "/bracket"} />
      </Popup>
    </>
  );
}
