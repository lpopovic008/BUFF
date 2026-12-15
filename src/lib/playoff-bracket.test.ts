import test from "node:test";
import assert from "node:assert/strict";
import { BracketMatch, playoffBracket, playoffBracketText, roundName, seedOrder, seedTeams } from "./playoff-bracket";

const standings = Array.from({ length: 10 }, (_, i) => ({ rosterId: i + 101, teamName: `Team ${i + 1}` }));
const seedsOf = (b: ReturnType<typeof playoffBracket>) => b!.rounds.map((r) => r.games.map((g) => g.spots.map((s) => s.team?.seed ?? s.from ?? null)));

test("seedOrder pairs the top seed with the lowest, so the top two can only meet in the final", () => {
  assert.deepEqual(seedOrder(8), [1, 8, 4, 5, 2, 7, 3, 6]);
  assert.deepEqual([1, 2, 3, 4].map((r) => roundName(r, 4)), ["Round 1", "Quarterfinals", "Semifinals", "Championship"]);
});

test("seedTeams seeds each division's best team first, even behind on record, then everyone else in order", () => {
  const divided = standings.map((t, i) => ({ ...t, division: i < 7 ? 1 : 2 }));
  // Division 2's best is 8th in the standings: seeded 2nd.
  assert.deepEqual(seedTeams(divided).slice(0, 4).map((t) => t.rosterId), [101, 108, 102, 103]);
  // No divisions: the standings as they are.
  assert.deepEqual(seedTeams(standings).map((t) => t.rosterId), standings.map((t) => t.rosterId));
});

test("with no bracket of its own yet, the usual one the standings would make, saying so", () => {
  const b = playoffBracket({ week: 9, startWeek: 15, playoffTeams: 6, seedsThen: standings, bracket: [], pointsOf: () => null })!;
  assert.deepEqual([b.projected, b.standard], [true, true]);
  assert.deepEqual(b.byes.map((t) => t.seed), [1, 2]);
  assert.deepEqual(seedsOf(b), [[[4, 5], [3, 6]], [[1, "Winner of 4/5"], [2, "Winner of 3/6"]], [["Winner of SF #1", "Winner of SF #2"]]]);
  assert.match(playoffBracketText(b), /^Projected from the standings after week 9/);
});

// A league whose commissioner paired the playoffs their own way: 1 v 4 and 2 v 3, no byes, with a 3rd place game.
const custom: BracketMatch[] = [
  { r: 1, m: 1, t1: 101, t2: 104, w: 104, l: 101, t1_from: null, t2_from: null },
  { r: 1, m: 2, t1: 102, t2: 103, w: 102, l: 103, t1_from: null, t2_from: null },
  { r: 2, m: 3, t1: 104, t2: 102, w: null, l: null, t1_from: { w: 1 }, t2_from: { w: 2 }, p: 1 },
  { r: 2, m: 4, t1: 101, t2: 103, w: null, l: null, t1_from: { l: 1 }, t2_from: { l: 2 }, p: 3 },
];

test("the league's own bracket is read as it has it: its pairings, its placement games, where each spot comes from", () => {
  const b = playoffBracket({ week: 15, startWeek: 15, playoffTeams: 4, seedsThen: standings, bracket: custom, pointsOf: (id) => id - 0.5 })!;
  assert.deepEqual([b.projected, b.standard, b.byes.length], [false, false, 0]);
  assert.deepEqual(seedsOf(b), [[[1, 4], [2, 3]], [[4, 2], [1, 3]]]);
  assert.deepEqual(b.rounds[0].games.map((g) => g.winner), [104, 102]);
  // The final's played next week: its teams known, no points or winner yet; the 3rd place game named.
  assert.deepEqual(b.rounds[1].games.map((g) => [g.spots[0].team?.points ?? null, g.winner, g.note ?? null]), [[null, null, null], [null, null, "3rd place"]]);
});

test("before the playoffs, the league's bracket filled by who held each seed that week", () => {
  // That week the standings had Team 5 1st and Team 1 5th: the 1 v 4 spot is Team 5's.
  const then = [standings[4], standings[1], standings[2], standings[3], standings[0], ...standings.slice(5)];
  const b = playoffBracket({ week: 10, startWeek: 15, playoffTeams: 4, seedsThen: then, seedsFinal: standings, bracket: custom, pointsOf: () => 100 })!;
  assert.deepEqual([b.projected, b.standard], [true, false]);
  assert.deepEqual(b.rounds[0].games[0].spots.map((s) => s.team?.rosterId), [105, 104]);
  // Nothing played yet: no points or winners, the later games waiting on theirs.
  assert.deepEqual(b.rounds[0].games.map((g) => [g.winner, g.spots[0].team?.points]), [[null, null], [null, null]]);
  assert.deepEqual(b.rounds[1].games.map((g) => g.spots.map((s) => s.from)), [["Winner of SF #1", "Winner of SF #2"], ["Loser of SF #1", "Loser of SF #2"]]);
});

test("a bracket's byes and two-week rounds are read from the league's games", () => {
  const sixTeam: BracketMatch[] = [
    { r: 1, m: 1, t1: 104, t2: 105, w: 105, l: 104 },
    { r: 1, m: 2, t1: 103, t2: 106, w: 103, l: 106 },
    { r: 2, m: 3, t1: 101, t2: 105, t1_from: null, t2_from: { w: 1 } },
    { r: 2, m: 4, t1: 102, t2: 103, t1_from: null, t2_from: { w: 2 } },
    { r: 3, m: 5, t1: null, t2: null, t1_from: { w: 3 }, t2_from: { w: 4 }, p: 1 },
  ];
  // The first round's teams met in weeks 15 and 16: two-week rounds, the ones to come too, though the setting says one.
  const met = (a: number, b: number, w: number) => (w > 16 ? null : (a === 104 && b === 105) || (a === 103 && b === 106));
  const b = playoffBracket({ week: 16, startWeek: 15, playoffTeams: 6, roundType: 0, seedsThen: standings, bracket: sixTeam, met, pointsOf: () => 50 })!;
  assert.deepEqual(b.rounds.map((r) => r.weeks), [[15, 16], [17, 18], [19, 20]]);
  assert.deepEqual(b.byes.map((t) => t.seed), [1, 2]);
  // Both weeks' points added; the semifinals' spots from the first round's games now known.
  assert.deepEqual(b.rounds[0].games[0].spots.map((s) => s.team?.points), [100, 100]);
  assert.deepEqual(seedsOf(b)[1], [[1, 5], [2, 3]]);
});
