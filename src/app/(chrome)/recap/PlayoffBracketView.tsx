"use client";

import { useEffect } from "react";
import type { GraphicTeam } from "@/lib/recap-graphic-data";
import { advancing, BracketGame, BracketSpot, bracketCaption, NO_BRACKET, PlayoffBracket, playoffBracketText, weeksName } from "@/lib/playoff-bracket";

/** A team's line in a game: its seed, logo and name, and its points once it's played — the winner lit, the loser
 * faded; with no team yet, where it comes from ("Winner of 4/5"). */
function TeamLine({ spot, game, on, last = false, teams }: { spot: BracketSpot; game: BracketGame; on: number | null; last?: boolean; teams: Record<number, GraphicTeam> }) {
  const team = spot.team;
  if (!team) {
    return (
      <div className="rn-bracket-team rn-bracket-tbd">
        <span className="rn-bracket-seed" />
        <span className="rn-bracket-name">{spot.from ?? "TBD"}</span>
      </div>
    );
  }
  const logo = teams[team.rosterId]?.avatar ?? null;
  // The team that moves on lit — the winner, or on the way to last place the loser — the other faded.
  const state = game.winner == null || on == null ? "" : on === team.rosterId ? "rn-bracket-won" : "rn-bracket-lost";
  return (
    <div className={`rn-bracket-team ${state}`}>
      <span className="rn-bracket-seed">{team.seed}</span>
      <span className="rn-bracket-logo">
        {/* eslint-disable-next-line @next/next/no-img-element -- a remote Sleeper avatar on a static export */}
        {logo ? <img src={logo} alt="" /> : team.teamName.charAt(0)}
      </span>
      <span className="rn-bracket-name">{team.teamName}</span>
      {/* The team that finishes last, marked. */}
      {last && on === team.rosterId ? <span aria-label="Last place">🚽</span> : null}
      {team.points != null ? <span className="rn-bracket-points">{team.points.toFixed(2)}</span> : null}
    </div>
  );
}

/**
 * A bracket section's card (winners, mid or losers): the league's bracket as it stood the recap's week — each round a column (its name and
 * week over it), its games down it, the next round's games centred between the two that feed them; the top seeds'
 * byes at the foot of the first. Before the playoffs it's the bracket the standings would make, and says so. The
 * section's text (what's copied, and drawn in the image) kept to it as the week's data comes in (`text`, `onText`).
 */
export function PlayoffBracketView({
  bracket,
  empty = NO_BRACKET.winners,
  ready,
  teams,
  text,
  onText,
}: {
  bracket: PlayoffBracket | null;
  /** What it says while there's no bracket to show. */
  empty?: string;
  /** The week's data is in (so the text's worth writing from it). */
  ready: boolean;
  teams: Record<number, GraphicTeam>;
  text: string;
  onText: (text: string) => void;
}) {
  const want = playoffBracketText(bracket, empty);
  useEffect(() => {
    if (ready && text !== want) onText(want);
  }, [ready, text, want, onText]);

  if (!bracket) return <p className="rn-caption">{empty}</p>;
  return (
    <div className={`rn-bracket${bracket.advance === "loser" ? " rn-bracket-toilet" : ""}`}>
      <p className="rn-caption">{bracketCaption(bracket)}</p>
      <div className="rn-bracket-rounds">
        {bracket.rounds.map((round, i) => (
          <div key={round.round} className="rn-bracket-round">
            <div className="rn-bracket-head">
              <span className="rn-bracket-round-name">{round.name}</span>
              {/* (A round named by its weeks, as the mid bracket's are, doesn't say them twice.) */}
              {round.name !== weeksName(round.weeks) ? (
                <span className="rn-bracket-week">{round.weeks.length > 1 ? `Wk ${round.weeks[0]}–${round.weeks[round.weeks.length - 1]}` : `Wk ${round.weeks[0]}`}</span>
              ) : null}
            </div>
            <div className="rn-bracket-games">
              {round.games.map((game) => (
                <div key={game.id} className="rn-bracket-game">
                  {game.note ? <span className="rn-bracket-note">{game.note}</span> : null}
                  {game.spots.map((spot, k) => (
                    <TeamLine key={k} spot={spot} game={game} on={advancing(bracket, game)} last={bracket.advance === "loser" && i === bracket.rounds.length - 1} teams={teams} />
                  ))}
                </div>
              ))}
              {i === 0 && bracket.byes.length > 0 ? (
                <div className="rn-bracket-game rn-bracket-byes">
                  <span className="rn-bracket-note">Byes</span>
                  {bracket.byes.map((t) => (
                    <TeamLine key={t.rosterId} spot={{ team: t }} game={{ id: "bye", spots: [{ team: t }, { team: null }], winner: null }} on={null} teams={teams} />
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
