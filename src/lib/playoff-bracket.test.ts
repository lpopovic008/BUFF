import test from "node:test";
import assert from "node:assert/strict";
import { playoffBracket, playoffBracketText, roundName, roundWeeks, seedOrder } from "./playoff-bracket";

const seeds = Array.from({ length: 10 }, (_, i) => ({ rosterId: i + 101, teamName: `Team ${i + 1}` }));

test("seedOrder pairs the top seed with the lowest, so the top two can only meet in the final", () => {
  assert.deepEqual(seedOrder(8), [1, 8, 4, 5, 2, 7, 3, 6]);
  assert.deepEqual(seedOrder(4), [1, 4, 2, 3]);
});

test("roundName and roundWeeks name and time each round", () => {
  assert.deepEqual([1, 2, 3].map((r) => roundName(r, 3)), ["Round 1", "Semifinals", "Championship"]);
  assert.deepEqual([1, 2, 3, 4].map((r) => roundName(r, 4)), ["Round 1", "Quarterfinals", "Semifinals", "Championship"]);
  assert.deepEqual(roundWeeks(3, 3, 15, 0), [17]);
  assert.deepEqual(roundWeeks(2, 3, 15, 1), [17, 18]);
  assert.deepEqual(roundWeeks(3, 3, 15, 2), [17, 18]);
});

test("before the playoffs, the bracket the standings would make: byes for the top seeds, the rest paired", () => {
  const b = playoffBracket({ week: 9, startWeek: 15, playoffTeams: 6, seeds, bracket: [], pointsOf: () => null })!;
  assert.equal(b.projected, true);
  assert.deepEqual(b.byes.map((t) => t.seed), [1, 2]);
  assert.deepEqual(b.rounds.map((r) => [r.name, r.weeks[0], r.games.length]), [["Round 1", 15, 2], ["Semifinals", 16, 2], ["Championship", 17, 1]]);
  assert.deepEqual(b.rounds[0].games.map((g) => g.teams.map((t) => t?.seed)), [[4, 5], [3, 6]]);
  // The top seed waits on the 4–5 game's winner.
  assert.deepEqual(b.rounds[1].games.map((g) => g.teams.map((t) => t?.seed ?? null)), [[1, null], [2, null]]);
  assert.match(playoffBracketText(b), /If the season ended after week 9:[\s\S]*\(4\) Team 4 vs \(5\) Team 5[\s\S]*Byes: \(1\) Team 1, \(2\) Team 2/);
});

test("during the playoffs, the league's own bracket with only what was decided by that week", () => {
  const bracket = [
    { r: 1, m: 1, t1: 104, t2: 105, w: 105, l: 104 },
    { r: 1, m: 2, t1: 103, t2: 106, w: 103, l: 106 },
    { r: 2, m: 3, t1: 101, t2: 105, w: 101, l: 105 },
    { r: 2, m: 4, t1: 102, t2: 103, w: 103, l: 102 },
    { r: 3, m: 5, t1: 101, t2: 103, w: 101, l: 103, p: 1 },
    { r: 3, m: 6, t1: 105, t2: 102, w: 102, l: 105, p: 3 },
    { r: 3, m: 7, t1: 104, t2: 106, w: 104, l: 106, p: 5 },
  ];
  const pointsOf = (rosterId: number, w: number) => (w <= 15 ? rosterId - 0.5 : null);
  const b = playoffBracket({ week: 15, startWeek: 15, playoffTeams: 6, seeds, bracket, pointsOf })!;
  assert.equal(b.projected, false);
  // Week 15's games played and won; the semifinals' teams known (the round before is over), not yet played.
  assert.deepEqual(b.rounds[0].games.map((g) => [g.winner, g.teams[0]?.points]), [[105, 103.5], [103, 102.5]]);
  assert.deepEqual(b.rounds[1].games.map((g) => [g.teams.map((t) => t?.rosterId), g.winner, g.teams[0]?.points]), [[[101, 105], null, null], [[102, 103], null, null]]);
  // The final not known yet; the 5th place game left out.
  assert.deepEqual(b.rounds[2].games.map((g) => [g.teams, g.note]), [[[null, null], undefined], [[null, null], "3rd place"]]);
  assert.deepEqual(b.byes.map((t) => t.seed), [1, 2]);
});
