import test from "node:test";
import assert from "node:assert/strict";
import { advancing, BracketMatch, bracketPart, mergePlacements, playoffBracket, playoffBracketText, roundName, seedOrder, seedTeams } from "./playoff-bracket";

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
  // The whole bracket: each top seed's bye in its place in the first round, beside the game its semifinal waits on.
  assert.deepEqual(seedsOf(b), [[[1, "Bye"], [4, 5], [2, "Bye"], [3, 6]], [[1, "Winner of 4/5"], [2, "Winner of 3/6"]], [["Winner of SF #1", "Winner of SF #2"]]]);
  assert.match(playoffBracketText(b), /^Round 1 · Week 15\n\(1\) Team 1 — bye\n\(4\) Team 4 vs \(5\) Team 5$/m);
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
  assert.deepEqual(b.rounds[1].games.map((g) => g.spots.map((s) => s.from)), [["Winner of 1/4", "Winner of 2/3"], ["Loser of 1/4", "Loser of 2/3"]]);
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
  assert.deepEqual(b.rounds[0].games[1].spots.map((s) => s.team?.points), [100, 100]);
  // Laid out whole: each semifinal's bye and first-round game side by side, in the semifinals' order.
  assert.deepEqual(b.rounds[0].games.map((g) => (g.bye ? `bye ${g.spots[0].team?.seed}` : g.id)), ["bye 1", "w1", "bye 2", "w2"]);
  assert.deepEqual(seedsOf(b)[1], [[1, 5], [2, 3]]);
});

// Eight teams, Sleeper's way: the quarterfinals' losers play on for 5th and 7th, the semifinals' for 3rd.
const eight: BracketMatch[] = [
  { r: 1, m: 1, t1: 101, t2: 108, w: 101, l: 108 }, { r: 1, m: 2, t1: 104, t2: 105, w: 105, l: 104 },
  { r: 1, m: 3, t1: 102, t2: 107, w: 102, l: 107 }, { r: 1, m: 4, t1: 103, t2: 106, w: 106, l: 103 },
  { r: 2, m: 5, t1: 101, t2: 105, w: 101, l: 105, t1_from: { w: 1 }, t2_from: { w: 2 } },
  { r: 2, m: 6, t1: 102, t2: 106, w: 106, l: 102, t1_from: { w: 3 }, t2_from: { w: 4 } },
  { r: 2, m: 7, t1: 108, t2: 104, w: 104, l: 108, t1_from: { l: 1 }, t2_from: { l: 2 } },
  { r: 2, m: 8, t1: 107, t2: 103, w: 103, l: 107, t1_from: { l: 3 }, t2_from: { l: 4 } },
  { r: 3, m: 9, t1: 101, t2: 106, w: null, l: null, t1_from: { w: 5 }, t2_from: { w: 6 }, p: 1 },
  { r: 3, m: 10, t1: 105, t2: 102, w: null, l: null, t1_from: { l: 5 }, t2_from: { l: 6 }, p: 3 },
  { r: 3, m: 11, t1: 104, t2: 103, w: null, l: null, t1_from: { w: 7 }, t2_from: { w: 8 }, p: 5 },
  { r: 3, m: 12, t1: 108, t2: 107, w: null, l: null, t1_from: { l: 7 }, t2_from: { l: 8 }, p: 7 },
];

test("the winners bracket splits: its games still for 1st, and the rest — the place games and the games leading to them", () => {
  const whole = playoffBracket({ week: 17, startWeek: 15, playoffTeams: 8, seedsThen: standings, bracket: eight, pointsOf: () => 90 });
  const title = bracketPart(whole, "main")!;
  const mid = bracketPart(whole, "placement")!;
  // For 1st: only the teams still in it, round by round.
  assert.deepEqual(title.rounds.map((r) => [r.name, r.games.map((g) => g.id)]), [["Quarterfinals", ["w1", "w2", "w3", "w4"]], ["Semifinals", ["w5", "w6"]], ["Championship", ["w9"]]]);
  // The rest, by week: the quarterfinals' losers' games, then each place game, named.
  assert.deepEqual(mid.rounds.map((r) => [r.name, r.games.map((g) => g.note)]), [["Week 16", ["5th place semifinal", "5th place semifinal"]], ["Week 17", ["3rd place", "5th place", "7th place"]]]);
  assert.deepEqual(mid.rounds[1].games[0].spots.map((s) => s.from), ["Loser of 1/5", "Loser of 2/6"]);
  assert.equal(mid.byes.length, 0);
  // A bracket with nothing past the title's games has no mid bracket.
  assert.equal(bracketPart(playoffBracket({ week: 9, startWeek: 15, playoffTeams: 6, seedsThen: standings, bracket: [], pointsOf: () => null }), "placement"), null);
});

test("a consolation losers bracket: the way to last place, losers moving on; its places between go to the mid bracket", () => {
  // Ten teams, six in the playoffs: the losers of its first round play for 9th (and last), the winners for 7th — its
  // winners outscoring its losers, as they do where winners move on.
  const losers: BracketMatch[] = [
    { r: 1, m: 1, t1: 107, t2: 110, w: 107, l: 110 }, { r: 1, m: 2, t1: 108, t2: 109, w: 109, l: 108 },
    { r: 2, m: 3, t1: 107, t2: 109, w: 109, l: 107, t1_from: { w: 1 }, t2_from: { w: 2 }, p: 1 },
    { r: 2, m: 4, t1: 110, t2: 108, w: 108, l: 110, t1_from: { l: 1 }, t2_from: { l: 2 }, p: 3 },
  ];
  // Its first round was played in week 16, a week into the playoffs.
  const met = (a: number, b: number, w: number) => (w > 17 ? null : w === 16 && ((a === 107 && b === 110) || (a === 108 && b === 109)));
  const scored = (id: number) => (losers.some((m) => m.w === id && m.r === 1) ? 110 : 80);
  const whole = playoffBracket({ kind: "losers", week: 17, startWeek: 15, playoffTeams: 6, seedsThen: standings, bracket: losers, met, pointsOf: scored });
  const toilet = bracketPart(whole, "main")!;
  assert.deepEqual(toilet.rounds.map((r) => [r.name, r.weeks, r.games.map((g) => g.note ?? null)]), [["Semifinals", [16], [null, null]], ["Final", [17], ["9th place"]]]);
  // Its losers move on, lit — at the last, the one who finishes last.
  assert.deepEqual(toilet.rounds.map((r) => r.games.map((g) => advancing(toilet, g))), [[110, 108], [110]]);
  assert.match(playoffBracketText(toilet), /→ Team 10 finishes last$/);
  // The 7th place game is the mid bracket's, with the winners bracket's places, week by week.
  const mid = mergePlacements(bracketPart(playoffBracket({ week: 17, startWeek: 15, playoffTeams: 6, seedsThen: standings, bracket: custom, pointsOf: () => 90 }), "placement"), bracketPart(whole, "placement"))!;
  assert.deepEqual(mid.rounds.map((r) => [r.name, r.games.map((g) => g.note)]), [["Week 16", ["3rd place"]], ["Week 17", ["7th place"]]]);
  assert.equal(advancing(mid, mid.rounds[1].games[0]), 109);
  // However the league numbers its losers bracket's games, the one its losers play into is for last.
  const flipped = losers.map((m) => (m.p == null ? m : { ...m, p: m.p === 1 ? 3 : 1 }));
  const again = bracketPart(playoffBracket({ kind: "losers", week: 17, startWeek: 15, playoffTeams: 6, seedsThen: standings, bracket: flipped, met, pointsOf: scored }), "main")!;
  assert.deepEqual(again.rounds[1].games.map((g) => [g.id, g.note]), [["l4", "9th place"]]);
  assert.equal(playoffBracket({ kind: "losers", week: 9, startWeek: 15, playoffTeams: 6, seedsThen: standings, bracket: [], pointsOf: () => null }), null);
});

test("a toilet bowl: read as Sleeper keeps it, the team moving on its games' winner — its losers move on to last place", () => {
  // Twelve teams, six in the playoffs (as League of Extraordinary Gentlemen's): its worst three on byes, 9 v 8 for
  // the other spot; the teams moving on (Sleeper's "w") play for last, the rest for 9th.
  const twelve = Array.from({ length: 12 }, (_, i) => ({ rosterId: i + 101, teamName: `Team ${i + 1}` }));
  const toilet: BracketMatch[] = [
    { r: 1, m: 1, t1: 109, t2: 108, w: null, l: null },
    { r: 2, m: 2, t1: 112, t2: null, w: null, l: null, t2_from: { w: 1 } },
    { r: 2, m: 3, t1: 111, t2: 110, w: null, l: null },
    { r: 3, m: 4, t1: null, t2: null, w: null, l: null, t1_from: { w: 2 }, t2_from: { w: 3 }, p: 1 },
    { r: 3, m: 5, t1: null, t2: null, w: null, l: null, t1_from: { l: 2 }, t2_from: { l: 3 }, p: 3 },
  ];
  const whole = playoffBracket({ kind: "losers", week: 14, startWeek: 15, playoffTeams: 6, seedsThen: twelve, bracket: toilet, pointsOf: () => null });
  const main = bracketPart(whole, "main")!;
  // The whole way to last: 12's bye, 9 v 8, 11's and 10's byes; 12 v the loser of 9 v 8, 11 v 10; then for last.
  const seeds = (r: number) => main.rounds[r].games.map((g) => g.spots.map((s) => s.team?.seed ?? s.from));
  assert.deepEqual(seeds(0), [[12, "Bye"], [9, 8], [11, "Bye"], [10, "Bye"]]);
  assert.deepEqual(seeds(1), [[12, "Loser of 9/8"], [11, 10]]);
  assert.deepEqual(seeds(2), [["Loser of SF #1", "Loser of 11/10"]]);
  assert.deepEqual([main.advance, main.rounds[2].games[0].note], ["loser", "11th place"]);
  // The game for 9th, between the teams that won theirs, is the mid bracket's.
  assert.deepEqual(bracketPart(whole, "placement")!.rounds.map((r) => r.games.map((g) => g.note)), [["9th place"]]);
  // Once it's played, the team that moved on — the one that scored less — is the one lit.
  const played: BracketMatch[] = toilet.map((m) => (m.m === 1 ? { ...m, w: 108, l: 109 } : m.m === 2 ? { ...m, t2: 108 } : m));
  const after = bracketPart(playoffBracket({ kind: "losers", week: 15, startWeek: 15, playoffTeams: 6, seedsThen: twelve, bracket: played, pointsOf: (id) => (id === 108 ? 90 : 120) }), "main")!;
  const game = after.rounds[0].games[1];
  assert.equal(advancing(after, game), 108);
  assert.equal(after.rounds[1].games[0].spots[1].team?.rosterId, 108);
});
