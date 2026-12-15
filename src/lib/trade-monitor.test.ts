import test from "node:test";
import assert from "node:assert/strict";
import { afterMoves, afterTrade, evenUps, futurePicks, MonitorPlayer, pickTiers, MonitorTeam, playoffPicture, positionalNeeds, sellCandidates, startersByPosition, tradePartners, tradeTargets, weighTrade, weighTrades } from "./trade-monitor";

const team = (rosterId: number, wins: number, losses: number, players: string[] = []): MonitorTeam => ({
  rosterId,
  name: `T${rosterId}`,
  mine: rosterId === 1,
  wins,
  losses,
  ties: 0,
  pointsFor: 0,
  rank: 0,
  players,
});
const ranked = (teams: MonitorTeam[]) => teams.map((t, i) => ({ ...t, rank: i + 1 }));
const player = (id: string, over: Partial<MonitorPlayer>): MonitorPlayer => ({
  id,
  name: id,
  position: "WR",
  team: null,
  age: 25,
  value: 3000,
  valueRank: 30,
  trend: 0,
  seasonRank: 30,
  ppg: 10,
  ...over,
});

test("playoffPicture puts each team against the line, buying or selling", () => {
  // Four make it; four games left.
  const teams = ranked([team(1, 10, 1), team(2, 8, 3), team(3, 6, 5), team(4, 6, 5), team(5, 5, 6), team(6, 3, 8), team(7, 1, 10)]);
  const picture = new Map(playoffPicture(teams, 4, 4).map((s) => [s.rosterId, s]));
  // Five games clear of the first team out, with four left.
  assert.equal(picture.get(1)!.status, "clinched");
  assert.equal(picture.get(1)!.mode, "buying");
  assert.equal(picture.get(2)!.status, "in");
  assert.equal(picture.get(4)!.status, "bubble");
  assert.equal(picture.get(5)!.status, "bubble");
  assert.equal(picture.get(5)!.mode, "either");
  assert.equal(picture.get(6)!.status, "out");
  assert.equal(picture.get(6)!.mode, "selling");
  // Five behind with four left.
  assert.equal(picture.get(7)!.status, "eliminated");
});

test("startersByPosition counts a team's slots and its share of the flex spots", () => {
  assert.deepEqual(startersByPosition(["QB", "RB", "RB", "WR", "WR", "WR", "TE", "FLEX", "FLEX", "SUPER_FLEX", "BN"]), { QB: 2, RB: 3, WR: 4, TE: 1 });
});

test("positionalNeeds ranks each team's starters at a position, needs the bottom third, surplus the top", () => {
  const players = new Map<string, MonitorPlayer>();
  const add = (id: string, position: string, value: number) => players.set(id, player(id, { position, value }));
  // Team 1 deep at RB, thin at WR; team 3 the other way round.
  for (const [id, pos, v] of [["a", "RB", 8000], ["b", "RB", 7000], ["c", "WR", 1000], ["d", "RB", 4000], ["e", "WR", 4000], ["f", "RB", 1000], ["g", "WR", 9000]] as const) add(id, pos, v);
  const teams = ranked([team(1, 0, 0, ["a", "b", "c"]), team(2, 0, 0, ["d", "e"]), team(3, 0, 0, ["f", "g"])]);
  const needs = positionalNeeds(teams, players, { QB: 1, RB: 1, WR: 1, TE: 1 });
  const mine = needs[0];
  assert.equal(mine.positions.RB.rank, 1);
  assert.equal(mine.positions.WR.rank, 3);
  assert.deepEqual(mine.needs.includes("WR"), true);
  assert.deepEqual(mine.surplus.includes("RB"), true);
  assert.ok(mine.positions.RB.vsMedian > 0);
  // Team 3 has the WRs you need and needs the RBs you have.
  assert.deepEqual(tradePartners(mine, needs.slice(1)).map((p) => p.rosterId), [3]);
});

test("sellCandidates flags age, falling value and production under value", () => {
  const list = sellCandidates([
    player("old", { position: "RB", age: 27.4, value: 4000 }),
    player("falling", { trend: -0.25, value: 5000 }),
    player("benched", { valueRank: 10, seasonRank: 40, value: 6000 }),
    player("fine", { value: 5000 }),
    player("cheap", { position: "RB", age: 29, value: 900 }),
  ]);
  assert.deepEqual(list.map((c) => c.player.id).sort(), ["benched", "falling", "old"]);
  assert.match(list.find((c) => c.player.id === "old")!.reasons[0].text, /Age 27/);
});

test("tradeTargets finds young stars and breakouts on other rosters, your needs first", () => {
  const { stars, breakouts } = tradeTargets(
    [
      {
        rosterId: 2,
        players: [
          player("star", { position: "RB", age: 22, valueRank: 3, value: 9000 }),
          player("old star", { position: "RB", age: 28, valueRank: 2, value: 9000 }),
          player("riser", { age: 23, valueRank: 40, trend: 0.3 }),
          player("producer", { position: "TE", age: 24, valueRank: 20, seasonRank: 5 }),
          player("nothing", { age: 23 }),
          player("long shot", { age: 22, valueRank: 120, trend: 0.9, value: 400 }),
        ],
      },
    ],
    ["TE"]
  );
  assert.deepEqual(stars.map((t) => t.player.id), ["star"]);
  assert.deepEqual(breakouts.map((t) => t.player.id), ["producer", "riser"]);
  assert.ok(breakouts[0].reasons.some((r) => /TE need/.test(r.text)));
});

test("futurePicks gives each team its own picks, save those traded away", () => {
  const picks = futurePicks([1, 2], [2027, 2028], 2, [{ season: "2027", round: 1, roster_id: 2, owner_id: 1 }], (season, round) => (round === 1 ? 5000 : 2000) - (season - 2027) * 100);
  assert.equal(picks.length, 8);
  const held = (rosterId: number) => picks.filter((p) => p.rosterId === rosterId).map((p) => p.id).sort();
  // Team 1 has team 2's 2027 1st too; team 2 doesn't.
  assert.ok(held(1).includes("pick:2027-1-2"));
  assert.equal(held(1).length, 5);
  assert.equal(held(2).length, 3);
  assert.equal(picks.find((p) => p.id === "pick:2028-1-1")!.value, 4900);
});

test("pickTiers takes the worst third's picks to land early, the best third's late, the rest in the middle", () => {
  const tiers = pickTiers(Array.from({ length: 10 }, (_, i) => ({ rosterId: i + 1, rank: i + 1 })));
  assert.deepEqual([1, 2, 3].map((r) => tiers.get(r)), ["Late", "Late", "Late"]);
  assert.deepEqual([4, 5, 6, 7].map((r) => tiers.get(r)), ["Mid", "Mid", "Mid", "Mid"]);
  assert.deepEqual([8, 9, 10].map((r) => tiers.get(r)), ["Early", "Early", "Early"]);
});

test("futurePicks values each team's picks where its first team's are taken to land", () => {
  const value = { Early: 7000, Mid: 5000, Late: 4000 } as const;
  const picks = futurePicks([1, 2], [2027], 1, [{ season: "2027", round: 1, roster_id: 2, owner_id: 1 }], (_s, _r, tier) => value[tier ?? "Mid"], (id) => (id === 2 ? "Early" : "Late"));
  // Team 2's pick, held by team 1, is still an early one.
  const traded = picks.find((p) => p.id === "pick:2027-1-2")!;
  assert.deepEqual([traded.rosterId, traded.tier, traded.value], [1, "Early", 7000]);
  assert.equal(picks.find((p) => p.id === "pick:2027-1-1")!.value, 4000);
});

test("weighTrade adds KTC's value for the fewer, better pieces and calls it fair when close", () => {
  // One star for three pieces adding up to more: the star's side is due the difference and then some.
  const star = weighTrade([9000], [4000, 3000, 2500]);
  assert.ok(star.give.added > 0);
  assert.equal(star.get.added, 0);
  assert.equal(star.margin, star.get.total - star.give.total);
  // Even swaps are fair; lopsided ones aren't.
  assert.equal(weighTrade([5000], [5100]).fair, true);
  assert.equal(weighTrade([5000], [7000]).fair, false);
  // Within 5% as the totals are shown (whole grades): 63 against 60 is fair, though 6399 against 6000 is over 6%.
  assert.equal(weighTrade([6399], [6000]).fair, true);
  assert.equal(weighTrade([6399], [6000]).shownMargin, -3);
  assert.equal(weighTrade([6000], [5600]).fair, false);
  assert.ok(weighTrade([5000], [7000]).margin > 0);
});

test("afterTrade moves the pieces between the two rosters only", () => {
  const teams = [team(1, 0, 0, ["a", "b"]), team(2, 0, 0, ["c"]), team(3, 0, 0, ["d"])];
  const after = afterTrade(teams, 1, 2, ["a"], ["c"]);
  assert.deepEqual(after.map((t) => t.players), [["b", "c"], ["a"], ["d"]]);
});

test("weighTrades weighs a trade among three as its two-team swaps, each with its own added value", () => {
  // 0 sends a star to 1 for three lesser pieces; 1 sends 2 a piece; 2 sends 0 a piece.
  const moves = [
    { value: 9000, from: 0, to: 1 },
    { value: 4000, from: 1, to: 0 },
    { value: 3000, from: 1, to: 0 },
    { value: 2500, from: 1, to: 0 },
    { value: 5000, from: 1, to: 2 },
    { value: 5100, from: 2, to: 0 },
  ];
  const [a, b, c] = weighTrades(3, moves);
  const ab = weighTrade([9000], [4000, 3000, 2500]);
  // 0 and 1's swap alone carries the star's added value; the others are one piece for nothing, due none.
  assert.equal(a.added, ab.give.added);
  assert.equal(b.added, 0);
  assert.equal(a.gives, ab.give.total);
  assert.equal(a.gets, ab.get.total + 5100);
  assert.equal(b.gets, ab.give.total);
  assert.equal(b.gives, ab.get.total + 5000);
  assert.equal(c.gets, 5000);
  assert.equal(c.gives, 5100);
  assert.equal(c.fair, true);
  // Two sides are weighTrade's one swap.
  const [left, right] = weighTrades(2, [
    { value: 5000, from: 0, to: 1 },
    { value: 7000, from: 1, to: 0 },
  ]);
  const one = weighTrade([5000], [7000]);
  assert.equal(left.net, one.margin);
  assert.equal(right.net, -one.margin);
  assert.equal(left.fair, one.fair);
});

test("afterMoves moves each piece from its roster to its new one", () => {
  const teams = [team(1, 0, 0, ["a", "b"]), team(2, 0, 0, ["c"]), team(3, 0, 0, ["d"])];
  const after = afterMoves(teams, [
    { id: "a", from: 1, to: 2 },
    { id: "c", from: 2, to: 3 },
    { id: "d", from: 3, to: 1 },
  ]);
  assert.deepEqual(after.map((t) => t.players), [["b", "d"], ["a"], ["c"]]);
});

test("evenUps finds the pieces that bring a trade back toward even, the nearest first", () => {
  // You get 8000 for 5000. KTC's added value means small adds only widen the gap (the one better piece is due
  // more): only a big enough piece closes it.
  const pool = [
    { id: "big", value: 9000 },
    { id: "right", value: 6000 },
    { id: "small", value: 2500 },
    { id: "tiny", value: 300 },
    { id: "nothing", value: null },
  ];
  const ups = evenUps([5000], [8000], pool, "give");
  assert.deepEqual(ups.map((u) => u.id), ["right"]);
  assert.ok(Math.abs(ups[0].verdict.margin) < 3000);
  // Behind instead: what to ask them for.
  assert.equal(evenUps([8000], [5000], pool, "get")[0].id, "right");
  // One that makes it fair goes ahead of any that only gets closer.
  const fair = evenUps([5000], [8000], [{ id: "closer", value: 6000 }, { id: "fair", value: 6200 }], "give");
  assert.deepEqual(fair.map((u) => [u.id, u.verdict.fair]), [["fair", true], ["closer", false]]);
});
