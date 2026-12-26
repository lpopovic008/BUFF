"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { GameStarters, GroupedStarter } from "@/lib/my-starters";
import { NFLGame } from "@/lib/nfl-schedule";
import { LIVE_TTL_SECONDS } from "@/lib/live-clock";
import { FeedCandidate, GamePlay, getGamePlays, HeldPlays, holdPlays, isSamePlay, noteScoreboardSnap, playFirstSeenAt, playFromLastPlay, playersInPlay, runningClock, splitTries, TRY_ID_SUFFIX } from "@/lib/play-by-play";
import { checkAgainstOfficial, LinePlayer, linesForPlays, PlayLine } from "@/lib/play-lines";

/** A play — with whichever of your starters were part of it (none, in the all-plays view, for most) — and everyone in it, a line each. */
export interface FeedEntry {
  play: GamePlay;
  game: NFLGame;
  /** Your starters in the play. */
  players: GroupedStarter[];
  /** Everyone the play names, then the defense when it scored — each with the play's standard PPR points and their game total through it. */
  lines: PlayLine[];
}

/** A game where a team has the ball inside the 20 right now — in your-players view, only a team you have starters on. */
export interface RedZoneNow {
  game: NFLGame;
  team: string;
  downDistance: string | null;
  players: GroupedStarter[];
}

export interface RedZoneFeed {
  /** Newest first. */
  entries: FeedEntry[];
  redZone: RedZoneNow[];
  /** Games have started but no play-by-play has arrived yet. */
  loading: boolean;
}

// A game in progress re-reads its play-by-play when the scoreboard shows a new
// play that one of your starters was in, or a score — and otherwise at most
// this often, so the plays in between still fill in.
const BACKFILL_MS = 60_000;
/** How many of the play-by-play's latest plays the scoreboard's latest is looked for among, worded its own way. */
const SAME_PLAY_REACH = 4;

function candidatesOf(players: GroupedStarter[]): FeedCandidate[] {
  return players.map((p) => ({ playerId: p.playerId, name: p.name, position: p.position, team: p.team }));
}

/** How long a play the scoreboard showed is kept on, once it has moved on, waiting for the play-by-play to have it. */
const SCOREBOARD_KEEP_MS = 10 * 60_000;
/** How many of each game's latest scoreboard plays are kept. */
const SCOREBOARD_KEEP = 6;
// Each game's latest plays as the scoreboard showed them, oldest first — kept after it moves on (to the try after
// a touchdown, say) until the play-by-play has them, so a play shown isn't taken down before it's in.
const scoreboardSeen = new Map<string, GamePlay[]>();

/**
 * A game's plays, with the scoreboard's latest play added on the end until
 * the play-by-play catches up to it — and the ones it showed before that,
 * while the game's on, until the play-by-play has those too.
 */
export function withScoreboardPlay(game: NFLGame, plays: GamePlay[]): GamePlay[] {
  const live = game.live;
  const now = runningClock(game.statusDetail);
  // The snap coming up, for the play that follows it (see noteScoreboardSnap): "2nd & 6 at BUF 23".
  const [downDistance, yardLine] = (live?.downDistance ?? "").split(" at ");
  noteScoreboardSnap(game.id, live?.lastPlay?.id ?? null, {
    ...now,
    downDistance: downDistance || null,
    ...(live?.yardsToEndzone !== undefined ? { yardsToEndzone: live.yardsToEndzone } : {}),
    ...(yardLine ? { yardLine } : {}),
    offense: live?.possession ?? null,
  });
  const last = live?.lastPlay;
  const synthetic = last ? playFromLastPlay(game.id, last, playFirstSeenAt(last.id), now) : null;
  const at = Date.now();
  const seen = [...(scoreboardSeen.get(game.id) ?? []).filter((s) => s.id !== synthetic?.id && at - (s.at ?? 0) < SCOREBOARD_KEEP_MS), ...(synthetic ? [synthetic] : [])].slice(
    -SCOREBOARD_KEEP
  );
  scoreboardSeen.set(game.id, seen);
  // Only the latest once the game's not on (between quarters it can still be showing it).
  const showing = game.state === "in" ? seen : synthetic ? [synthetic] : [];
  const added: GamePlay[] = [];
  let passed = false;
  for (let i = showing.length - 1; i >= 0; i--) {
    const play = showing[i];
    // Caught up to: the same play, though the scoreboard may word a score its own way (see isSamePlay) — among the
    // last few, a score's try and the kickoff after it maybe in by then too, and the plays shown since.
    const reach = SAME_PLAY_REACH + (showing.length - 1 - i);
    const caughtUp = plays.some((p) => p.id === play.id) || plays.slice(-reach).some((p) => isSamePlay(p, play));
    if (caughtUp) passed = true;
    // Not in, though a play shown after it is: the play-by-play has moved past it, put right or taken out.
    else if (!passed) added.unshift(play);
  }
  return added.length > 0 ? [...plays, ...added] : plays;
}

/**
 * Each started game's play-by-play, by game id. Final games are fetched
 * once; a game in progress re-reads when the scoreboard shows a new play
 * that one of the game's listed players was in, or a score — and otherwise
 * every BACKFILL_MS. Pass in games re-read on each live-clock tick and it
 * keeps itself current. Fetches are shared (see getGamePlays), so two
 * callers on the same tick make one request.
 */
export function useGamePlays(games: GameStarters[]): Record<string, GamePlay[]> {
  const [playsByGame, setPlaysByGame] = useState<Record<string, GamePlay[]>>({});
  const lastFetchAt = useRef(new Map<string, number>());
  /** The scoreboard's latest play id as of each game's last fetch. */
  const fetchedThrough = useRef(new Map<string, string | null>());
  /** Finished games whose final play-by-play is in hand. */
  const finalFetched = useRef(new Set<string>());
  /** Each game's plays as last shown, with any a fresh read left out kept on for now (see holdPlays). */
  const held = useRef(new Map<string, HeldPlays>());
  /** Each game's last fresh read, so the same read handed back again isn't counted twice. */
  const lastRead = useRef(new Map<string, GamePlay[]>());

  useEffect(() => {
    let cancelled = false;
    const now = Date.now();
    const load = (gameId: string, ttlSeconds: number, final: boolean) => {
      lastFetchAt.current.set(gameId, now);
      if (final) finalFetched.current.add(gameId);
      void getGamePlays(gameId, ttlSeconds).then((plays) => {
        if (plays === null) {
          // Try again on a later tick.
          if (final) finalFetched.current.delete(gameId);
        }
        if (cancelled && plays === null) return;
        if (plays === null) {
          setPlaysByGame((prev) => (gameId in prev ? prev : { ...prev, [gameId]: [] }));
          return;
        }
        if (lastRead.current.get(gameId) === plays && !final) return;
        lastRead.current.set(gameId, plays);
        // A play already shown stays up until ESPN's put-right version of it is in, or it's really been taken out.
        const next = holdPlays(held.current.get(gameId), plays, final);
        held.current.set(gameId, next);
        setPlaysByGame((prev) => (prev[gameId] === next.plays ? prev : { ...prev, [gameId]: next.plays }));
      });
    };

    for (const { game, players } of games) {
      if (game.state === "pre") continue;
      if (game.state === "post") {
        // Fresh once more at the final whistle, then never again.
        if (!finalFetched.current.has(game.id)) load(game.id, lastFetchAt.current.has(game.id) ? 0 : Infinity, true);
        continue;
      }
      const last = lastFetchAt.current.get(game.id);
      const lastPlay = game.live?.lastPlay ?? null;
      if (last === undefined) {
        fetchedThrough.current.set(game.id, lastPlay?.id ?? null);
        load(game.id, LIVE_TTL_SECONDS, false);
        continue;
      }
      const stale = now - last >= BACKFILL_MS;
      if (!lastPlay) {
        if (stale) load(game.id, LIVE_TTL_SECONDS, false);
        continue;
      }
      if (lastPlay.id === fetchedThrough.current.get(game.id)) continue;
      const mine = playersInPlay(playFromLastPlay(game.id, lastPlay, now), candidatesOf(players)).length > 0;
      if (mine || lastPlay.scoreValue > 0 || stale) {
        fetchedThrough.current.set(game.id, lastPlay.id);
        load(game.id, LIVE_TTL_SECONDS, false);
      }
    }
    return () => {
      cancelled = true;
    };
  }, [games]);

  return playsByGame;
}

/** Your players' plays only, or every play of every game. */
export type FeedScope = "mine" | "all";

/**
 * This week's plays, newest first, plus who's in the red zone right now. With
 * scope "mine", only the plays your starters are part of, across the games
 * they're playing in; with "all", every play of every game that's started
 * (games without your starters are only fetched once you ask for them).
 * Follows the games it's handed: pass in games re-read on each tick of the
 * live clock and it keeps itself current.
 *
 * `starters` is your starters grouped by game; `weekGames` is every game of the week.
 * Each play lists everyone in it, matched by name to your starters or else to
 * `teamPlayers`, for their photos and positions.
 */
export function useRedZoneFeed(
  starters: GameStarters[],
  weekGames: NFLGame[],
  scope: FeedScope,
  /** Who a play's names can be matched to, by team, likeliest first. */
  teamPlayers: Map<string, LinePlayer[]>,
  /** Sleeper's official stat lines so far this week, by player id — each player's running line checked against it. */
  official?: Record<string, Record<string, number>>
): RedZoneFeed {
  const games = useMemo<GameStarters[]>(() => {
    if (scope === "mine") return starters.filter((g) => g.players.length > 0);
    const playersByGame = new Map(starters.map((g) => [g.game.id, g.players]));
    return weekGames.map((game) => ({ game, players: playersByGame.get(game.id) ?? [] }));
  }, [starters, weekGames, scope]);

  const playsByGame = useGamePlays(games);
  // The minute it is (plays age into Sleeper's official count — see checkAgainstOfficial).
  const [minute, setMinute] = useState(0);
  useEffect(() => {
    const update = () => setMinute(Math.floor(Date.now() / 60_000));
    update();
    const id = window.setInterval(update, 15_000);
    return () => window.clearInterval(id);
  }, []);
  // Each game's entries as last worked out, kept while nothing they're made from has changed — so a new
  // play works out only its own game's again, not the thousands of plays in the rest by late Sunday.
  const [byGame] = useState(() => new Map<string, { key: unknown[]; entries: FeedEntry[] }>());

  const entries = useMemo(() => {
    const out: FeedEntry[] = [];
    for (const { game, players } of games) {
      if (game.state === "pre") continue;
      const fetched = playsByGame[game.id] ?? [];
      const shown = withScoreboardPlay(game, fetched);
      // Each touchdown's try a play of its own, never in with the touchdown.
      const plays = splitTries(shown, [game.homeTeam, game.awayTeam]);
      const added = shown === fetched ? null : JSON.stringify(shown.slice(fetched.length));
      // Worked out again as Sleeper's official lines change, and each minute (as plays age into its count).
      const key = [fetched, added, players.map((p) => p.playerId).join(), teamPlayers, scope, game.homeTeam, game.awayTeam, official, minute];
      const kept = byGame.get(game.id);
      if (kept && kept.key.every((k, i) => k === key[i])) {
        // The game itself as it stands now (its status, for a play between quarters).
        if (kept.entries[0]?.game !== game) kept.entries = kept.entries.map((e) => ({ ...e, game }));
        out.push(...kept.entries);
        continue;
      }
      const gameEntries: FeedEntry[] = [];
      const candidates = candidatesOf(players);
      const byId = new Map(players.map((p) => [p.playerId, p]));
      // In game order, so each player's running total builds up play by play.
      plays.sort((a, b) => a.sequence - b.sequence);
      // Names are matched to your starters first, then to everyone else on the two teams.
      const pool: LinePlayer[] = [...players, ...(teamPlayers.get(game.homeTeam) ?? []), ...(teamPlayers.get(game.awayTeam) ?? [])];
      const myDefenses = new Set(players.filter((p) => p.position === "DEF" && p.team).map((p) => p.team!));
      const lines = linesForPlays(plays, [game.homeTeam, game.awayTeam], pool, myDefenses);
      // Each player's running line kept to Sleeper's official one (a call overturned after it came in).
      checkAgainstOfficial(plays, lines, official, minute * 60_000, (p) => playFirstSeenAt(p.id.replace(TRY_ID_SUFFIX, "")));
      for (const play of plays) {
        const matched = playersInPlay(play, candidates);
        if (matched.length === 0 && scope === "mine") continue;
        const involved = matched.map((c) => byId.get(c.playerId)).filter((p): p is GroupedStarter => !!p);
        gameEntries.push({ play, game, players: involved, lines: lines.get(play.id) ?? [] });
      }
      byGame.set(game.id, { key, entries: gameEntries });
      out.push(...gameEntries);
    }
    return out.sort((a, b) => {
      const byTime = (b.play.at ?? 0) - (a.play.at ?? 0);
      return byTime !== 0 ? byTime : b.play.sequence - a.play.sequence;
    });
  }, [games, playsByGame, scope, teamPlayers, byGame, official, minute]);

  const redZone = useMemo(() => {
    const out: RedZoneNow[] = [];
    for (const { game, players } of games) {
      const live = game.live;
      if (game.state !== "in" || !live?.isRedZone || !live.possession) continue;
      // The drive's over once it's scored (or tried a field goal): not still in the red zone through the try and the
      // kickoff, as the scoreboard can have it.
      const last = live.lastPlay;
      if (last && (last.scoreValue > 0 || /field goal|extra point|two-point|touchdown/i.test(`${last.type} ${last.text}`))) continue;
      const onOffense = players.filter((p) => p.team === live.possession && p.position !== "DEF");
      if (onOffense.length > 0 || scope === "all") out.push({ game, team: live.possession, downDistance: live.downDistance, players: onOffense });
    }
    return out;
  }, [games, scope]);

  const started = games.filter((g) => g.game.state !== "pre");
  const loading = started.length > 0 && !started.some((g) => g.game.id in playsByGame);

  return { entries, redZone, loading };
}
