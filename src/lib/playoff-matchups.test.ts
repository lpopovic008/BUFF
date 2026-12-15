import test from "node:test";
import assert from "node:assert/strict";
import { pairByBracket } from "./playoff-matchups";
import type { SleeperBracketMatch, SleeperMatchup } from "./sleeper";

// A week's matchups as Sleeper has them: [roster, matchup id] for each team.
const week = (pairs: [number, number | null][]): SleeperMatchup[] => pairs.map(([roster_id, matchup_id]) => ({ roster_id, matchup_id, points: 100 }) as SleeperMatchup);
const ids = (ms: SleeperMatchup[]) => Object.fromEntries(ms.map((m) => [m.roster_id, m.matchup_id]));

// Ten teams, six in the playoffs from week 15: 1 and 2 on byes, 3 v 6 and 4 v 5; then the semifinals and 5th place.
const winners: SleeperBracketMatch[] = [
  { r: 1, m: 1, t1: 4, t2: 5, w: 4, l: 5 },
  { r: 1, m: 2, t1: 3, t2: 6, w: 3, l: 6 },
  { r: 2, m: 3, t1: 1, t2: 4, w: null, l: null, t2_from: { w: 1 } },
  { r: 2, m: 4, t1: 2, t2: 3, w: null, l: null, t2_from: { w: 2 } },
  { r: 2, m: 5, t1: 5, t2: 6, w: null, l: null, t1_from: { l: 1 }, t2_from: { l: 2 }, p: 5 },
  { r: 3, m: 6, t1: null, t2: null, t1_from: { w: 3 }, t2_from: { w: 4 }, p: 1 },
];
const losers: SleeperBracketMatch[] = [
  { r: 1, m: 1, t1: 7, t2: 10, w: 7, l: 10 },
  { r: 1, m: 2, t1: 8, t2: 9, w: 9, l: 8 },
  { r: 2, m: 3, t1: 10, t2: 8, w: null, l: null, t1_from: { l: 1 }, t2_from: { l: 2 }, p: 3 },
];

test("before the playoffs, or with no brackets, a week's matchups are Sleeper's own", () => {
  const raw = week([[1, 1], [2, 1], [3, 2], [4, 2]]);
  assert.equal(pairByBracket(raw, 14, 15, 0, winners, losers), raw);
  assert.equal(pairByBracket(raw, 16, 15, 0, [], []), raw);
});

test("a playoff week pairs each team with its bracket opponent that week, and no one else", () => {
  // Sleeper's week 16: the semifinals and the 5th place game as the bracket has them, but the byes' and the
  // eliminated teams' pairings no game of either bracket's.
  const raw = week([[1, 1], [4, 1], [2, 2], [3, 2], [5, 3], [6, 3], [7, 4], [9, 4], [8, 5], [10, 5]]);
  const out = ids(pairByBracket(raw, 16, 15, 0, winners, []));
  assert.deepEqual(out, { 1: 1003, 4: 1003, 2: 1004, 3: 1004, 5: 1005, 6: 1005, 7: null, 9: null, 8: null, 10: null });
  // With its losers bracket: those of its second round paired, the rest out.
  const both = ids(pairByBracket(raw, 16, 15, 0, winners, losers));
  assert.deepEqual([both[10], both[8], both[7], both[9]], [2003, 2003, null, null]);
});

test("where Sleeper's pairings bear out no bracket game, the round's the one the league's setting puts in that week", () => {
  // Week 15, Sleeper pairing everyone as a regular week: the first round's games, the byes on their own.
  const raw = week([[1, 1], [2, 1], [3, 2], [4, 2], [5, 3], [6, 3], [7, 4], [8, 4], [9, 5], [10, 5]]);
  assert.deepEqual(ids(pairByBracket(raw, 15, 15, 0, winners, losers)), { 1: null, 2: null, 3: 1002, 4: 1001, 5: 1001, 6: 1002, 7: 2001, 8: 2002, 9: 2002, 10: 2001 });
  // Two weeks a round: week 16 is still the first round's.
  const none = week([[1, 1], [3, 1], [2, 2], [5, 2], [4, 3], [6, 3], [7, 4], [8, 4], [9, 5], [10, 5]]);
  assert.equal(ids(pairByBracket(none, 16, 15, 2, winners, losers))[4], 1001);
  // Sleeper's own pairing of the round's games wins out over a setting that has the round over.
  const again = week([[4, 1], [5, 1], [3, 2], [6, 2], [1, 3], [2, 3]]);
  assert.equal(ids(pairByBracket(again, 16, 15, 0, winners, []))[4], 1001);
});
